from contextlib import asynccontextmanager
import asyncio
import json
import logging
import time
from urllib.parse import urlsplit
from uuid import uuid4

import httpx

from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse, StreamingResponse

from .logging_config import (
    configure_logging,
    log_event,
    reset_request_id,
    set_request_id,
)

LOG_PATH = configure_logging()
logger = logging.getLogger("superweb.api")


def safe_url_for_log(value: str) -> str:
    try:
        parsed = urlsplit(value)
        host = parsed.hostname or ""
        if parsed.port:
            host = f"{host}:{parsed.port}"
        return f"{parsed.scheme}://{host}{parsed.path}"[:1_000]
    except ValueError:
        return "invalid-url"


def safe_httpx_response_text(response: httpx.Response, limit: int = 500) -> str:
    try:
        return response.text[:limit]
    except httpx.ResponseNotRead:
        return "<upstream response body was not read>"

from .agent import decide, stream_decide
from .context_compaction import compact_context, get_context_status
from .llm import EmptyLLMStreamError, fetch_available_models
from .models import (
    AgentDecision,
    AgentRequest,
    ApiKeyUpdate,
    ClientLogCreate,
    ContextCompactRequest,
    ContextStatusRequest,
    ModelCatalogRequest,
    ModelCatalogResponse,
    PairingRequest,
    PairingResponse,
    PlanGenerateRequest,
    PlanGenerateResponse,
    PlanProgressUpdate,
    PlanState,
    SecurityStatus,
    SemanticContextState,
    SessionCreate,
    SessionDetail,
    SessionSummary,
    SessionUpdate,
    StoredMessage,
    StoredMessageCreate,
    ToolExecuteRequest,
    UsageSummary,
    WorkspaceState,
)
from .planner import generate_plan
from .session_store import session_store
from .security import (
    PAIRING_HEADER,
    CredentialStorageError,
    credential_store,
    is_extension_origin,
)
from .workspace_tools import execute_workspace_action


@asynccontextmanager
async def lifespan(_app: FastAPI):
    session_store.initialize()
    pairing_code = credential_store.initialize()
    security_status = credential_store.status()
    print(
        "\n"
        "============================================================\n"
        f" SuperWeb 首次配对码：{pairing_code}\n"
        " 请在扩展设置页输入此配对码。配对成功后该码立即失效。\n"
        "============================================================\n",
        flush=True,
    )
    log_event(
        logger,
        logging.INFO,
        "application_started",
        event="application_started",
        database_path=str(session_store.database_path),
        log_path=str(LOG_PATH),
        api_key_configured=security_status["api_key_configured"],
        paired_extension_origins=len(credential_store.get_allowed_origins()),
    )
    yield


app = FastAPI(title="SuperWeb Agent API", version="0.7.0", lifespan=lifespan)


def cors_headers(origin: str) -> dict[str, str]:
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": f"Content-Type, X-Request-ID, {PAIRING_HEADER}",
        "Access-Control-Max-Age": "600",
        "Vary": "Origin",
    }


@app.middleware("http")
async def local_api_security(request: Request, call_next):
    path = request.url.path
    origin = request.headers.get("origin", "").strip()
    pairing_path = path == "/api/security/pair"

    try:
        origin_allowed = not origin or (
            is_extension_origin(origin) if pairing_path else credential_store.is_origin_allowed(origin)
        )
    except CredentialStorageError as exc:
        return JSONResponse(status_code=503, content={"detail": str(exc)})

    if not origin_allowed:
        return JSONResponse(status_code=403, content={"detail": "该扩展来源尚未与后端配对"})

    if request.method == "OPTIONS":
        if not origin:
            return JSONResponse(status_code=400, content={"detail": "CORS 预检缺少 Origin"})
        return Response(status_code=204, headers=cors_headers(origin))

    if path.startswith("/api/") and not pairing_path:
        try:
            authenticated = credential_store.verify_pairing_token(request.headers.get(PAIRING_HEADER))
        except CredentialStorageError as exc:
            return JSONResponse(status_code=503, content={"detail": str(exc)})
        if not authenticated:
            return JSONResponse(status_code=401, content={"detail": "后端配对令牌无效，请在扩展设置页重新配对"})

    response = await call_next(request)
    if origin:
        for key, value in cors_headers(origin).items():
            response.headers[key] = value
    return response


def attach_backend_api_key(payload):
    try:
        payload._api_key = credential_store.require_api_key()
    except CredentialStorageError as exc:
        code = 409 if str(exc) == "尚未在后端配置 API Key" else 503
        raise HTTPException(status_code=code, detail=str(exc)) from exc
    return payload


@app.middleware("http")
async def request_logging(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID", "")[:100] or str(uuid4())
    token = set_request_id(request_id)
    started = time.perf_counter()
    log_event(
        logger,
        logging.INFO,
        "http_request_started",
        event="http_request_started",
        method=request.method,
        path=request.url.path,
    )
    try:
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        log_event(
            logger,
            logging.INFO,
            "http_request_completed",
            event="http_request_completed",
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=round((time.perf_counter() - started) * 1000, 2),
        )
        return response
    except Exception:
        logger.exception(
            "http_request_failed",
            extra={
                "event_data": {
                    "event": "http_request_failed",
                    "method": request.method,
                    "path": request.url.path,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 2),
                }
            },
        )
        raise
    finally:
        reset_request_id(token)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/security/pair", response_model=PairingResponse)
async def pair_extension(payload: PairingRequest, request: Request) -> dict:
    header_origin = request.headers.get("origin", "").strip()
    extension_origin = payload.extension_origin.strip()
    if header_origin and header_origin != extension_origin:
        raise HTTPException(status_code=403, detail="请求 Origin 与扩展身份不一致")
    try:
        token = credential_store.pair(payload.code, extension_origin)
        security_status = credential_store.status()
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except CredentialStorageError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    log_event(
        logger,
        logging.INFO,
        "extension_paired",
        event="extension_paired",
        extension_origin=extension_origin,
        api_key_configured=security_status["api_key_configured"],
    )
    return {"pairing_token": token, **security_status}


@app.get("/api/security/status", response_model=SecurityStatus)
async def get_security_status() -> dict:
    try:
        return credential_store.status()
    except CredentialStorageError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/security/api-key", response_model=SecurityStatus)
async def store_api_key(payload: ApiKeyUpdate) -> dict:
    try:
        api_key_mask = credential_store.set_api_key(payload.api_key)
    except (CredentialStorageError, ValueError) as exc:
        code = 503 if isinstance(exc, CredentialStorageError) else 422
        raise HTTPException(status_code=code, detail=str(exc)) from exc
    log_event(
        logger,
        logging.INFO,
        "api_key_stored",
        event="api_key_stored",
        api_key_mask=api_key_mask,
    )
    return {"api_key_configured": True, "api_key_mask": api_key_mask}


@app.post("/api/models", response_model=ModelCatalogResponse)
async def get_available_models(payload: ModelCatalogRequest) -> dict[str, list[str]]:
    attach_backend_api_key(payload)
    try:
        models = await fetch_available_models(str(payload.base_url), payload._api_key)
    except httpx.HTTPStatusError as exc:
        upstream_status = exc.response.status_code
        log_event(
            logger,
            logging.WARNING,
            "model_catalog_upstream_error",
            event="model_catalog_upstream_error",
            upstream_status=upstream_status,
            base_url=safe_url_for_log(str(payload.base_url)),
        )
        raise HTTPException(
            status_code=502,
            detail=f"模型服务拒绝获取模型列表（上游状态码 {upstream_status}）",
        ) from exc
    except httpx.RequestError as exc:
        log_event(
            logger,
            logging.WARNING,
            "model_catalog_transport_error",
            event="model_catalog_transport_error",
            error_type=type(exc).__name__,
            base_url=safe_url_for_log(str(payload.base_url)),
        )
        raise HTTPException(status_code=502, detail="无法连接模型服务获取模型列表") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    log_event(
        logger,
        logging.INFO,
        "model_catalog_loaded",
        event="model_catalog_loaded",
        model_count=len(models),
        base_url=safe_url_for_log(str(payload.base_url)),
    )
    return {"models": models}


@app.post("/api/logs/client", status_code=status.HTTP_204_NO_CONTENT)
async def receive_client_log(payload: ClientLogCreate) -> Response:
    levels = {"info": logging.INFO, "warning": logging.WARNING, "error": logging.ERROR}
    details = payload.details
    log_event(
        logger,
        levels[payload.level],
        "browser_extension_event",
        event="browser_extension_event",
        client_event=payload.event,
        client_message=payload.message,
        session_id=payload.session_id,
        run_id=details.get("runId"),
        client_request_id=details.get("requestId"),
        tab_id=details.get("tabId"),
        scope_window_id=details.get("scopeWindowId"),
        action_name=details.get("actionName"),
        action_step=details.get("actionStep"),
        decision_round=details.get("decisionRound"),
        client_log_id=details.get("clientLogId"),
        client_timestamp=details.get("clientTimestamp"),
        client_details=details,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/api/sessions", response_model=list[SessionSummary])
async def list_sessions() -> list[dict]:
    return session_store.list_sessions()


@app.get("/api/usage", response_model=UsageSummary)
async def get_usage_totals() -> dict:
    return session_store.get_usage_totals()


@app.post("/api/sessions", response_model=SessionDetail, status_code=status.HTTP_201_CREATED)
async def create_session(payload: SessionCreate) -> dict:
    session = session_store.create_session(payload.start_url, payload.title)
    log_event(
        logger,
        logging.INFO,
        "session_created",
        event="session_created",
        session_id=session["id"],
        start_url=safe_url_for_log(payload.start_url),
    )
    return session


@app.get("/api/sessions/{session_id}", response_model=SessionDetail)
async def get_session(session_id: str) -> dict:
    try:
        return session_store.get_session(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话不存在") from exc


@app.patch("/api/sessions/{session_id}", response_model=SessionDetail)
async def update_session(session_id: str, payload: SessionUpdate) -> dict:
    try:
        session = session_store.update_session(
            session_id,
            title=payload.title,
            pinned=payload.pinned,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话不存在") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    log_event(
        logger,
        logging.INFO,
        "session_updated",
        event="session_updated",
        session_id=session_id,
        title_changed=payload.title is not None,
        pinned=payload.pinned,
    )
    return session


@app.post("/api/sessions/{session_id}/messages", response_model=StoredMessage, status_code=status.HTTP_201_CREATED)
async def add_session_message(session_id: str, payload: StoredMessageCreate) -> dict:
    try:
        message = session_store.add_message(session_id, payload.role, payload.content, payload.metadata)
        log_event(
            logger,
            logging.INFO,
            "session_message_stored",
            event="session_message_stored",
            session_id=session_id,
            message_id=message["id"],
            role=payload.role,
            content_chars=len(payload.content),
            run_id=payload.metadata.get("run_id"),
        )
        return message
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话不存在") from exc


@app.get("/api/sessions/{session_id}/workspace", response_model=WorkspaceState)
async def get_session_workspace(session_id: str) -> dict:
    try:
        return session_store.get_workspace(session_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话不存在") from exc


@app.post("/api/sessions/{session_id}/tools/execute")
async def run_workspace_tool(session_id: str, payload: ToolExecuteRequest) -> dict:
    try:
        result = execute_workspace_action(
            session_store,
            session_id,
            payload.action,
            payload.output_directory,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话、笔记或文件记录不存在") from exc
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except (FileNotFoundError, ValueError, OSError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    log_event(
        logger,
        logging.INFO,
        "workspace_tool_executed",
        event="workspace_tool_executed",
        session_id=session_id,
        action_name=payload.action.name,
        ok=result.get("ok"),
        relative_path=(result.get("file") or {}).get("relative_path"),
        note_key=(result.get("note") or {}).get("key"),
    )
    return result


@app.post("/api/sessions/{session_id}/plans/generate", response_model=PlanGenerateResponse)
async def generate_session_plan(session_id: str, payload: PlanGenerateRequest) -> dict:
    try:
        existing = session_store.get_plan(session_id, payload.plan_id) if payload.plan_id else None
        request = payload.model_copy(update={"session_id": session_id})
        attach_backend_api_key(request)
        generated, usage = await generate_plan(request, existing)
        if existing:
            plan = session_store.revise_plan(
                session_id,
                existing["id"],
                summary=generated["summary"],
                steps=generated["steps"],
                cross_tab_execution=request.cross_tab_execution,
            )
        else:
            plan = session_store.create_plan(
                session_id,
                original_request=payload.user_request,
                summary=generated["summary"],
                steps=generated["steps"],
                cross_tab_execution=request.cross_tab_execution,
            )
        session_store.record_usage(session_id, "plan_generation", usage.model_dump())
        return {**plan, "usage": usage.model_dump()}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话或计划不存在") from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"规划模型服务错误 ({exc.response.status_code}): {exc.response.text[:500]}",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"无法连接规划模型服务: {exc}") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/sessions/{session_id}/plans/{plan_id}", response_model=PlanState)
async def get_session_plan(session_id: str, plan_id: str) -> dict:
    try:
        return session_store.get_plan(session_id, plan_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="计划不存在") from exc


@app.patch("/api/sessions/{session_id}/plans/{plan_id}", response_model=PlanState)
async def update_session_plan(session_id: str, plan_id: str, payload: PlanProgressUpdate) -> dict:
    try:
        plan = session_store.update_plan_progress(
            session_id,
            plan_id,
            status=payload.status,
            current_step=payload.current_step,
            step_index=payload.step_index,
            step_status=payload.step_status,
            step_result=payload.step_result,
        )
        log_event(
            logger,
            logging.INFO,
            "plan_progress_updated",
            event="plan_progress_updated",
            session_id=session_id,
            plan_id=plan_id,
            plan_status=plan["status"],
            current_step=plan["current_step"],
            step_index=payload.step_index,
            step_status=payload.step_status,
        )
        return plan
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="计划不存在") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/sessions/{session_id}/context/status", response_model=SemanticContextState)
async def get_session_context_status(session_id: str, payload: ContextStatusRequest) -> dict:
    try:
        return get_context_status(session_store, session_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话不存在") from exc


@app.post("/api/sessions/{session_id}/context/compact", response_model=SemanticContextState)
async def compact_session_context(session_id: str, payload: ContextCompactRequest) -> dict:
    try:
        attach_backend_api_key(payload)
        return await compact_context(session_store, session_id, payload)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="会话不存在") from exc
    except httpx.HTTPStatusError as exc:
        detail = exc.response.text[:500]
        raise HTTPException(
            status_code=502,
            detail=f"上下文压缩模型服务错误 ({exc.response.status_code}): {detail}",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"无法连接上下文压缩模型服务: {exc}") from exc


@app.delete("/api/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_session(session_id: str) -> Response:
    if not session_store.delete_session(session_id):
        raise HTTPException(status_code=404, detail="会话不存在")
    log_event(
        logger,
        logging.INFO,
        "session_deleted",
        event="session_deleted",
        session_id=session_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/agent", response_model=AgentDecision)
async def run_agent(request: AgentRequest) -> AgentDecision:
    attach_backend_api_key(request)
    try:
        return await decide(request)
    except httpx.HTTPStatusError as exc:
        upstream_status = exc.response.status_code
        detail = safe_httpx_response_text(exc.response)
        log_event(
            logger,
            logging.ERROR,
            "agent_upstream_http_error",
            event="agent_upstream_http_error",
            session_id=request.session_id,
            run_id=request.run_id,
            model=request.llm.model,
            upstream_status=upstream_status,
            upstream_detail=detail,
        )
        raise HTTPException(status_code=502, detail=f"模型服务错误 ({upstream_status}): {detail}") from exc
    except httpx.RequestError as exc:
        log_event(
            logger,
            logging.ERROR,
            "agent_transport_error",
            event="agent_transport_error",
            session_id=request.session_id,
            run_id=request.run_id,
            model=request.llm.model,
            error_type=type(exc).__name__,
            error=str(exc)[:500],
        )
        raise HTTPException(
            status_code=502,
            detail=f"无法连接模型服务（已重试 {3} 次）: {exc}。请查看 backend/logs/superweb.log",
        ) from exc
    except ValueError as exc:
        log_event(
            logger,
            logging.ERROR,
            "agent_response_error",
            event="agent_response_error",
            session_id=request.session_id,
            run_id=request.run_id,
            model=request.llm.model,
            error=str(exc)[:500],
        )
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/agent/stream")
async def run_agent_stream(request: AgentRequest) -> StreamingResponse:
    attach_backend_api_key(request)
    async def generate_events():
        try:
            async for event in stream_decide(request):
                yield json.dumps(event, ensure_ascii=False, separators=(",", ":")) + "\n"
        except asyncio.CancelledError:
            log_event(
                logger,
                logging.WARNING,
                "agent_stream_cancelled",
                event="agent_stream_cancelled",
                session_id=request.session_id,
                run_id=request.run_id,
            )
            raise
        except httpx.HTTPStatusError as exc:
            upstream_status = exc.response.status_code
            upstream_detail = safe_httpx_response_text(exc.response)
            log_event(
                logger,
                logging.ERROR,
                "agent_stream_upstream_http_error",
                event="agent_stream_upstream_http_error",
                session_id=request.session_id,
                run_id=request.run_id,
                upstream_status=upstream_status,
                upstream_detail=upstream_detail,
            )
            yield json.dumps(
                {
                    "type": "error",
                    "message": f"模型服务错误 ({upstream_status}): {upstream_detail}",
                    "error_stage": "llm_stream",
                    "error_type": "upstream_http_error",
                    "upstream_status": upstream_status,
                },
                ensure_ascii=False,
            ) + "\n"
        except httpx.RequestError as exc:
            log_event(
                logger,
                logging.ERROR,
                "agent_stream_transport_error",
                event="agent_stream_transport_error",
                session_id=request.session_id,
                run_id=request.run_id,
                error_type=type(exc).__name__,
                error=str(exc)[:500],
            )
            yield json.dumps(
                {"type": "error", "message": f"无法连接模型服务: {exc}"},
                ensure_ascii=False,
            ) + "\n"
        except EmptyLLMStreamError as exc:
            log_event(
                logger,
                logging.ERROR,
                "agent_stream_response_error",
                event="agent_stream_response_error",
                session_id=request.session_id,
                run_id=request.run_id,
                error_stage="llm_stream",
                error_type="empty_content",
                error=str(exc)[:500],
            )
            yield json.dumps(
                {
                    "type": "error",
                    "message": str(exc),
                    "error_stage": "llm_stream",
                    "error_type": "empty_content",
                },
                ensure_ascii=False,
            ) + "\n"
        except ValueError as exc:
            log_event(
                logger,
                logging.ERROR,
                "agent_stream_response_error",
                event="agent_stream_response_error",
                session_id=request.session_id,
                run_id=request.run_id,
                error_stage="agent_response",
                error_type="invalid_response",
                error=str(exc)[:500],
            )
            yield json.dumps(
                {
                    "type": "error",
                    "message": str(exc),
                    "error_stage": "agent_response",
                    "error_type": "invalid_response",
                },
                ensure_ascii=False,
            ) + "\n"
        except Exception:
            logger.exception(
                "agent_stream_unhandled_error",
                extra={
                    "event_data": {
                        "event": "agent_stream_unhandled_error",
                        "session_id": request.session_id,
                        "run_id": request.run_id,
                    }
                },
            )
            yield json.dumps(
                {"type": "error", "message": "流式 Agent 发生未预期错误，请查看后端日志"},
                ensure_ascii=False,
            ) + "\n"

    return StreamingResponse(
        generate_events(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )
    PairingRequest,
    PairingResponse,
    SecurityStatus,
