import json
import sqlite3

import pytest

from app.session_store import SessionStore


def test_session_lifecycle(tmp_path) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()

    session = store.create_session("https://example.com/start", "示例页面")
    assert session["start_url"] == "https://example.com/start"
    assert session["message_count"] == 0

    stored = store.add_message(session["id"], "user", "总结这个页面")
    store.add_message(
        session["id"],
        "assistant",
        "这是一个示例页面。",
        {
            "steps": [{"action": {"name": "scroll"}}],
            "usage": {"input_tokens": 120, "output_tokens": 30, "total_tokens": 150, "estimated": False},
        },
    )
    assert stored["role"] == "user"

    detail = store.get_session(session["id"])
    assert detail["message_count"] == 2
    assert [item["role"] for item in detail["messages"]] == ["user", "assistant"]
    assert detail["messages"][1]["metadata"]["steps"]
    assert detail["input_tokens"] == 120
    assert detail["output_tokens"] == 30
    assert detail["total_tokens"] == 150
    assert detail["usage_estimated"] == 0
    assert detail["pinned"] == 0
    assert store.get_usage_totals()["total_tokens"] == 150

    updated = store.update_session(session["id"], title="重命名会话", pinned=True)
    assert updated["title"] == "重命名会话"
    assert updated["pinned"] == 1

    assert store.delete_session(session["id"]) is True
    lifetime_usage = store.get_usage_totals()
    assert lifetime_usage["input_tokens"] == 120
    assert lifetime_usage["output_tokens"] == 30
    assert lifetime_usage["total_tokens"] == 150
    with pytest.raises(KeyError):
        store.get_session(session["id"])

    next_session = store.create_session("https://example.com/next", "后续会话")
    store.add_message(
        next_session["id"],
        "assistant",
        "继续累计。",
        {
            "usage": {"input_tokens": 16, "output_tokens": 4, "total_tokens": 20, "estimated": True},
        },
    )
    lifetime_usage = store.get_usage_totals()
    assert lifetime_usage["input_tokens"] == 136
    assert lifetime_usage["output_tokens"] == 34
    assert lifetime_usage["total_tokens"] == 170
    assert lifetime_usage["usage_estimated"] == 1


def test_existing_database_is_migrated_and_usage_is_backfilled(tmp_path) -> None:
    database_path = tmp_path / "legacy.db"
    metadata = json.dumps(
        {"usage": {"input_tokens": 40, "output_tokens": 10, "total_tokens": 50, "estimated": True}}
    )
    with sqlite3.connect(database_path) as connection:
        connection.executescript(
            """
            CREATE TABLE sessions (
                id TEXT PRIMARY KEY, title TEXT NOT NULL, start_url TEXT NOT NULL,
                created_at TEXT NOT NULL, updated_at TEXT NOT NULL
            );
            CREATE TABLE messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL,
                role TEXT NOT NULL, content TEXT NOT NULL,
                metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
            );
            """
        )
        connection.execute(
            "INSERT INTO sessions VALUES ('legacy', '旧会话', 'https://example.com', '2026-01-01', '2026-01-01')"
        )
        connection.execute(
            "INSERT INTO messages(session_id, role, content, metadata_json, created_at) VALUES (?, ?, ?, ?, ?)",
            ("legacy", "assistant", "answer", metadata, "2026-01-01"),
        )

    store = SessionStore(database_path)
    store.initialize()
    detail = store.get_session("legacy")
    assert detail["total_tokens"] == 50
    assert detail["usage_estimated"] == 1
    assert detail["pinned"] == 0
    assert store.get_usage_totals()["total_tokens"] == 50

    assert store.delete_session("legacy") is True
    store.initialize()
    lifetime_usage = store.get_usage_totals()
    assert lifetime_usage["input_tokens"] == 40
    assert lifetime_usage["output_tokens"] == 10
    assert lifetime_usage["total_tokens"] == 50
    assert lifetime_usage["usage_estimated"] == 1


def test_pinned_sessions_are_listed_before_recent_sessions(tmp_path) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    pinned = store.create_session("https://example.com/pinned", "置顶")
    recent = store.create_session("https://example.com/recent", "最近")
    store.add_message(recent["id"], "user", "更新最近会话")
    store.update_session(pinned["id"], pinned=True)

    sessions = store.list_sessions()
    assert [item["id"] for item in sessions] == [pinned["id"], recent["id"]]


def test_session_workspace_notes_are_persistent(tmp_path) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    session = store.create_session("https://example.com", "长程任务")

    first = store.upsert_note(session["id"], "结论", "第一版")
    second = store.upsert_note(session["id"], "结论", "更新版")
    assert first["key"] == "结论"
    assert second["content"] == "更新版"
    assert store.get_workspace(session["id"])["notes"][0]["content"] == "更新版"

    assert store.delete_note(session["id"], "结论") is True
    assert store.get_workspace(session["id"])["notes"] == []


def test_plan_lifecycle_and_stage_results_are_persistent(tmp_path) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    session = store.create_session("https://example.com", "计划任务")
    plan = store.create_plan(
        session["id"],
        original_request="完成长程调研",
        summary="先收集，再整理",
        steps=[
            {"id": "collect", "title": "收集资料", "outcome": "得到候选资料列表"},
            {"id": "write", "title": "整理结论", "outcome": "得到结构化总结"},
        ],
        cross_tab_execution=True,
    )
    assert plan["status"] == "draft"
    assert plan["cross_tab_execution"] is True
    assert store.get_session(session["id"])["plan"]["id"] == plan["id"]

    revised = store.revise_plan(
        session["id"], plan["id"], summary="按反馈重新规划",
        steps=[
            {"id": "verify", "title": "核验资料", "outcome": "得到可靠来源"},
            {"id": "deliver", "title": "输出结果", "outcome": "得到最终报告"},
        ],
    )
    assert revised["version"] == 2
    assert revised["status"] == "draft"
    assert revised["cross_tab_execution"] is True
    assert all(step["status"] == "pending" for step in revised["steps"])

    running = store.update_plan_progress(
        session["id"], revised["id"], status="running", current_step=0,
        step_index=0, step_status="in_progress",
    )
    assert running["steps"][0]["status"] == "in_progress"
    progressed = store.update_plan_progress(
        session["id"], revised["id"], current_step=1,
        step_index=0, step_status="completed", step_result="得到三个候选项",
    )
    assert progressed["current_step"] == 1
    assert progressed["steps"][0]["result"] == "得到三个候选项"

    paused = store.update_plan_progress(
        session["id"], revised["id"], status="paused", current_step=1,
    )
    replanned = store.revise_plan(
        session["id"], paused["id"], summary="暂停后按用户修正重新规划",
        steps=[
            {"id": "adjust", "title": "应用修正", "outcome": "得到修订后的阶段成果"},
        ],
    )
    assert replanned["version"] == 3
    assert replanned["status"] == "draft"
    assert replanned["current_step"] == 0
