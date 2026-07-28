import asyncio
from dataclasses import dataclass
import json
import logging
import math
import time
from typing import Any, AsyncIterator
from urllib.parse import urlsplit

import httpx

from .logging_config import log_event
from .models import LLMConfig, TokenUsage


logger = logging.getLogger("superweb.llm")
MAX_ATTEMPTS = 4
RETRY_BASE_SECONDS = 0.75
RETRY_MAX_SECONDS = 6.0
RETRYABLE_STATUS_CODES = {429, 502, 503, 504}


def _retry_delay(attempt: int) -> float:
    """Leave enough time for a local proxy or upstream gateway to recover."""
    return min(RETRY_BASE_SECONDS * (2 ** max(0, attempt - 1)), RETRY_MAX_SECONDS)


@dataclass(frozen=True)
class CompletionResult:
    content: str
    usage: TokenUsage


class RetryableStreamStatus(Exception):
    def __init__(self, status_code: int) -> None:
        super().__init__(f"retryable upstream status: {status_code}")
        self.status_code = status_code


class EmptyLLMStreamError(ValueError):
    """The upstream stream ended without any user-visible text."""


@dataclass
class StreamDiagnostics:
    sse_lines: int = 0
    json_events: int = 0
    invalid_json_events: int = 0
    events_with_choices: int = 0
    empty_choice_events: int = 0
    content_deltas: int = 0
    content_chars: int = 0
    reasoning_deltas: int = 0
    reasoning_chars: int = 0
    first_reasoning_ms: float | None = None
    last_reasoning_ms: float | None = None
    first_content_ms: float | None = None
    last_content_ms: float | None = None
    usage_events: int = 0
    done_seen: bool = False
    finish_reason: str | None = None
    response_content_type: str = ""
    upstream_request_id: str = ""
    upstream_error_type: str = ""
    upstream_error_code: str = ""
    last_event_shapes: list[dict[str, Any]] | None = None

    def add_shape(self, event: dict[str, Any]) -> None:
        if self.last_event_shapes is None:
            self.last_event_shapes = []
        self.last_event_shapes.append(_event_shape(event))
        del self.last_event_shapes[:-3]

    def log_fields(self) -> dict[str, Any]:
        return {
            "sse_lines": self.sse_lines,
            "json_events": self.json_events,
            "invalid_json_events": self.invalid_json_events,
            "events_with_choices": self.events_with_choices,
            "empty_choice_events": self.empty_choice_events,
            "content_deltas": self.content_deltas,
            "content_chars": self.content_chars,
            "reasoning_deltas": self.reasoning_deltas,
            "reasoning_chars": self.reasoning_chars,
            "first_reasoning_ms": self.first_reasoning_ms,
            "last_reasoning_ms": self.last_reasoning_ms,
            "first_content_ms": self.first_content_ms,
            "last_content_ms": self.last_content_ms,
            "usage_events": self.usage_events,
            "done_seen": self.done_seen,
            "finish_reason": self.finish_reason,
            "response_content_type": self.response_content_type,
            "upstream_request_id": self.upstream_request_id,
            "upstream_error_type": self.upstream_error_type,
            "upstream_error_code": self.upstream_error_code,
            "last_event_shapes": self.last_event_shapes or [],
        }


def _dict_keys(value: Any) -> list[str]:
    if not isinstance(value, dict):
        return []
    return sorted(str(key) for key in value.keys())[:30]


def _event_shape(event: dict[str, Any]) -> dict[str, Any]:
    """Describe an SSE event without logging any model-generated values."""
    shape: dict[str, Any] = {"event_keys": _dict_keys(event)}
    choices = event.get("choices")
    if isinstance(choices, list):
        shape["choices_count"] = len(choices)
        if choices and isinstance(choices[0], dict):
            choice = choices[0]
            shape["choice_keys"] = _dict_keys(choice)
            shape["delta_keys"] = _dict_keys(choice.get("delta"))
            shape["message_keys"] = _dict_keys(choice.get("message"))
    error = event.get("error")
    if isinstance(error, dict):
        shape["error_keys"] = _dict_keys(error)
    return shape


def estimate_text_tokens(text: str) -> int:
    cjk_chars = sum(1 for char in text if "\u3400" <= char <= "\u9fff")
    other_chars = max(0, len(text) - cjk_chars)
    return cjk_chars + math.ceil(other_chars / 4)


def extract_usage(data: dict[str, Any], messages: list[dict[str, str]], content: str) -> TokenUsage:
    raw = data.get("usage")
    if isinstance(raw, dict):
        has_usage_fields = any(
            key in raw for key in ("prompt_tokens", "completion_tokens", "input_tokens", "output_tokens", "total_tokens")
        )
        input_tokens = raw.get("prompt_tokens", raw.get("input_tokens", 0))
        output_tokens = raw.get("completion_tokens", raw.get("output_tokens", 0))
        total_tokens = raw.get("total_tokens", 0)
        if has_usage_fields and isinstance(input_tokens, int) and isinstance(output_tokens, int):
            input_tokens = max(0, input_tokens)
            output_tokens = max(0, output_tokens)
            if not isinstance(total_tokens, int) or total_tokens <= 0:
                total_tokens = input_tokens + output_tokens
            return TokenUsage(
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                total_tokens=max(0, total_tokens),
                estimated=False,
            )

    input_text = "".join(item.get("content", "") for item in messages)
    input_tokens = estimate_text_tokens(input_text)
    output_tokens = estimate_text_tokens(content)
    return TokenUsage(
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        total_tokens=input_tokens + output_tokens,
        estimated=True,
    )


def extract_model_ids(data: Any) -> list[str]:
    if not isinstance(data, dict) or not isinstance(data.get("data"), list):
        raise ValueError("模型服务返回的不是标准 Models 响应")

    model_ids: set[str] = set()
    for item in data["data"]:
        candidate = item.get("id") if isinstance(item, dict) else item
        if isinstance(candidate, str) and candidate.strip():
            model_ids.add(candidate.strip()[:200])
    return sorted(model_ids, key=str.casefold)


async def fetch_available_models(base_url: str, api_key: str) -> list[str]:
    if not str(api_key or "").strip():
        raise ValueError("后端没有可用的 API Key")

    url = f"{str(base_url).rstrip('/')}/models"
    headers = {"Authorization": f"Bearer {str(api_key).strip()}"}
    parsed = urlsplit(url)
    trust_environment_proxy = (parsed.hostname or "").lower() not in {"localhost", "127.0.0.1", "::1"}
    timeout = httpx.Timeout(connect=20.0, read=60.0, write=20.0, pool=20.0)
    async with httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=True,
        trust_env=trust_environment_proxy,
    ) as client:
        response = await client.get(url, headers=headers)
    response.raise_for_status()
    try:
        data = response.json()
    except ValueError as exc:
        raise ValueError("模型服务返回的不是有效 JSON") from exc
    return extract_model_ids(data)


class OpenAICompatibleClient:
    """Minimal text-only client for OpenAI-compatible Chat Completions APIs."""

    def __init__(self, config: LLMConfig, api_key: str) -> None:
        if not str(api_key or "").strip():
            raise ValueError("后端没有可用的 API Key")
        self.config = config
        self.api_key = str(api_key).strip()

    async def complete(
        self,
        messages: list[dict[str, str]],
        session_id: str | None = None,
        run_id: str | None = None,
    ) -> CompletionResult:
        base_url = str(self.config.base_url).rstrip("/")
        url = f"{base_url}/chat/completions"
        payload = {"model": self.config.model, "messages": messages}
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        parsed = urlsplit(url)
        host = parsed.hostname or "unknown"
        if parsed.port:
            host = f"{host}:{parsed.port}"
        safe_endpoint = f"{parsed.scheme}://{host}{parsed.path}"
        trust_environment_proxy = (parsed.hostname or "").lower() not in {"localhost", "127.0.0.1", "::1"}
        prompt_chars = sum(len(item.get("content", "")) for item in messages)
        timeout = httpx.Timeout(connect=20.0, read=300.0, write=120.0, pool=20.0)
        response: httpx.Response | None = None

        for attempt in range(1, MAX_ATTEMPTS + 1):
            started = time.perf_counter()
            try:
                # 每次重试都建立新连接，避免复用已被兼容服务关闭的连接。
                async with httpx.AsyncClient(
                    timeout=timeout,
                    follow_redirects=True,
                    trust_env=trust_environment_proxy,
                ) as client:
                    response = await client.post(url, headers=headers, json=payload)

                if response.status_code in RETRYABLE_STATUS_CODES and attempt < MAX_ATTEMPTS:
                    log_event(
                        logger,
                        logging.WARNING,
                        "llm_retryable_status",
                        event="llm_retryable_status",
                        session_id=session_id,
                        run_id=run_id,
                        model=self.config.model,
                        endpoint=safe_endpoint,
                        attempt=attempt,
                        status_code=response.status_code,
                        duration_ms=round((time.perf_counter() - started) * 1000, 2),
                    )
                    await asyncio.sleep(_retry_delay(attempt))
                    continue

                response.raise_for_status()
                log_event(
                    logger,
                    logging.INFO,
                    "llm_request_completed",
                    event="llm_request_completed",
                    session_id=session_id,
                    run_id=run_id,
                    model=self.config.model,
                    endpoint=safe_endpoint,
                    attempt=attempt,
                    status_code=response.status_code,
                    prompt_chars=prompt_chars,
                    response_bytes=len(response.content),
                    duration_ms=round((time.perf_counter() - started) * 1000, 2),
                )
                break
            except httpx.RequestError as exc:
                log_event(
                    logger,
                    logging.WARNING if attempt < MAX_ATTEMPTS else logging.ERROR,
                    "llm_transport_error",
                    event="llm_transport_error",
                    session_id=session_id,
                    run_id=run_id,
                    model=self.config.model,
                    endpoint=safe_endpoint,
                    attempt=attempt,
                    max_attempts=MAX_ATTEMPTS,
                    error_type=type(exc).__name__,
                    error=str(exc)[:500],
                    duration_ms=round((time.perf_counter() - started) * 1000, 2),
                )
                if attempt >= MAX_ATTEMPTS:
                    raise
                await asyncio.sleep(_retry_delay(attempt))

        if response is None:
            raise ValueError("模型服务没有返回响应")

        try:
            data: dict[str, Any] = response.json()
        except ValueError as exc:
            raise ValueError("模型服务返回的不是有效 JSON") from exc

        try:
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise ValueError("模型服务返回的不是标准 Chat Completions 响应") from exc

        if not isinstance(content, str) or not content.strip():
            raise ValueError("模型没有返回文本内容")
        usage = extract_usage(data, messages, content)
        log_event(
            logger,
            logging.INFO,
            "llm_token_usage",
            event="llm_token_usage",
            session_id=session_id,
            run_id=run_id,
            model=self.config.model,
            input_tokens=usage.input_tokens,
            output_tokens=usage.output_tokens,
            total_tokens=usage.total_tokens,
            estimated=usage.estimated,
        )
        return CompletionResult(content=content, usage=usage)

    async def stream_complete(
        self,
        messages: list[dict[str, str]],
        session_id: str | None = None,
        run_id: str | None = None,
    ) -> AsyncIterator[dict[str, Any]]:
        base_url = str(self.config.base_url).rstrip("/")
        url = f"{base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        parsed = urlsplit(url)
        host = parsed.hostname or "unknown"
        if parsed.port:
            host = f"{host}:{parsed.port}"
        safe_endpoint = f"{parsed.scheme}://{host}{parsed.path}"
        trust_environment_proxy = (parsed.hostname or "").lower() not in {"localhost", "127.0.0.1", "::1"}
        timeout = httpx.Timeout(connect=20.0, read=300.0, write=120.0, pool=20.0)
        prompt_chars = sum(len(item.get("content", "")) for item in messages)
        include_usage_option = True

        for attempt in range(1, MAX_ATTEMPTS + 1):
            started = time.perf_counter()
            emitted_content = False
            content_parts: list[str] = []
            raw_usage: dict[str, Any] | None = None
            diagnostics = StreamDiagnostics()
            try:
                while True:
                    payload: dict[str, Any] = {
                        "model": self.config.model,
                        "messages": messages,
                        "stream": True,
                    }
                    if include_usage_option:
                        payload["stream_options"] = {"include_usage": True}

                    async with httpx.AsyncClient(
                        timeout=timeout,
                        follow_redirects=True,
                        trust_env=trust_environment_proxy,
                    ) as client:
                        async with client.stream("POST", url, headers=headers, json=payload) as response:
                            response_headers = getattr(response, "headers", {})
                            diagnostics.response_content_type = response_headers.get("content-type", "")[:200]
                            diagnostics.upstream_request_id = (
                                response_headers.get("x-request-id", "")
                                or response_headers.get("request-id", "")
                            )[:200]
                            if response.status_code in {400, 422} and include_usage_option:
                                await response.aread()
                                include_usage_option = False
                                log_event(
                                    logger,
                                    logging.WARNING,
                                    "llm_stream_usage_option_unsupported",
                                    event="llm_stream_usage_option_unsupported",
                                    session_id=session_id,
                                    run_id=run_id,
                                    model=self.config.model,
                                    endpoint=safe_endpoint,
                                )
                                continue
                            if response.status_code in RETRYABLE_STATUS_CODES and attempt < MAX_ATTEMPTS:
                                await response.aread()
                                raise RetryableStreamStatus(response.status_code)
                            if response.status_code >= 400:
                                # httpx streaming responses do not expose .text until the
                                # body has been consumed. Keep the body available to the API
                                # error handler instead of turning an upstream 4xx/5xx into
                                # ResponseNotRead and abruptly disconnecting the NDJSON stream.
                                await response.aread()
                            response.raise_for_status()

                            async for line in response.aiter_lines():
                                stripped = line.strip()
                                if not stripped or stripped.startswith(":"):
                                    continue
                                diagnostics.sse_lines += 1
                                data_text = stripped[5:].strip() if stripped.startswith("data:") else stripped
                                if data_text == "[DONE]":
                                    diagnostics.done_seen = True
                                    break
                                try:
                                    event = json.loads(data_text)
                                except json.JSONDecodeError:
                                    diagnostics.invalid_json_events += 1
                                    continue

                                if not isinstance(event, dict):
                                    diagnostics.invalid_json_events += 1
                                    continue
                                diagnostics.json_events += 1
                                diagnostics.add_shape(event)

                                upstream_error = event.get("error")
                                if isinstance(upstream_error, dict):
                                    error_type = upstream_error.get("type")
                                    error_code = upstream_error.get("code")
                                    if isinstance(error_type, (str, int)):
                                        diagnostics.upstream_error_type = str(error_type)[:100]
                                    if isinstance(error_code, (str, int)):
                                        diagnostics.upstream_error_code = str(error_code)[:100]

                                if isinstance(event.get("usage"), dict):
                                    raw_usage = event["usage"]
                                    diagnostics.usage_events += 1
                                choices = event.get("choices")
                                if not isinstance(choices, list) or not choices:
                                    diagnostics.empty_choice_events += 1
                                    continue
                                diagnostics.events_with_choices += 1
                                choice = choices[0] if isinstance(choices[0], dict) else {}
                                delta = choice.get("delta") if isinstance(choice.get("delta"), dict) else {}
                                message = choice.get("message") if isinstance(choice.get("message"), dict) else {}
                                finish_reason = choice.get("finish_reason")
                                if isinstance(finish_reason, str):
                                    diagnostics.finish_reason = finish_reason[:100]
                                reasoning = delta.get("reasoning_content")
                                if isinstance(reasoning, str) and reasoning:
                                    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
                                    diagnostics.reasoning_deltas += 1
                                    diagnostics.reasoning_chars += len(reasoning)
                                    if diagnostics.first_reasoning_ms is None:
                                        diagnostics.first_reasoning_ms = elapsed_ms
                                    diagnostics.last_reasoning_ms = elapsed_ms
                                content = delta.get("content", choice.get("text", message.get("content", "")))
                                if isinstance(content, str) and content:
                                    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
                                    emitted_content = True
                                    content_parts.append(content)
                                    diagnostics.content_deltas += 1
                                    diagnostics.content_chars += len(content)
                                    if diagnostics.first_content_ms is None:
                                        diagnostics.first_content_ms = elapsed_ms
                                    diagnostics.last_content_ms = elapsed_ms
                                    yield {"type": "delta", "delta": content}
                    break

                full_content = "".join(content_parts)
                if not full_content.strip():
                    can_retry = attempt < MAX_ATTEMPTS
                    log_event(
                        logger,
                        logging.WARNING if can_retry else logging.ERROR,
                        "llm_stream_empty_content",
                        event="llm_stream_empty_content",
                        session_id=session_id,
                        run_id=run_id,
                        model=self.config.model,
                        endpoint=safe_endpoint,
                        attempt=attempt,
                        max_attempts=MAX_ATTEMPTS,
                        retrying=can_retry,
                        duration_ms=round((time.perf_counter() - started) * 1000, 2),
                        **diagnostics.log_fields(),
                    )
                    if can_retry:
                        await asyncio.sleep(_retry_delay(attempt))
                        continue
                    raise EmptyLLMStreamError(f"模型流连续 {MAX_ATTEMPTS} 次没有返回文本内容")
                usage = extract_usage({"usage": raw_usage} if raw_usage else {}, messages, full_content)
                log_event(
                    logger,
                    logging.INFO,
                    "llm_stream_completed",
                    event="llm_stream_completed",
                    session_id=session_id,
                    run_id=run_id,
                    model=self.config.model,
                    endpoint=safe_endpoint,
                    attempt=attempt,
                    prompt_chars=prompt_chars,
                    output_chars=len(full_content),
                    input_tokens=usage.input_tokens,
                    output_tokens=usage.output_tokens,
                    total_tokens=usage.total_tokens,
                    estimated=usage.estimated,
                    duration_ms=round((time.perf_counter() - started) * 1000, 2),
                    **diagnostics.log_fields(),
                )
                yield {"type": "usage", "usage": usage.model_dump()}
                return
            except RetryableStreamStatus as exc:
                log_event(
                    logger,
                    logging.WARNING,
                    "llm_stream_retryable_status",
                    event="llm_stream_retryable_status",
                    session_id=session_id,
                    run_id=run_id,
                    model=self.config.model,
                    endpoint=safe_endpoint,
                    attempt=attempt,
                    status_code=exc.status_code,
                    duration_ms=round((time.perf_counter() - started) * 1000, 2),
                    **diagnostics.log_fields(),
                )
                await asyncio.sleep(_retry_delay(attempt))
            except httpx.RequestError as exc:
                can_retry = not emitted_content and attempt < MAX_ATTEMPTS
                log_event(
                    logger,
                    logging.WARNING if can_retry else logging.ERROR,
                    "llm_stream_transport_error",
                    event="llm_stream_transport_error",
                    session_id=session_id,
                    run_id=run_id,
                    model=self.config.model,
                    endpoint=safe_endpoint,
                    attempt=attempt,
                    max_attempts=MAX_ATTEMPTS,
                    partial_output=emitted_content,
                    error_type=type(exc).__name__,
                    error=str(exc)[:500],
                    duration_ms=round((time.perf_counter() - started) * 1000, 2),
                    **diagnostics.log_fields(),
                )
                if not can_retry:
                    raise
                await asyncio.sleep(_retry_delay(attempt))

        raise EmptyLLMStreamError("模型流在多次尝试后仍未成功")
