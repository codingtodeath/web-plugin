import asyncio
import json

import httpx
import pytest

from app import agent as agent_module
from app import llm as llm_module
from app import main as main_module
from app.agent import MAX_PAGE_NODES, _build_user_context, _validate_decision_refs, parse_decision, stream_decide
from app.llm import EmptyLLMStreamError, OpenAICompatibleClient, extract_usage
from app.models import AgentRequest, LLMConfig


TEST_PAIRING_TOKEN = "test-pairing-token"


def _authorize_backend(monkeypatch) -> dict[str, str]:
    monkeypatch.setattr(
        main_module.credential_store,
        "verify_pairing_token",
        lambda candidate: candidate == TEST_PAIRING_TOKEN,
    )
    monkeypatch.setattr(main_module.credential_store, "require_api_key", lambda: "secret")
    return {"X-SuperWeb-Pairing-Token": TEST_PAIRING_TOKEN}


def test_context_keeps_full_semantic_conversation() -> None:
    request = AgentRequest(
        session_id="session-1",
        run_id="run-1",
        user_request="继续",
        history=[
            {"role": "user" if index % 2 == 0 else "assistant", "content": str(index) * 6_000}
            for index in range(10)
        ],
        page={
            "url": "https://example.com",
            "title": "Example",
            "nodes": [{"ref": f"ax-{index}", "role": "button", "name": f"按钮 {index}", "depth": 2} for index in range(1_200)],
        },
        llm={"base_url": "https://api.openai.com/v1", "model": "test-model"},
    )

    context = json.loads(_build_user_context(request))
    history_chars = sum(len(item["content"]) for item in context["conversation_history"])
    assert history_chars == 60_000
    assert len(context["conversation_history"]) == 10
    # MAX_PAGE_NODES is a soft semantic cap: actionable refs are never removed,
    # even when the actionable set itself exceeds the normal limit.
    assert len(context["current_page"]["accessibility_tree"].splitlines()) == 1_200
    assert "button [ax-1199]" in context["current_page"]["accessibility_tree"]
    assert "nodes" not in context["current_page"]
    assert context["current_page"]["truncated"] is False


def test_cross_tab_execution_defaults_to_enabled() -> None:
    request = AgentRequest(
        user_request="继续处理当前任务",
        page={"url": "https://example.com", "nodes": []},
        llm={"base_url": "https://api.openai.com/v1", "model": "test-model"},
    )
    assert request.cross_tab_execution is True


def test_stream_http_error_body_is_read_before_status_error(monkeypatch) -> None:
    real_async_client = httpx.AsyncClient

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            401,
            json={"error": {"message": "invalid credential"}},
            request=request,
        )

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        llm_module.httpx,
        "AsyncClient",
        lambda **_kwargs: real_async_client(transport=transport),
    )
    client = OpenAICompatibleClient(
        LLMConfig(base_url="https://api.openai.com/v1", model="test-model"),
        "invalid",
    )

    async def collect():
        return [event async for event in client.stream_complete([{"role": "user", "content": "hello"}])]

    with pytest.raises(httpx.HTTPStatusError) as captured:
        asyncio.run(collect())

    assert "invalid credential" in captured.value.response.text


def test_safe_httpx_response_text_handles_unread_stream() -> None:
    response = httpx.Response(
        401,
        request=httpx.Request("POST", "https://api.openai.com/v1/chat/completions"),
        stream=httpx.ByteStream(b'{"error":"not read"}'),
    )

    assert main_module.safe_httpx_response_text(response) == "<upstream response body was not read>"


def test_current_persisted_request_is_not_duplicated() -> None:
    request = AgentRequest(
        user_request="分析当前页面",
        history=[
            {"role": "user", "content": "较早问题"},
            {
                "role": "user",
                "content": "分析当前页面\n\n【该消息关联的任务轨迹（系统记录）】\n{}",
            },
        ],
        page={"url": "https://example.com", "nodes": []},
        llm={"base_url": "https://api.openai.com/v1", "model": "test"},
    )
    context = json.loads(_build_user_context(request))
    assert context["conversation_history"] == [{"role": "user", "content": "较早问题"}]


def test_cross_tab_directory_and_current_tab_enter_context() -> None:
    request = AgentRequest(
        user_request="比较两个标签页",
        page={"tab_id": 10, "url": "https://example.com", "nodes": []},
        browser_tabs=[
            {"tab_id": 10, "title": "当前页", "url": "https://example.com", "current": True},
            {"tab_id": 11, "title": "资料页", "url": "https://docs.example.com"},
        ],
        cross_tab_execution=True,
        llm={"base_url": "https://api.openai.com/v1", "model": "test"},
    )
    context = json.loads(_build_user_context(request))
    assert context["current_page"]["tab_id"] == 10
    assert context["cross_tab_execution"] is True
    assert [item["tab_id"] for item in context["browser_tabs"]] == [10, 11]


def test_in_task_observation_keeps_target_semantics_without_stale_refs() -> None:
    request = AgentRequest(
        user_request="继续处理",
        page={
            "url": "https://example.com",
            "nodes": [{"ref": "ax-current", "role": "button", "name": "Apply"}],
        },
        observations=[
            {
                "action": {"name": "click", "ref": "ax-old", "reason": "打开菜单"},
                "result": {"ok": True},
                "highlight_refs": ["ax-old"],
                "highlight": [
                    {"ref": "ax-old", "role": "button", "name": "Labels"},
                ],
            }
        ],
        llm={"base_url": "https://api.openai.com/v1", "model": "test"},
    )

    context = json.loads(_build_user_context(request))
    observation = context["action_observations"][0]
    assert observation["action"]["name"] == "click"
    assert observation["action"]["target"] == {"role": "button", "name": "Labels"}
    assert "ref" not in observation["action"]
    assert "highlight_refs" not in observation
    assert observation["highlight"] == [{"role": "button", "name": "Labels"}]
    assert "ax-current" in context["current_page"]["accessibility_tree"]


def test_switch_tab_must_be_enabled_and_available() -> None:
    request = AgentRequest(
        user_request="切换标签页",
        page={"tab_id": 10, "url": "https://example.com", "nodes": []},
        browser_tabs=[
            {"tab_id": 11, "url": "https://docs.example.com", "available": True},
            {"tab_id": 12, "url": "chrome://settings/", "available": False},
        ],
        cross_tab_execution=True,
        llm={"base_url": "https://api.openai.com/v1", "model": "test"},
    )
    allowed = parse_decision(
        '{"type":"action","page_summary":"标签页目录","reason":"查看资料页",'
        '"highlight":[],"action":{"name":"switch_tab","tab_id":11}}'
    )
    _validate_decision_refs(allowed, request)

    unavailable = parse_decision(
        '{"type":"action","page_summary":"标签页目录","reason":"查看设置页",'
        '"highlight":[],"action":{"name":"switch_tab","tab_id":12}}'
    )
    with pytest.raises(ValueError, match="不可用"):
        _validate_decision_refs(unavailable, request)

    with pytest.raises(ValueError, match="未启用"):
        _validate_decision_refs(allowed, request.model_copy(update={"cross_tab_execution": False}))


def test_stale_highlight_is_dropped_without_rejecting_valid_action() -> None:
    request = AgentRequest(
        user_request="click",
        page={
            "url": "https://example.com",
            "nodes": [{"role": "button", "name": "Save", "ref": "ax-1", "actionable": True}],
        },
        llm={"base_url": "https://api.openai.com/v1", "model": "test"},
    )
    decision = parse_decision(
        '{"type":"action","page_summary":"form","reason":"save",'
        '"highlight":["ax-stale","ax-1"],"action":{"name":"click","ref":"ax-1"}}'
    )
    _validate_decision_refs(decision, request)
    assert decision.highlight == ["ax-1"]


def test_transport_disconnect_is_retried(monkeypatch) -> None:
    class FakeAsyncClient:
        calls = 0

        def __init__(self, **_kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        async def post(self, *_args, **_kwargs):
            FakeAsyncClient.calls += 1
            if FakeAsyncClient.calls == 1:
                raise httpx.RemoteProtocolError("Server disconnected without sending a response")
            return httpx.Response(
                200,
                json={
                    "choices": [{"message": {"content": '{"type":"answer","answer":"ok"}'}}],
                    "usage": {"prompt_tokens": 12, "completion_tokens": 7, "total_tokens": 19},
                },
                request=httpx.Request("POST", "https://api.openai.com/v1/chat/completions"),
            )

    async def no_sleep(_seconds: float) -> None:
        return None

    monkeypatch.setattr(llm_module.httpx, "AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(llm_module.asyncio, "sleep", no_sleep)
    client = OpenAICompatibleClient(
        LLMConfig(base_url="https://api.openai.com/v1", model="test-model"),
        "secret",
    )

    output = asyncio.run(client.complete([{"role": "user", "content": "hello"}]))
    assert output.content == '{"type":"answer","answer":"ok"}'
    assert output.usage.total_tokens == 19
    assert output.usage.estimated is False
    assert FakeAsyncClient.calls == 2


def test_missing_compatible_usage_is_marked_as_estimate() -> None:
    usage = extract_usage(
        {"choices": [{"message": {"content": "回答"}}]},
        [{"role": "user", "content": "你好"}],
        "回答",
    )
    assert usage.total_tokens > 0
    assert usage.estimated is True


def _stream_request() -> AgentRequest:
    request = AgentRequest(
        session_id="session-stream",
        run_id="run-stream",
        user_request="回答问题",
        page={
            "url": "https://example.com",
            "title": "Example",
            "nodes": [
                {"ref": "ax-1", "role": "button", "name": "详情", "depth": 1},
                {"ref": "ax-2", "role": "textbox", "name": "搜索", "depth": 1},
            ],
        },
        llm={"base_url": "https://api.openai.com/v1", "model": "test-model"},
    )
    request._api_key = "secret"
    return request


def test_answer_protocol_is_forwarded_as_deltas(monkeypatch) -> None:
    lines = [
        'data: {"choices":[{"delta":{"content":"ANS"}}]}',
        'data: {"choices":[{"delta":{"content":"WER\\nMETA {\\"page_summary\\":\\"问候页\\",\\"reason\\":\\"可以回答\\",\\"highlight\\":[]}\\n**你"}}]}',
        'data: {"choices":[{"delta":{"content":"好**"}}]}',
        'data: {"choices":[],"usage":{"prompt_tokens":20,"completion_tokens":5,"total_tokens":25}}',
        "data: [DONE]",
    ]

    class FakeStreamResponse:
        status_code = 200

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        async def aread(self) -> bytes:
            return b""

        def raise_for_status(self) -> None:
            return None

        async def aiter_lines(self):
            for line in lines:
                yield line

    class FakeAsyncClient:
        def __init__(self, **_kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        def stream(self, *_args, **_kwargs):
            return FakeStreamResponse()

    monkeypatch.setattr(llm_module.httpx, "AsyncClient", FakeAsyncClient)

    async def collect():
        return [event async for event in stream_decide(_stream_request())]

    events = asyncio.run(collect())
    assert "".join(event["delta"] for event in events if event["type"] == "answer_delta") == "**你好**"
    assert next(event for event in events if event["type"] == "usage")["usage"]["total_tokens"] == 25
    assert events[-1]["decision_type"] == "answer"
    assert events[-1]["page_summary"] == "问候页"


def test_action_protocol_is_buffered_until_complete(monkeypatch) -> None:
    lines = [
        'data: {"choices":[{"delta":{"content":"ACTION\\n{\\"page_summary\\":\\"搜索页\\",\\"reason\\":\\"提交搜索\\",\\"highlight\\":[\\"ax-2\\"],\\"action\\":{\\"name\\":\\"type\\",\\"ref\\":\\"ax-2\\","}}]}',
        'data: {"choices":[{"delta":{"content":"\\"text\\":\\"测试\\",\\"press_enter\\":true}}"}}]}',
        "data: [DONE]",
    ]

    class FakeStreamResponse:
        status_code = 200

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        def raise_for_status(self) -> None:
            return None

        async def aiter_lines(self):
            for line in lines:
                yield line

    class FakeAsyncClient:
        def __init__(self, **_kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        def stream(self, *_args, **_kwargs):
            return FakeStreamResponse()

    monkeypatch.setattr(llm_module.httpx, "AsyncClient", FakeAsyncClient)

    async def collect():
        return [event async for event in stream_decide(_stream_request())]

    events = asyncio.run(collect())
    assert not [event for event in events if event["type"] == "answer_delta"]
    action = next(event["action"] for event in events if event["type"] == "action")
    assert action == {
        "name": "type", "reason": "提交搜索", "ref": "ax-2", "text": "测试", "press_enter": True,
    }
    assert events[-1]["decision_type"] == "action"
    assert events[-1]["highlight"] == ["ax-2"]


def test_multi_action_protocol_emits_one_batch_event(monkeypatch) -> None:
    class FakeLLMClient:
        def __init__(self, _config, _api_key) -> None:
            pass

        async def stream_complete(self, _messages, **_kwargs):
            yield {
                "type": "delta",
                "delta": (
                    'ACTION\n{"page_summary":"搜索页","reason":"填写并查看详情","highlight":[],"actions":['
                    '{"name":"type","ref":"ax-2","text":"测试","press_enter":false,"reason":"填写搜索框"},'
                    '{"name":"click","ref":"ax-1","reason":"打开详情"}]}'
                ),
            }
            yield {
                "type": "usage",
                "usage": {"input_tokens": 10, "output_tokens": 10, "total_tokens": 20, "estimated": False},
            }

    monkeypatch.setattr(agent_module, "OpenAICompatibleClient", FakeLLMClient)

    async def collect():
        return [event async for event in stream_decide(_stream_request())]

    events = asyncio.run(collect())
    batches = [event for event in events if event["type"] == "action_batch"]
    assert len(batches) == 1
    assert [action["name"] for action in batches[0]["actions"]] == ["type", "click"]
    assert not [event for event in events if event["type"] == "action"]
    assert events[-1]["decision_type"] == "action"
    assert events[-1]["highlight"] == ["ax-2", "ax-1"]


def test_empty_reasoning_only_stream_is_logged_and_retried(monkeypatch) -> None:
    attempts = [
        [
            'data: {"choices":[{"delta":{"reasoning_content":"internal reasoning"},"finish_reason":"stop"}]}',
            "data: [DONE]",
        ],
        [
            'data: {"choices":[{"delta":{"content":"ANSWER\\nok"},"finish_reason":"stop"}]}',
            "data: [DONE]",
        ],
    ]
    logged_events: list[dict] = []

    class FakeStreamResponse:
        status_code = 200
        headers = {"content-type": "text/event-stream", "x-request-id": "upstream-123"}

        def __init__(self, lines) -> None:
            self.lines = lines

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        def raise_for_status(self) -> None:
            return None

        async def aiter_lines(self):
            for line in self.lines:
                yield line

    class FakeAsyncClient:
        calls = 0

        def __init__(self, **_kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        def stream(self, *_args, **_kwargs):
            lines = attempts[FakeAsyncClient.calls]
            FakeAsyncClient.calls += 1
            return FakeStreamResponse(lines)

    async def no_sleep(_seconds: float) -> None:
        return None

    def capture_log(_logger, _level, _message, **fields) -> None:
        logged_events.append(fields)

    monkeypatch.setattr(llm_module.httpx, "AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(llm_module.asyncio, "sleep", no_sleep)
    monkeypatch.setattr(llm_module, "log_event", capture_log)
    client = OpenAICompatibleClient(
        LLMConfig(base_url="https://api.openai.com/v1", model="test-model"),
        "secret",
    )

    async def collect():
        return [event async for event in client.stream_complete([{"role": "user", "content": "hello"}])]

    events = asyncio.run(collect())
    empty_log = next(event for event in logged_events if event["event"] == "llm_stream_empty_content")

    assert FakeAsyncClient.calls == 2
    assert "".join(event.get("delta", "") for event in events) == "ANSWER\nok"
    assert empty_log["retrying"] is True
    assert empty_log["reasoning_deltas"] == 1
    assert empty_log["reasoning_chars"] == len("internal reasoning")
    assert empty_log["content_deltas"] == 0
    assert empty_log["done_seen"] is True
    assert empty_log["finish_reason"] == "stop"
    assert empty_log["response_content_type"] == "text/event-stream"
    assert empty_log["upstream_request_id"] == "upstream-123"
    assert "internal reasoning" not in json.dumps(empty_log)


def test_empty_stream_fails_after_four_diagnosed_attempts(monkeypatch) -> None:
    logged_events: list[dict] = []

    class FakeStreamResponse:
        status_code = 200
        headers = {"content-type": "text/event-stream"}

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        def raise_for_status(self) -> None:
            return None

        async def aiter_lines(self):
            yield 'data: {"choices":[]}'
            yield "data: [DONE]"

    class FakeAsyncClient:
        calls = 0

        def __init__(self, **_kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args) -> None:
            return None

        def stream(self, *_args, **_kwargs):
            FakeAsyncClient.calls += 1
            return FakeStreamResponse()

    async def no_sleep(_seconds: float) -> None:
        return None

    def capture_log(_logger, _level, _message, **fields) -> None:
        logged_events.append(fields)

    monkeypatch.setattr(llm_module.httpx, "AsyncClient", FakeAsyncClient)
    monkeypatch.setattr(llm_module.asyncio, "sleep", no_sleep)
    monkeypatch.setattr(llm_module, "log_event", capture_log)
    client = OpenAICompatibleClient(
        LLMConfig(base_url="https://api.openai.com/v1", model="test-model"),
        "secret",
    )

    async def collect():
        return [event async for event in client.stream_complete([{"role": "user", "content": "hello"}])]

    try:
        asyncio.run(collect())
        raise AssertionError("expected EmptyLLMStreamError")
    except EmptyLLMStreamError as exc:
        assert "连续 4 次" in str(exc)

    empty_logs = [event for event in logged_events if event["event"] == "llm_stream_empty_content"]
    assert FakeAsyncClient.calls == 4
    assert len(empty_logs) == 4
    assert [event["retrying"] for event in empty_logs] == [True, True, True, False]
    assert all(event["empty_choice_events"] == 1 for event in empty_logs)


def test_invalid_action_json_is_sent_back_to_model_for_regeneration(monkeypatch) -> None:
    class FakeLLMClient:
        calls = 0
        messages: list[list[dict[str, str]]] = []

        def __init__(self, _config, _api_key) -> None:
            pass

        async def stream_complete(self, messages, **_kwargs):
            FakeLLMClient.calls += 1
            FakeLLMClient.messages.append(messages)
            if FakeLLMClient.calls == 1:
                content = 'ACTION\n{"page_summary":"列表页","reason":"查看详情","highlight":["ax-1"],"action":{"name":"click","ref":"ax-1" "broken":true}}'
            else:
                content = 'ACTION\n{"page_summary":"列表页","reason":"查看详情","highlight":["ax-1"],"action":{"name":"click","ref":"ax-1"}}'
            yield {"type": "delta", "delta": content}
            yield {
                "type": "usage",
                "usage": {
                    "input_tokens": 10,
                    "output_tokens": 5,
                    "total_tokens": 15,
                    "estimated": False,
                },
            }

    monkeypatch.setattr(agent_module, "OpenAICompatibleClient", FakeLLMClient)

    async def collect():
        return [event async for event in stream_decide(_stream_request())]

    events = asyncio.run(collect())
    usage_events = [event for event in events if event["type"] == "usage"]
    action = next(event["action"] for event in events if event["type"] == "action")

    assert FakeLLMClient.calls == 2
    assert len(usage_events) == 2
    assert sum(event["usage"]["total_tokens"] for event in usage_events) == 30
    assert action == {"name": "click", "reason": "查看详情", "ref": "ax-1"}
    assert "上一条回复不符合" in FakeLLMClient.messages[1][-1]["content"]
    assert events[-1]["decision_type"] == "action"


def test_premature_terminal_answer_is_retracted_and_regenerated_as_action(monkeypatch) -> None:
    class FakeLLMClient:
        calls = 0
        messages: list[list[dict[str, str]]] = []

        def __init__(self, _config, _api_key) -> None:
            pass

        async def stream_complete(self, messages, **_kwargs):
            FakeLLMClient.calls += 1
            FakeLLMClient.messages.append(messages)
            content = (
                'ANSWER\nMETA {"page_summary":"搜索首页","reason":"先回应用户","highlight":[],'
                '"pet":[{"expression":"wave","duration_ms":1000}]}\n'
                "👋 向你挥手！接下来我会帮你搜索，请在下一轮告诉我准备搜索。"
                if FakeLLMClient.calls == 1
                else (
                    'ACTION\n{"page_summary":"搜索首页","reason":"立即执行搜索",'
                    '"highlight":["ax-1"],"pet":[{"expression":"wave","duration_ms":1000}],'
                    '"action":{"name":"click","ref":"ax-1","reason":"打开搜索"}}'
                )
            )
            yield {"type": "delta", "delta": content}
            yield {
                "type": "usage",
                "usage": {
                    "input_tokens": 10,
                    "output_tokens": 5,
                    "total_tokens": 15,
                    "estimated": False,
                },
            }

    monkeypatch.setattr(agent_module, "OpenAICompatibleClient", FakeLLMClient)

    async def collect():
        return [event async for event in stream_decide(_stream_request())]

    events = asyncio.run(collect())

    assert FakeLLMClient.calls == 2
    assert len([event for event in events if event["type"] == "answer_reset"]) == 1
    assert next(event["action"] for event in events if event["type"] == "action")["ref"] == "ax-1"
    assert events[-1]["decision_type"] == "action"
    assert "终止性决策" in FakeLLMClient.messages[1][-1]["content"]
    assert sum(
        event["usage"]["total_tokens"]
        for event in events
        if event["type"] == "usage"
    ) == 30


def test_unknown_action_ref_is_sent_back_to_model_for_regeneration(monkeypatch) -> None:
    class FakeLLMClient:
        calls = 0
        messages: list[list[dict[str, str]]] = []

        def __init__(self, _config, _api_key) -> None:
            pass

        async def stream_complete(self, messages, **_kwargs):
            FakeLLMClient.calls += 1
            FakeLLMClient.messages.append(messages)
            ref = "ax-missing" if FakeLLMClient.calls == 1 else "ax-1"
            yield {"type": "delta", "delta": f'ACTION\n{{"page_summary":"列表页","reason":"查看详情","highlight":["{ref}"],"action":{{"name":"click","ref":"{ref}"}}}}'}
            yield {"type": "usage", "usage": {"input_tokens": 1, "output_tokens": 1, "total_tokens": 2}}

    monkeypatch.setattr(agent_module, "OpenAICompatibleClient", FakeLLMClient)

    async def collect():
        return [event async for event in stream_decide(_stream_request())]

    events = asyncio.run(collect())
    action = next(event["action"] for event in events if event["type"] == "action")

    assert FakeLLMClient.calls == 2
    assert action["ref"] == "ax-1"
    assert "ax-missing" in FakeLLMClient.messages[1][-1]["content"]
    assert "快照" in FakeLLMClient.messages[1][-1]["content"]


def test_answer_only_stream_rejects_action_and_regenerates_answer(monkeypatch) -> None:
    class FakeLLMClient:
        calls = 0
        messages: list[list[dict[str, str]]] = []

        def __init__(self, _config, _api_key) -> None:
            pass

        async def stream_complete(self, messages, **_kwargs):
            FakeLLMClient.calls += 1
            FakeLLMClient.messages.append(messages)
            content = (
                'ACTION\n{"page_summary":"结果页","reason":"继续查找","highlight":[],"action":{"name":"scroll","direction":"down"}}'
                if FakeLLMClient.calls == 1
                else 'ANSWER\nMETA {"page_summary":"结果页","reason":"根据现有信息回答","highlight":[]}\n根据当前页面和已执行动作，现有结论如下。'
            )
            yield {"type": "delta", "delta": content}
            yield {
                "type": "usage",
                "usage": {
                    "input_tokens": 10,
                    "output_tokens": 5,
                    "total_tokens": 15,
                    "estimated": False,
                },
            }

    monkeypatch.setattr(agent_module, "OpenAICompatibleClient", FakeLLMClient)
    request = _stream_request().model_copy(update={"response_mode": "answer_only"})

    async def collect():
        return [event async for event in stream_decide(request)]

    events = asyncio.run(collect())
    usage_events = [event for event in events if event["type"] == "usage"]

    assert FakeLLMClient.calls == 2
    assert not [event for event in events if event["type"] == "action"]
    assert "".join(event.get("delta", "") for event in events) == "根据当前页面和已执行动作，现有结论如下。"
    assert sum(event["usage"]["total_tokens"] for event in usage_events) == 30
    assert "只能是 ANSWER" in FakeLLMClient.messages[1][-1]["content"]
    assert events[-1]["decision_type"] == "answer"


def test_streaming_endpoint_returns_ndjson(monkeypatch) -> None:
    async def fake_stream_decide(_request):
        yield {"type": "answer_delta", "delta": "你"}
        yield {"type": "answer_delta", "delta": "好"}
        yield {
            "type": "usage",
            "usage": {"input_tokens": 10, "output_tokens": 2, "total_tokens": 12, "estimated": False},
        }
        yield {"type": "decision_done", "decision_type": "answer"}

    monkeypatch.setattr(main_module, "stream_decide", fake_stream_decide)
    headers = _authorize_backend(monkeypatch)
    payload = _stream_request().model_dump(mode="json")

    async def request_stream():
        transport = httpx.ASGITransport(app=main_module.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.post("/api/agent/stream", json=payload, headers=headers)
            return response

    response = asyncio.run(request_stream())
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/x-ndjson")
    events = [json.loads(line) for line in response.text.splitlines()]
    assert "".join(event.get("delta", "") for event in events) == "你好"
    assert events[-1]["type"] == "decision_done"


def test_streaming_endpoint_classifies_empty_llm_stream(monkeypatch) -> None:
    async def fake_stream_decide(_request):
        if False:
            yield {}
        raise EmptyLLMStreamError("模型流连续 3 次没有返回文本内容")

    monkeypatch.setattr(main_module, "stream_decide", fake_stream_decide)
    headers = _authorize_backend(monkeypatch)
    payload = _stream_request().model_dump(mode="json")

    async def request_stream():
        transport = httpx.ASGITransport(app=main_module.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.post("/api/agent/stream", json=payload, headers=headers)

    response = asyncio.run(request_stream())
    events = [json.loads(line) for line in response.text.splitlines()]

    assert events == [
        {
            "type": "error",
            "message": "模型流连续 3 次没有返回文本内容",
            "error_stage": "llm_stream",
            "error_type": "empty_content",
        }
    ]
