import asyncio

from app import context_compaction as context_module
from app.context_compaction import _stored_message_content, compact_context, get_context_status
from app.llm import CompletionResult
from app.models import ContextCompactRequest, ContextStatusRequest, TokenUsage
from app.session_store import SessionStore


def _request() -> ContextCompactRequest:
    request = ContextCompactRequest(
        context_window_tokens=16_000,
        reserved_tokens=0,
        run_id="run-1",
        llm={
            "base_url": "https://api.openai.com/v1",
            "model": "test-model",
        },
    )
    request._api_key = "secret"
    return request


def test_status_triggers_at_eighty_percent(tmp_path) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    session = store.create_session("https://example.com", "context")
    store.add_message(session["id"], "user", "内容" * 6_500)

    status = get_context_status(
        store,
        session["id"],
        ContextStatusRequest(context_window_tokens=16_000, reserved_tokens=0),
    )
    assert status["trigger_tokens"] == 12_800
    assert status["needs_compaction"] is True


def test_incremental_compaction_preserves_full_messages_and_reuses_summary(tmp_path, monkeypatch) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    session = store.create_session("https://example.com", "context")
    for index in range(8):
        role = "user" if index % 2 == 0 else "assistant"
        store.add_message(session["id"], role, f"第 {index} 条 " + "内容" * 1_500)

    prompts: list[str] = []

    async def fake_complete(self, messages, session_id=None, run_id=None):
        prompts.append(messages[-1]["content"])
        summary = "first-summary" if len(prompts) == 1 else "second-summary"
        return CompletionResult(
            content=summary,
            usage=TokenUsage(input_tokens=20, output_tokens=10, total_tokens=30),
        )

    monkeypatch.setattr(context_module.OpenAICompatibleClient, "complete", fake_complete)
    first = asyncio.run(compact_context(store, session["id"], _request()))

    assert first["compacted"] is True
    assert first["generation"] == 1
    assert first["messages"][0]["content"].endswith("first-summary")
    assert len(store.get_session(session["id"])["messages"]) == 8

    for index in range(8, 12):
        role = "user" if index % 2 == 0 else "assistant"
        store.add_message(session["id"], role, f"第 {index} 条 " + "新增" * 1_500)

    second = asyncio.run(compact_context(store, session["id"], _request()))
    assert second["compacted"] is True
    assert second["generation"] == 2
    assert second["messages"][0]["content"].endswith("second-summary")
    assert "first-summary" in prompts[1]
    assert len(store.get_session(session["id"])["messages"]) == 12
    assert store.get_session(session["id"])["total_tokens"] == 60
    assert store.get_usage_totals()["total_tokens"] == 60

    store.initialize()
    assert store.get_session(session["id"])["total_tokens"] == 60


def test_semantic_record_uses_page_summary_and_highlight_instead_of_full_tree() -> None:
    content = _stored_message_content(
        {
            "content": "已打开项目仓库。",
            "metadata": {
                "steps": [
                    {
                        "action": {"name": "click", "ref": "ax-1"},
                        "reason": "打开代码仓库",
                        "result": {"ok": True, "message": "已打开"},
                        "observation_memory": {
                            "page_url": "https://example.com",
                            "page_summary": "项目介绍页，包含代码仓库入口。",
                            "highlight_refs": ["ax-1"],
                            "highlight": [
                                {"role": "navigation", "depth": 1, "name": "Resources"},
                                {"role": "link", "depth": 2, "ref": "ax-1", "name": "Code"},
                            ],
                            "highlight_omitted": False,
                        },
                    }
                ],
                "full_accessibility_tree": "不应该进入语义上下文",
            },
        }
    )
    assert "PAGE_SUMMARY: 项目介绍页" in content
    assert '"ref":"ax-1"' not in content
    assert '"role":"link","depth":2,"name":"Code"' in content
    assert "REASON: 打开代码仓库" in content
    assert "ACTION:" in content and "RESULT:" in content
    assert "不应该进入语义上下文" not in content
