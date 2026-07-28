import os
import re
from pathlib import Path
from typing import Any

from .models import BrowserAction
from .session_store import SessionStore


WORKSPACE_ACTIONS = {"note_write", "note_delete", "file_create", "file_update", "file_delete"}
WINDOWS_RESERVED_NAMES = {
    "CON", "PRN", "AUX", "NUL",
    *(f"COM{index}" for index in range(1, 10)),
    *(f"LPT{index}" for index in range(1, 10)),
}


def default_output_directory() -> Path:
    return Path.home() / "Downloads"


def _output_root(configured: str | None) -> Path:
    raw = (configured or "").strip()
    root = Path(os.path.expandvars(raw)).expanduser() if raw else default_output_directory()
    if not root.is_absolute():
        raise ValueError("文件存放目录必须是绝对路径")
    root.mkdir(parents=True, exist_ok=True)
    if not root.is_dir():
        raise ValueError("文件存放目录不是文件夹")
    return root.resolve()


def _relative_file_path(value: str) -> Path:
    normalized = value.strip().replace("\\", "/")
    candidate = Path(normalized)
    if not normalized or candidate.is_absolute() or candidate.drive:
        raise ValueError("文件名必须是存放目录下的相对路径")
    if any(part in {"", ".", ".."} for part in candidate.parts):
        raise ValueError("文件路径不能包含空目录、. 或 ..")
    for part in candidate.parts:
        if re.search(r'[<>:"|?*\x00-\x1f]', part):
            raise ValueError("文件路径包含 Windows 不允许的字符")
        stem = part.rstrip(" .").split(".", 1)[0].upper()
        if not part.rstrip(" .") or stem in WINDOWS_RESERVED_NAMES:
            raise ValueError("文件路径包含 Windows 保留名称")
    return candidate


def _verified_owned_path(record: dict[str, Any]) -> Path:
    path = Path(record["absolute_path"])
    root = Path(record["output_root"]).resolve()
    if path.is_symlink():
        raise ValueError("文件已被替换为符号链接，拒绝继续操作")
    resolved = path.resolve(strict=False)
    try:
        resolved.relative_to(root)
    except ValueError as exc:
        raise ValueError("文件已不在创建时登记的存放目录内") from exc
    return path


def execute_workspace_action(
    store: SessionStore,
    session_id: str,
    action: BrowserAction,
    output_directory: str | None,
) -> dict[str, Any]:
    if action.name not in WORKSPACE_ACTIONS:
        raise ValueError("该端点只允许执行笔记或文件工具")

    if action.name == "note_write":
        note = store.upsert_note(session_id, action.key.strip(), action.content or "")
        return {"ok": True, "message": f"已记录任务笔记：{note['key']}", "note": note}

    if action.name == "note_delete":
        deleted = store.delete_note(session_id, action.key.strip())
        return {
            "ok": deleted,
            "message": f"已删除任务笔记：{action.key}" if deleted else f"未找到任务笔记：{action.key}",
        }

    if action.name == "file_create":
        root = _output_root(output_directory)
        relative = _relative_file_path(action.path or "")
        target = root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        resolved_parent = target.parent.resolve()
        try:
            resolved_parent.relative_to(root)
        except ValueError as exc:
            raise ValueError("文件路径越过了配置的存放目录") from exc
        if target.exists() or target.is_symlink():
            raise FileExistsError("目标文件已存在；file_create 不会覆盖任何已有文件")
        encoded = (action.content or "").encode("utf-8")
        try:
            with target.open("xb") as handle:
                handle.write(encoded)
            file_record = store.register_file(
                session_id,
                absolute_path=str(target.resolve()),
                relative_path=relative.as_posix(),
                output_root=str(root),
                size_bytes=len(encoded),
            )
        except Exception:
            if target.exists():
                target.unlink(missing_ok=True)
            raise
        return {"ok": True, "message": f"已创建文件：{relative.as_posix()}", "file": file_record}

    record = store.get_owned_file(session_id, action.file_id or "")
    target = _verified_owned_path(record)
    if not target.exists() or not target.is_file():
        raise FileNotFoundError("登记的文件已不存在")

    if action.name == "file_update":
        encoded = (action.content or "").encode("utf-8")
        mode = action.file_mode or "overwrite"
        if mode == "append":
            with target.open("ab") as handle:
                handle.write(encoded)
        else:
            temporary = target.with_name(f".{target.name}.superweb.tmp")
            if temporary.exists() or temporary.is_symlink():
                raise FileExistsError("临时写入文件已存在，请先处理后重试")
            try:
                with temporary.open("xb") as handle:
                    handle.write(encoded)
                os.replace(temporary, target)
            finally:
                temporary.unlink(missing_ok=True)
        file_record = store.update_file_size(session_id, record["id"], target.stat().st_size)
        return {"ok": True, "message": f"已{('追加' if mode == 'append' else '更新')}文件：{record['relative_path']}", "file": file_record}

    target.unlink()
    store.remove_file_record(session_id, record["id"])
    return {"ok": True, "message": f"已删除文件：{record['relative_path']}", "file_id": record["id"]}
