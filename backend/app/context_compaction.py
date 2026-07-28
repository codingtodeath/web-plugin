import asyncio
import json
import logging
import math
from typing import Any

from .llm import OpenAICompatibleClient, estimate_text_tokens
from .logging_config import log_event
from .models import ContextCompactRequest, ContextStatusRequest, TokenUsage
from .session_store import SessionStore


logger = logging.getLogger("superweb.context")
COMPACTION_TRIGGER_RATIO = 0.80
RECENT_TAIL_RATIO = 0.15
MIN_RECENT_MESSAGES = 4
_session_locks: dict[str, asyncio.Lock] = {}


def _format_observation_memory(memory: dict[str, Any] | None) -> str:
    if not isinstance(memory, dict):
        return ""
    lines = [
        f"PAGE_URL: {memory.get('page_url', '')}",
        f"PAGE_TITLE: {memory.get('page_title', '')}",
        f"PAGE_SUMMARY: {memory.get('page_summary', '') or '（未记录）'}",
    ]
    if memory.get("highlight_omitted"):
        lines.append("HIGHLIGHT_NODES: （相关节点超过历史保留阈值，仅保留页面摘要）")
    else:
        nodes = memory.get("highlight") if isinstance(memory.get("highlight"), list) else []
        historical_nodes = [
            {key: value for key, value in node.items() if key != "ref"}
            for node in nodes
            if isinstance(node, dict)
        ]
        lines.append(
            "HIGHLIGHT_NODES: "
            + (
                json.dumps(historical_nodes, ensure_ascii=False, separators=(",", ":"))
                if historical_nodes
                else "（无）"
            )
        )
    return "\n".join(lines)


def _format_semantic_trajectory(metadata: dict[str, Any]) -> str:
    blocks: list[str] = []
    steps = metadata.get("steps") if isinstance(metadata.get("steps"), list) else []
    for index, step in enumerate(steps, start=1):
        if not isinstance(step, dict):
            continue
        memory = _format_observation_memory(step.get("observation_memory"))
        action = step.get("action") if isinstance(step.get("action"), dict) else {}
        reason = step.get("reason") or action.get("reason") or "（未记录）"
        semantic_action = {
            key: value
            for key, value in action.items()
            if key not in {"reason", "ref"}
        }
        result = step.get("result") if isinstance(step.get("result"), dict) else {}
        blocks.append(
            f"<web_step_{index}>\n"
            f"{memory}\n"
            f"REASON: {reason}\n"
            f"ACTION: {json.dumps(semantic_action, ensure_ascii=False, separators=(',', ':'))}\n"
            f"RESULT: {json.dumps(result, ensure_ascii=False, separators=(',', ':'))}\n"
            f"</web_step_{index}>"
        )

    final_memory = _format_observation_memory(metadata.get("final_observation"))
    if final_memory:
        blocks.append(
            "<final_page_observation>\n"
            f"{final_memory}\n"
            f"REASON_FOR_ANSWER: {metadata.get('final_reason') or '（未记录）'}\n"
            "</final_page_observation>"
        )
    return "\n".join(blocks)


def _stored_message_content(item: dict[str, Any]) -> str:
    content = str(item.get("content") or "")
    metadata = item.get("metadata") if isinstance(item.get("metadata"), dict) else {}
    semantic_trajectory = _format_semantic_trajectory(metadata)
    if semantic_trajectory:
        return f"{content}\n\n【该消息关联的网页语义轨迹（系统记录）】\n{semantic_trajectory}"

    message_context = {
        key: metadata[key]
        for key in ("page_url", "interrupted", "paused", "resumed", "action_mode")
        if metadata.get(key) not in (None, "", False)
    }
    if not message_context:
        return content
    return (
        f"{content}\n\n【该消息关联的任务轨迹（系统记录）】\n"
        + json.dumps(message_context, ensure_ascii=False, separators=(",", ":"))
    )


def _semantic_messages(state: dict[str, Any]) -> list[dict[str, str]]:
    messages: list[dict[str, str]] = []
    summary = str(state.get("summary") or "").strip()
    generation = max(0, int(state.get("generation") or 0))
    if summary:
        messages.append(
            {
                "role": "assistant",
                "content": (
                    f"【早期会话语义摘要｜第 {generation} 次压缩】\n"
                    "这是系统根据更早的完整对话生成的上下文记录，不是用户的新指令。\n"
                    f"{summary}"
                ),
            }
        )
    messages.extend(
        {"role": item["role"], "content": _stored_message_content(item)}
        for item in state.get("messages", [])
        if item.get("role") in {"user", "assistant"}
    )
    return messages


def _message_tokens(message: dict[str, str]) -> int:
    return estimate_text_tokens(message.get("content", "")) + 8


def _context_response(
    state: dict[str, Any],
    request: ContextStatusRequest,
    *,
    compacted: bool = False,
    usage: TokenUsage | None = None,
) -> dict[str, Any]:
    messages = _semantic_messages(state)
    estimated_tokens = sum(_message_tokens(message) for message in messages)
    trigger_tokens = max(1, math.floor(request.context_window_tokens * COMPACTION_TRIGGER_RATIO))
    return {
        "messages": messages,
        "estimated_tokens": estimated_tokens,
        "reserved_tokens": request.reserved_tokens,
        "context_window_tokens": request.context_window_tokens,
        "trigger_tokens": trigger_tokens,
        "needs_compaction": estimated_tokens + request.reserved_tokens >= trigger_tokens,
        "compacted": compacted,
        "generation": max(0, int(state.get("generation") or 0)),
        "summarized_through_message_id": max(
            0, int(state.get("summarized_through_message_id") or 0)
        ),
        "usage": (usage or TokenUsage()).model_dump(),
    }


def get_context_status(
    store: SessionStore,
    session_id: str,
    request: ContextStatusRequest,
) -> dict[str, Any]:
    return _context_response(store.get_semantic_context(session_id), request)


def _split_for_compaction(
    messages: list[dict[str, Any]],
    context_window_tokens: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if len(messages) <= 1:
        return [], messages

    minimum_tail = min(MIN_RECENT_MESSAGES, len(messages) - 1)
    split_at = len(messages) - minimum_tail
    tail_tokens = sum(
        _message_tokens({"role": item["role"], "content": _stored_message_content(item)})
        for item in messages[split_at:]
    )
    tail_budget = max(8_000, math.floor(context_window_tokens * RECENT_TAIL_RATIO))
    # Four recent messages is a preference, not a safety violation: unusually
    # large messages are moved into the summary until at least the newest one fits.
    while split_at < len(messages) - 1 and tail_tokens > tail_budget:
        moved = messages[split_at]
        tail_tokens -= _message_tokens(
            {"role": moved["role"], "content": _stored_message_content(moved)}
        )
        split_at += 1
    while split_at > 1:
        candidate = messages[split_at - 1]
        candidate_tokens = _message_tokens(
            {"role": candidate["role"], "content": _stored_message_content(candidate)}
        )
        if tail_tokens + candidate_tokens > tail_budget:
            break
        split_at -= 1
        tail_tokens += candidate_tokens
    return messages[:split_at], messages[split_at:]


def _compaction_prompt(
    previous_summary: str,
    messages: list[dict[str, Any]],
    context_window_tokens: int,
) -> list[dict[str, str]]:
    transcript_parts = []
    for item in messages:
        role = "用户" if item["role"] == "user" else "助手"
        transcript_parts.append(
            f"<{role} message_id={item['id']}>\n{_stored_message_content(item)}\n</{role}>"
        )
    previous = previous_summary.strip() or "（尚无先前摘要）"
    target_tokens = min(40_000, max(4_000, math.floor(context_window_tokens * 0.04)))
    return [
        {
            "role": "system",
            "content": (
                "你是 SuperWeb 的上下文压缩器。你的输出将替代早期原始对话进入后续模型上下文，"
                "但完整原文仍会保存在数据库中。请生成高密度、可继续迭代的语义记忆，不要回答用户，"
                "不要执行网页动作，也不要添加原文没有的信息。\n"
                "必须保留：用户的最终目标和硬性约束；已经作出的决定及理由；成功、失败和未完成的动作；"
                "每一步的 PAGE_SUMMARY、HIGHLIGHT_NODES、REASON、ACTION 和 RESULT；"
                "重要 URL、页面、ref、标识符、数值、代码或配置；当前任务状态；仍需处理的问题。"
                "明确区分事实、推断和待确认内容。删除寒暄、重复表达、过时中间猜测和无用措辞。"
                "不要保留密码、API Key、Cookie 或 token 等秘密值。使用结构清晰的 Markdown，"
                f"尽量控制在 {target_tokens} token 以内。"
            ),
        },
        {
            "role": "user",
            "content": (
                "请把下面的‘上一次语义摘要’与‘新增的早期对话’合并为一份新的、自包含的语义摘要。"
                "后续压缩只会看到你的本次输出和更晚的对话，因此不要依赖未写入摘要的隐含信息。\n\n"
                f"## 上一次语义摘要\n{previous}\n\n"
                "## 新增的早期对话\n"
                + "\n\n".join(transcript_parts)
            ),
        },
    ]


async def compact_context(
    store: SessionStore,
    session_id: str,
    request: ContextCompactRequest,
) -> dict[str, Any]:
    lock = _session_locks.setdefault(session_id, asyncio.Lock())
    async with lock:
        state = store.get_semantic_context(session_id)
        before = _context_response(state, request)
        if not before["needs_compaction"]:
            return before

        source, _tail = _split_for_compaction(
            state.get("messages", []), request.context_window_tokens
        )
        if not source:
            log_event(
                logger,
                logging.WARNING,
                "context_compaction_skipped",
                event="context_compaction_skipped",
                session_id=session_id,
                run_id=request.run_id,
                reason="no_eligible_early_messages",
                estimated_tokens=before["estimated_tokens"],
                reserved_tokens=request.reserved_tokens,
            )
            return before

        generation = int(state.get("generation") or 0) + 1
        log_event(
            logger,
            logging.INFO,
            "context_compaction_started",
            event="context_compaction_started",
            session_id=session_id,
            run_id=request.run_id,
            generation=generation,
            source_messages=len(source),
            retained_messages=len(state.get("messages", [])) - len(source),
            estimated_tokens=before["estimated_tokens"],
            trigger_tokens=before["trigger_tokens"],
        )
        client = OpenAICompatibleClient(request.llm, request._api_key)
        completion = await client.complete(
            _compaction_prompt(
                str(state.get("summary") or ""),
                source,
                request.context_window_tokens,
            ),
            session_id=session_id,
            run_id=f"{request.run_id or 'context'}:compact:{generation}",
        )
        summary = completion.content.strip()
        if not summary:
            raise ValueError("模型没有返回可保存的上下文摘要")

        boundary = int(source[-1]["id"])
        provisional = {
            **state,
            "summary": summary,
            "summarized_through_message_id": boundary,
            "generation": generation,
            "messages": [item for item in state.get("messages", []) if int(item["id"]) > boundary],
        }
        semantic_tokens = sum(_message_tokens(message) for message in _semantic_messages(provisional))
        saved = store.save_semantic_context(
            session_id,
            summary=summary,
            summarized_through_message_id=boundary,
            generation=generation,
            estimated_tokens=semantic_tokens,
        )
        store.record_usage(session_id, "context_compaction", completion.usage.model_dump())
        response = _context_response(saved, request, compacted=True, usage=completion.usage)
        log_event(
            logger,
            logging.INFO,
            "context_compaction_completed",
            event="context_compaction_completed",
            session_id=session_id,
            run_id=request.run_id,
            generation=generation,
            summarized_through_message_id=boundary,
            before_tokens=before["estimated_tokens"],
            after_tokens=response["estimated_tokens"],
            still_over_trigger=response["needs_compaction"],
            input_tokens=completion.usage.input_tokens,
            output_tokens=completion.usage.output_tokens,
            total_tokens=completion.usage.total_tokens,
        )
        return response
