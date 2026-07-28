import json
import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4


def _utc_now() -> str:
    return datetime.now(UTC).isoformat()


class SessionStore:
    def __init__(self, database_path: str | Path) -> None:
        self.database_path = Path(database_path)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.database_path, timeout=10)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    def initialize(self) -> None:
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    start_url TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    input_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    total_tokens INTEGER NOT NULL DEFAULT 0,
                    usage_estimated INTEGER NOT NULL DEFAULT 0,
                    pinned INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
                    content TEXT NOT NULL,
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS usage_totals (
                    id INTEGER PRIMARY KEY CHECK(id = 1),
                    input_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    total_tokens INTEGER NOT NULL DEFAULT 0,
                    usage_estimated INTEGER NOT NULL DEFAULT 0,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS semantic_contexts (
                    session_id TEXT PRIMARY KEY,
                    summary TEXT NOT NULL DEFAULT '',
                    summarized_through_message_id INTEGER NOT NULL DEFAULT 0,
                    generation INTEGER NOT NULL DEFAULT 0,
                    estimated_tokens INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS usage_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    category TEXT NOT NULL,
                    input_tokens INTEGER NOT NULL DEFAULT 0,
                    output_tokens INTEGER NOT NULL DEFAULT 0,
                    total_tokens INTEGER NOT NULL DEFAULT 0,
                    estimated INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS session_notes (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    note_key TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(session_id, note_key),
                    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS created_files (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    absolute_path TEXT NOT NULL,
                    relative_path TEXT NOT NULL,
                    output_root TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(session_id, absolute_path),
                    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS plans (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    original_request TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1,
                    status TEXT NOT NULL,
                    current_step INTEGER NOT NULL DEFAULT 0,
                    cross_tab_execution INTEGER NOT NULL DEFAULT 0,
                    steps_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_sessions_updated_at
                ON sessions(updated_at DESC);

                CREATE INDEX IF NOT EXISTS idx_messages_session_id
                ON messages(session_id, id);

                CREATE INDEX IF NOT EXISTS idx_usage_events_session_id
                ON usage_events(session_id, id);

                CREATE INDEX IF NOT EXISTS idx_session_notes_session_id
                ON session_notes(session_id, updated_at DESC);

                CREATE INDEX IF NOT EXISTS idx_created_files_session_id
                ON created_files(session_id, updated_at DESC);

                CREATE INDEX IF NOT EXISTS idx_plans_session_id
                ON plans(session_id, updated_at DESC);
                """
            )
            existing_columns = {
                row["name"] for row in connection.execute("PRAGMA table_info(sessions)").fetchall()
            }
            migrations = {
                "input_tokens": "INTEGER NOT NULL DEFAULT 0",
                "output_tokens": "INTEGER NOT NULL DEFAULT 0",
                "total_tokens": "INTEGER NOT NULL DEFAULT 0",
                "usage_estimated": "INTEGER NOT NULL DEFAULT 0",
                "pinned": "INTEGER NOT NULL DEFAULT 0",
            }
            for column, definition in migrations.items():
                if column not in existing_columns:
                    connection.execute(f"ALTER TABLE sessions ADD COLUMN {column} {definition}")
            plan_columns = {
                row["name"] for row in connection.execute("PRAGMA table_info(plans)").fetchall()
            }
            if "cross_tab_execution" not in plan_columns:
                connection.execute(
                    "ALTER TABLE plans ADD COLUMN cross_tab_execution INTEGER NOT NULL DEFAULT 0"
                )
            self._recalculate_session_usage(connection)
            self._initialize_usage_totals(connection)

    def create_session(self, start_url: str, title: str | None = None) -> dict[str, Any]:
        session_id = str(uuid4())
        now = _utc_now()
        cleaned_title = (title or "新会话").strip()[:200] or "新会话"
        with self._connect() as connection:
            connection.execute(
                "INSERT INTO sessions(id, title, start_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                (session_id, cleaned_title, start_url, now, now),
            )
        return self.get_session(session_id)

    def list_sessions(self) -> list[dict[str, Any]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT s.id, s.title, s.start_url, s.created_at, s.updated_at,
                       s.input_tokens, s.output_tokens, s.total_tokens, s.usage_estimated, s.pinned,
                       COUNT(m.id) AS message_count
                FROM sessions s
                LEFT JOIN messages m ON m.session_id = s.id
                GROUP BY s.id
                ORDER BY s.pinned DESC, s.updated_at DESC
                """
            ).fetchall()
        return [dict(row) for row in rows]

    def get_session(self, session_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            session = connection.execute(
                """
                SELECT s.id, s.title, s.start_url, s.created_at, s.updated_at,
                       s.input_tokens, s.output_tokens, s.total_tokens, s.usage_estimated, s.pinned,
                       COUNT(m.id) AS message_count
                FROM sessions s
                LEFT JOIN messages m ON m.session_id = s.id
                WHERE s.id = ?
                GROUP BY s.id
                """,
                (session_id,),
            ).fetchone()
            if session is None:
                raise KeyError(session_id)

            message_rows = connection.execute(
                """
                SELECT id, session_id, role, content, metadata_json, created_at
                FROM messages
                WHERE session_id = ?
                ORDER BY id ASC
                """,
                (session_id,),
            ).fetchall()

        result = dict(session)
        result["messages"] = [self._message_from_row(row) for row in message_rows]
        result["plan"] = self.get_latest_plan(session_id)
        return result

    def add_message(
        self,
        session_id: str,
        role: str,
        content: str,
        metadata: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        now = _utc_now()
        message_metadata = metadata or {}
        encoded_metadata = json.dumps(message_metadata, ensure_ascii=False, separators=(",", ":"))
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            cursor = connection.execute(
                """
                INSERT INTO messages(session_id, role, content, metadata_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (session_id, role, content, encoded_metadata, now),
            )
            usage = self._usage_from_metadata(message_metadata) if role == "assistant" else None
            if usage:
                connection.execute(
                    """
                    UPDATE sessions
                    SET updated_at = ?,
                        input_tokens = input_tokens + ?,
                        output_tokens = output_tokens + ?,
                        total_tokens = total_tokens + ?,
                        usage_estimated = CASE WHEN ? THEN 1 ELSE usage_estimated END
                    WHERE id = ?
                    """,
                    (
                        now,
                        usage["input_tokens"],
                        usage["output_tokens"],
                        usage["total_tokens"],
                        usage["estimated"],
                        session_id,
                    ),
                )
                connection.execute(
                    """
                    INSERT INTO usage_totals(
                        id, input_tokens, output_tokens, total_tokens, usage_estimated, updated_at
                    ) VALUES (1, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        input_tokens = usage_totals.input_tokens + excluded.input_tokens,
                        output_tokens = usage_totals.output_tokens + excluded.output_tokens,
                        total_tokens = usage_totals.total_tokens + excluded.total_tokens,
                        usage_estimated = MAX(usage_totals.usage_estimated, excluded.usage_estimated),
                        updated_at = excluded.updated_at
                    """,
                    (
                        usage["input_tokens"],
                        usage["output_tokens"],
                        usage["total_tokens"],
                        usage["estimated"],
                        now,
                    ),
                )
            else:
                connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
            message_id = int(cursor.lastrowid)
            row = connection.execute(
                """
                SELECT id, session_id, role, content, metadata_json, created_at
                FROM messages WHERE id = ?
                """,
                (message_id,),
            ).fetchone()
        if row is None:
            raise RuntimeError("消息写入后无法读取")
        return self._message_from_row(row)

    def get_semantic_context(self, session_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            state = connection.execute(
                """
                SELECT summary, summarized_through_message_id, generation,
                       estimated_tokens, created_at, updated_at
                FROM semantic_contexts WHERE session_id = ?
                """,
                (session_id,),
            ).fetchone()
            boundary = int(state["summarized_through_message_id"]) if state else 0
            rows = connection.execute(
                """
                SELECT id, session_id, role, content, metadata_json, created_at
                FROM messages
                WHERE session_id = ? AND id > ?
                ORDER BY id ASC
                """,
                (session_id, boundary),
            ).fetchall()

        return {
            "session_id": session_id,
            "summary": state["summary"] if state else "",
            "summarized_through_message_id": boundary,
            "generation": int(state["generation"]) if state else 0,
            "estimated_tokens": int(state["estimated_tokens"]) if state else 0,
            "created_at": state["created_at"] if state else None,
            "updated_at": state["updated_at"] if state else None,
            "messages": [self._message_from_row(row) for row in rows],
        }

    def save_semantic_context(
        self,
        session_id: str,
        *,
        summary: str,
        summarized_through_message_id: int,
        generation: int,
        estimated_tokens: int,
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            connection.execute(
                """
                INSERT INTO semantic_contexts(
                    session_id, summary, summarized_through_message_id, generation,
                    estimated_tokens, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(session_id) DO UPDATE SET
                    summary = excluded.summary,
                    summarized_through_message_id = excluded.summarized_through_message_id,
                    generation = excluded.generation,
                    estimated_tokens = excluded.estimated_tokens,
                    updated_at = excluded.updated_at
                """,
                (
                    session_id,
                    summary,
                    max(0, int(summarized_through_message_id)),
                    max(0, int(generation)),
                    max(0, int(estimated_tokens)),
                    now,
                    now,
                ),
            )
        return self.get_semantic_context(session_id)

    def record_usage(self, session_id: str, category: str, usage: dict[str, Any]) -> None:
        normalized = self._normalize_usage(usage)
        if normalized["total_tokens"] <= 0:
            return
        now = _utc_now()
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            connection.execute(
                """
                INSERT INTO usage_events(
                    session_id, category, input_tokens, output_tokens,
                    total_tokens, estimated, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    str(category)[:100],
                    normalized["input_tokens"],
                    normalized["output_tokens"],
                    normalized["total_tokens"],
                    normalized["estimated"],
                    now,
                ),
            )
            connection.execute(
                """
                UPDATE sessions
                SET input_tokens = input_tokens + ?,
                    output_tokens = output_tokens + ?,
                    total_tokens = total_tokens + ?,
                    usage_estimated = CASE WHEN ? THEN 1 ELSE usage_estimated END
                WHERE id = ?
                """,
                (
                    normalized["input_tokens"],
                    normalized["output_tokens"],
                    normalized["total_tokens"],
                    normalized["estimated"],
                    session_id,
                ),
            )
            connection.execute(
                """
                INSERT INTO usage_totals(
                    id, input_tokens, output_tokens, total_tokens, usage_estimated, updated_at
                ) VALUES (1, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    input_tokens = usage_totals.input_tokens + excluded.input_tokens,
                    output_tokens = usage_totals.output_tokens + excluded.output_tokens,
                    total_tokens = usage_totals.total_tokens + excluded.total_tokens,
                    usage_estimated = MAX(usage_totals.usage_estimated, excluded.usage_estimated),
                    updated_at = excluded.updated_at
                """,
                (
                    normalized["input_tokens"],
                    normalized["output_tokens"],
                    normalized["total_tokens"],
                    normalized["estimated"],
                    now,
                ),
            )

    def delete_session(self, session_id: str) -> bool:
        with self._connect() as connection:
            cursor = connection.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        return cursor.rowcount > 0

    def get_workspace(self, session_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            notes = connection.execute(
                """
                SELECT note_key AS key, content, updated_at
                FROM session_notes WHERE session_id = ?
                ORDER BY updated_at DESC
                """,
                (session_id,),
            ).fetchall()
            files = connection.execute(
                """
                SELECT id, relative_path, size_bytes, created_at, updated_at
                FROM created_files WHERE session_id = ?
                ORDER BY updated_at DESC
                """,
                (session_id,),
            ).fetchall()
        return {"notes": [dict(row) for row in notes], "files": [dict(row) for row in files]}

    def upsert_note(self, session_id: str, key: str, content: str) -> dict[str, Any]:
        now = _utc_now()
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            current = connection.execute(
                "SELECT 1 FROM session_notes WHERE session_id = ? AND note_key = ?",
                (session_id, key),
            ).fetchone()
            count = connection.execute(
                "SELECT COUNT(*) AS count FROM session_notes WHERE session_id = ?",
                (session_id,),
            ).fetchone()["count"]
            if current is None and int(count) >= 200:
                raise ValueError("当前会话的任务笔记已达到 200 条上限，请更新或删除已有笔记")
            other_chars = connection.execute(
                """
                SELECT COALESCE(SUM(LENGTH(content)), 0) AS chars
                FROM session_notes WHERE session_id = ? AND note_key <> ?
                """,
                (session_id, key),
            ).fetchone()["chars"]
            if int(other_chars) + len(content) > 250_000:
                raise ValueError("当前会话的任务笔记总长度不能超过 250000 字符")
            connection.execute(
                """
                INSERT INTO session_notes(id, session_id, note_key, content, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(session_id, note_key) DO UPDATE SET
                    content = excluded.content,
                    updated_at = excluded.updated_at
                """,
                (str(uuid4()), session_id, key, content, now, now),
            )
            connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
            row = connection.execute(
                "SELECT note_key AS key, content, updated_at FROM session_notes WHERE session_id = ? AND note_key = ?",
                (session_id, key),
            ).fetchone()
        if row is None:
            raise RuntimeError("任务笔记写入后无法读取")
        return dict(row)

    def delete_note(self, session_id: str, key: str) -> bool:
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            count = connection.execute(
                "SELECT COUNT(*) AS count FROM created_files WHERE session_id = ?",
                (session_id,),
            ).fetchone()["count"]
            if int(count) >= 500:
                raise ValueError("当前会话的受管文件已达到 500 个上限")
            cursor = connection.execute(
                "DELETE FROM session_notes WHERE session_id = ? AND note_key = ?",
                (session_id, key),
            )
            if cursor.rowcount:
                connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (_utc_now(), session_id))
        return cursor.rowcount > 0

    def register_file(
        self,
        session_id: str,
        *,
        absolute_path: str,
        relative_path: str,
        output_root: str,
        size_bytes: int,
    ) -> dict[str, Any]:
        file_id = str(uuid4())
        now = _utc_now()
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            connection.execute(
                """
                INSERT INTO created_files(
                    id, session_id, absolute_path, relative_path, output_root,
                    size_bytes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (file_id, session_id, absolute_path, relative_path, output_root, size_bytes, now, now),
            )
            connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
        return self.get_owned_file(session_id, file_id, public=True)

    def get_owned_file(self, session_id: str, file_id: str, *, public: bool = False) -> dict[str, Any]:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT id, session_id, absolute_path, relative_path, output_root,
                       size_bytes, created_at, updated_at
                FROM created_files WHERE session_id = ? AND id = ?
                """,
                (session_id, file_id),
            ).fetchone()
        if row is None:
            raise KeyError(file_id)
        value = dict(row)
        if public:
            value.pop("session_id", None)
            value.pop("absolute_path", None)
            value.pop("output_root", None)
        return value

    def update_file_size(self, session_id: str, file_id: str, size_bytes: int) -> dict[str, Any]:
        now = _utc_now()
        with self._connect() as connection:
            cursor = connection.execute(
                """
                UPDATE created_files SET size_bytes = ?, updated_at = ?
                WHERE session_id = ? AND id = ?
                """,
                (max(0, int(size_bytes)), now, session_id, file_id),
            )
            if cursor.rowcount == 0:
                raise KeyError(file_id)
            connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
        return self.get_owned_file(session_id, file_id, public=True)

    def remove_file_record(self, session_id: str, file_id: str) -> bool:
        with self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM created_files WHERE session_id = ? AND id = ?",
                (session_id, file_id),
            )
            if cursor.rowcount:
                connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (_utc_now(), session_id))
        return cursor.rowcount > 0

    def create_plan(
        self,
        session_id: str,
        *,
        original_request: str,
        summary: str,
        steps: list[dict[str, Any]],
        cross_tab_execution: bool = False,
    ) -> dict[str, Any]:
        plan_id = str(uuid4())
        now = _utc_now()
        normalized_steps = self._normalize_plan_steps(steps)
        with self._connect() as connection:
            exists = connection.execute("SELECT 1 FROM sessions WHERE id = ?", (session_id,)).fetchone()
            if exists is None:
                raise KeyError(session_id)
            connection.execute(
                """
                INSERT INTO plans(
                    id, session_id, original_request, summary, version, status,
                    current_step, cross_tab_execution, steps_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, 1, 'draft', 0, ?, ?, ?, ?)
                """,
                (
                    plan_id,
                    session_id,
                    original_request,
                    summary,
                    int(bool(cross_tab_execution)),
                    json.dumps(normalized_steps, ensure_ascii=False, separators=(",", ":")),
                    now,
                    now,
                ),
            )
            connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
        return self.get_plan(session_id, plan_id)

    def revise_plan(
        self,
        session_id: str,
        plan_id: str,
        *,
        summary: str,
        steps: list[dict[str, Any]],
        cross_tab_execution: bool | None = None,
    ) -> dict[str, Any]:
        now = _utc_now()
        normalized_steps = self._normalize_plan_steps(steps)
        with self._connect() as connection:
            cursor = connection.execute(
                """
                UPDATE plans SET summary = ?, version = version + 1, status = 'draft',
                    current_step = 0, cross_tab_execution = COALESCE(?, cross_tab_execution),
                    steps_json = ?, updated_at = ?
                WHERE session_id = ? AND id = ? AND status IN ('draft', 'accepted', 'paused')
                """,
                (
                    summary,
                    None if cross_tab_execution is None else int(bool(cross_tab_execution)),
                    json.dumps(normalized_steps, ensure_ascii=False, separators=(",", ":")),
                    now,
                    session_id,
                    plan_id,
                ),
            )
            if cursor.rowcount == 0:
                raise KeyError(plan_id)
            connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
        return self.get_plan(session_id, plan_id)

    def get_latest_plan(self, session_id: str) -> dict[str, Any] | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM plans WHERE session_id = ? ORDER BY updated_at DESC LIMIT 1",
                (session_id,),
            ).fetchone()
        return self._plan_from_row(row) if row is not None else None

    def get_plan(self, session_id: str, plan_id: str) -> dict[str, Any]:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM plans WHERE session_id = ? AND id = ?",
                (session_id, plan_id),
            ).fetchone()
        if row is None:
            raise KeyError(plan_id)
        return self._plan_from_row(row)

    def update_plan_progress(
        self,
        session_id: str,
        plan_id: str,
        *,
        status: str | None = None,
        current_step: int | None = None,
        step_index: int | None = None,
        step_status: str | None = None,
        step_result: str | None = None,
    ) -> dict[str, Any]:
        plan = self.get_plan(session_id, plan_id)
        steps = plan["steps"]
        if step_index is not None:
            if step_index >= len(steps):
                raise ValueError("子任务序号超出计划范围")
            steps[step_index]["status"] = step_status
            if step_result is not None:
                steps[step_index]["result"] = step_result
        next_status = status or plan["status"]
        next_step = plan["current_step"] if current_step is None else current_step
        if next_step > len(steps):
            raise ValueError("当前子任务序号超出计划范围")
        now = _utc_now()
        with self._connect() as connection:
            cursor = connection.execute(
                """
                UPDATE plans SET status = ?, current_step = ?, steps_json = ?, updated_at = ?
                WHERE session_id = ? AND id = ?
                """,
                (
                    next_status,
                    next_step,
                    json.dumps(steps, ensure_ascii=False, separators=(",", ":")),
                    now,
                    session_id,
                    plan_id,
                ),
            )
            if cursor.rowcount == 0:
                raise KeyError(plan_id)
            connection.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
        return self.get_plan(session_id, plan_id)

    @staticmethod
    def _normalize_plan_steps(steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return [
            {
                "id": str(step.get("id") or f"step-{index + 1}")[:100],
                "title": str(step.get("title") or "").strip()[:300],
                "outcome": str(step.get("outcome") or "").strip()[:2_000],
                "status": "pending",
                "result": "",
            }
            for index, step in enumerate(steps)
        ]

    @staticmethod
    def _plan_from_row(row: sqlite3.Row) -> dict[str, Any]:
        value = dict(row)
        value["cross_tab_execution"] = bool(value.get("cross_tab_execution", 0))
        try:
            value["steps"] = json.loads(value.pop("steps_json"))
        except (json.JSONDecodeError, TypeError):
            value["steps"] = []
            value.pop("steps_json", None)
        return value

    def get_usage_totals(self) -> dict[str, Any]:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT input_tokens, output_tokens, total_tokens, usage_estimated, updated_at
                FROM usage_totals WHERE id = 1
                """
            ).fetchone()
        if row is None:
            return {
                "input_tokens": 0,
                "output_tokens": 0,
                "total_tokens": 0,
                "usage_estimated": False,
                "updated_at": _utc_now(),
            }
        return dict(row)

    def update_session(
        self,
        session_id: str,
        *,
        title: str | None = None,
        pinned: bool | None = None,
    ) -> dict[str, Any]:
        assignments: list[str] = []
        values: list[Any] = []
        if title is not None:
            cleaned_title = title.strip()[:200]
            if not cleaned_title:
                raise ValueError("会话标题不能为空")
            assignments.append("title = ?")
            values.append(cleaned_title)
        if pinned is not None:
            assignments.append("pinned = ?")
            values.append(int(pinned))
        if not assignments:
            return self.get_session(session_id)
        values.append(session_id)
        with self._connect() as connection:
            cursor = connection.execute(
                f"UPDATE sessions SET {', '.join(assignments)} WHERE id = ?",
                values,
            )
            if cursor.rowcount == 0:
                raise KeyError(session_id)
        return self.get_session(session_id)

    @staticmethod
    def _usage_from_metadata(metadata: dict[str, Any]) -> dict[str, Any] | None:
        usage = metadata.get("usage")
        if not isinstance(usage, dict):
            return None

        def token_value(key: str) -> int:
            value = usage.get(key, 0)
            return max(0, value) if isinstance(value, int) and not isinstance(value, bool) else 0

        input_tokens = token_value("input_tokens")
        output_tokens = token_value("output_tokens")
        total_tokens = token_value("total_tokens") or input_tokens + output_tokens
        return {
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "total_tokens": total_tokens,
            "estimated": bool(usage.get("estimated", False)),
        }

    @staticmethod
    def _normalize_usage(usage: dict[str, Any]) -> dict[str, Any]:
        def token_value(key: str) -> int:
            value = usage.get(key, 0)
            return max(0, value) if isinstance(value, int) and not isinstance(value, bool) else 0

        input_tokens = token_value("input_tokens")
        output_tokens = token_value("output_tokens")
        total_tokens = token_value("total_tokens") or input_tokens + output_tokens
        return {
            "input_tokens": input_tokens,
            "output_tokens": output_tokens,
            "total_tokens": total_tokens,
            "estimated": bool(usage.get("estimated", False)),
        }

    def _recalculate_session_usage(self, connection: sqlite3.Connection) -> None:
        session_ids = [row["id"] for row in connection.execute("SELECT id FROM sessions").fetchall()]
        totals = {
            session_id: {"input": 0, "output": 0, "total": 0, "estimated": False}
            for session_id in session_ids
        }
        rows = connection.execute(
            "SELECT session_id, metadata_json FROM messages WHERE role = 'assistant'"
        ).fetchall()
        for row in rows:
            try:
                metadata = json.loads(row["metadata_json"])
            except (json.JSONDecodeError, TypeError):
                continue
            usage = self._usage_from_metadata(metadata)
            if not usage or row["session_id"] not in totals:
                continue
            target = totals[row["session_id"]]
            target["input"] += usage["input_tokens"]
            target["output"] += usage["output_tokens"]
            target["total"] += usage["total_tokens"]
            target["estimated"] = target["estimated"] or usage["estimated"]

        event_rows = connection.execute(
            """
            SELECT session_id, input_tokens, output_tokens, total_tokens, estimated
            FROM usage_events
            """
        ).fetchall()
        for row in event_rows:
            if row["session_id"] not in totals:
                continue
            target = totals[row["session_id"]]
            target["input"] += max(0, int(row["input_tokens"]))
            target["output"] += max(0, int(row["output_tokens"]))
            target["total"] += max(0, int(row["total_tokens"]))
            target["estimated"] = target["estimated"] or bool(row["estimated"])

        for session_id, usage in totals.items():
            connection.execute(
                """
                UPDATE sessions
                SET input_tokens = ?, output_tokens = ?, total_tokens = ?, usage_estimated = ?
                WHERE id = ?
                """,
                (usage["input"], usage["output"], usage["total"], usage["estimated"], session_id),
            )

    def _initialize_usage_totals(self, connection: sqlite3.Connection) -> None:
        connection.execute(
            """
            INSERT OR IGNORE INTO usage_totals(
                id, input_tokens, output_tokens, total_tokens, usage_estimated, updated_at
            )
            SELECT 1,
                   COALESCE(SUM(input_tokens), 0),
                   COALESCE(SUM(output_tokens), 0),
                   COALESCE(SUM(total_tokens), 0),
                   COALESCE(MAX(usage_estimated), 0),
                   ?
            FROM sessions
            """,
            (_utc_now(),),
        )

    @staticmethod
    def _message_from_row(row: sqlite3.Row) -> dict[str, Any]:
        value = dict(row)
        raw_metadata = value.pop("metadata_json", "{}")
        try:
            value["metadata"] = json.loads(raw_metadata)
        except json.JSONDecodeError:
            value["metadata"] = {}
        return value


DEFAULT_DATABASE_PATH = Path(
    os.environ.get(
        "SUPERWEB_DB_PATH",
        Path(__file__).resolve().parent.parent / "data" / "superweb.db",
    )
)
session_store = SessionStore(DEFAULT_DATABASE_PATH)
