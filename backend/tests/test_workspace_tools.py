from pathlib import Path

import pytest

from app.models import BrowserAction
from app.session_store import SessionStore
from app.workspace_tools import execute_workspace_action


def action(**values) -> BrowserAction:
    return BrowserAction.model_validate(values)


def test_file_tools_only_modify_registered_files(tmp_path) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    session = store.create_session("https://example.com", "文件任务")
    output = tmp_path / "output"

    created = execute_workspace_action(
        store,
        session["id"],
        action(name="file_create", path="reports/result.md", content="# 第一版"),
        str(output),
    )
    file_id = created["file"]["id"]
    target = output / "reports" / "result.md"
    assert target.read_text(encoding="utf-8") == "# 第一版"

    execute_workspace_action(
        store,
        session["id"],
        action(name="file_update", file_id=file_id, content="\n补充", file_mode="append"),
        str(output),
    )
    assert target.read_text(encoding="utf-8") == "# 第一版\n补充"

    with pytest.raises(KeyError):
        execute_workspace_action(
            store,
            session["id"],
            action(name="file_update", file_id="not-owned", content="越权"),
            str(output),
        )

    execute_workspace_action(
        store,
        session["id"],
        action(name="file_delete", file_id=file_id),
        str(output),
    )
    assert not target.exists()
    assert store.get_workspace(session["id"])["files"] == []


def test_file_create_never_overwrites_existing_file(tmp_path) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    session = store.create_session("https://example.com", "文件任务")
    output = tmp_path / "output"
    output.mkdir()
    existing = output / "existing.txt"
    existing.write_text("用户文件", encoding="utf-8")

    with pytest.raises(FileExistsError):
        execute_workspace_action(
            store,
            session["id"],
            action(name="file_create", path="existing.txt", content="不应覆盖"),
            str(output),
        )
    assert existing.read_text(encoding="utf-8") == "用户文件"


@pytest.mark.parametrize("unsafe", ["../escape.txt", "C:/escape.txt", "folder/../escape.txt", "CON.txt"])
def test_file_create_rejects_unsafe_relative_paths(tmp_path, unsafe: str) -> None:
    store = SessionStore(tmp_path / "sessions.db")
    store.initialize()
    session = store.create_session("https://example.com", "文件任务")

    with pytest.raises(ValueError):
        execute_workspace_action(
            store,
            session["id"],
            action(name="file_create", path=unsafe, content="x"),
            str(tmp_path / "output"),
        )
