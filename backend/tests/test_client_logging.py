import asyncio

from app import main
from app.models import ClientLogCreate


def test_client_log_promotes_correlation_fields(monkeypatch):
    captured = {}

    def capture_log(_logger, _level, _message, **fields):
        captured.update(fields)

    monkeypatch.setattr(main, "log_event", capture_log)
    response = asyncio.run(
        main.receive_client_log(
            ClientLogCreate(
                level="info",
                event="agent_action_completed",
                message="done",
                session_id="session-1",
                details={
                    "runId": "run-1",
                    "requestId": "request-1",
                    "tabId": 12,
                    "scopeWindowId": 3,
                    "actionName": "click",
                    "actionStep": 4,
                    "decisionRound": 2,
                    "clientLogId": "log-1",
                    "clientTimestamp": "2026-07-26T00:00:00Z",
                },
            )
        )
    )

    assert response.status_code == 204
    assert captured["session_id"] == "session-1"
    assert captured["run_id"] == "run-1"
    assert captured["client_request_id"] == "request-1"
    assert captured["tab_id"] == 12
    assert captured["scope_window_id"] == 3
    assert captured["action_name"] == "click"
    assert captured["action_step"] == 4
    assert captured["decision_round"] == 2
    assert captured["client_log_id"] == "log-1"
