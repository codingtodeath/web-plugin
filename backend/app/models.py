from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, PrivateAttr, model_validator


class LLMConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    base_url: HttpUrl
    model: str = Field(min_length=1, max_length=200)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=1_000_000)


class PageContext(BaseModel):
    tab_id: int | None = Field(default=None, ge=0)
    url: str = Field(max_length=8_000)
    title: str = Field(default="", max_length=2_000)
    source: str = Field(default="chrome_accessibility_tree", max_length=100)
    viewport: dict[str, Any] = Field(default_factory=dict)
    # The frontend uses a soft semantic-node cap but must be allowed to send every
    # actionable ref even when a page contains more controls than that cap.
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    truncated: bool = False


class Observation(BaseModel):
    action: dict[str, Any]
    result: dict[str, Any]
    page_summary: str = Field(default="", max_length=20_000)
    highlight: list[dict[str, Any]] = Field(default_factory=list, max_length=120)
    highlight_refs: list[str] = Field(default_factory=list, max_length=100)
    highlight_omitted: bool = False
    page_url: str = Field(default="", max_length=8_000)
    page_title: str = Field(default="", max_length=2_000)
    page_tab_id: int | None = Field(default=None, ge=0)


class TaskNote(BaseModel):
    key: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=50_000)
    updated_at: datetime | None = None


class CreatedFile(BaseModel):
    id: str
    relative_path: str = Field(min_length=1, max_length=1_000)
    size_bytes: int = Field(default=0, ge=0)
    created_at: datetime
    updated_at: datetime


class BrowserTabMetadata(BaseModel):
    tab_id: int = Field(ge=0)
    title: str = Field(default="", max_length=2_000)
    url: str = Field(default="", max_length=8_000)
    index: int = Field(default=0, ge=0)
    active: bool = False
    current: bool = False
    pinned: bool = False
    available: bool = True


class AgentRequest(BaseModel):
    _api_key: str = PrivateAttr(default="")
    session_id: str | None = Field(default=None, max_length=100)
    run_id: str | None = Field(default=None, max_length=100)
    user_request: str = Field(min_length=1, max_length=250_000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=10_000)
    page: PageContext
    browser_tabs: list[BrowserTabMetadata] = Field(default_factory=list, max_length=500)
    cross_tab_execution: bool = True
    observations: list[Observation] = Field(default_factory=list, max_length=20)
    task_notes: list[TaskNote] = Field(default_factory=list, max_length=200)
    created_files: list[CreatedFile] = Field(default_factory=list, max_length=500)
    plan_context: dict[str, Any] | None = None
    response_mode: Literal["decision", "answer_only", "loop_review"] = "decision"
    llm: LLMConfig


class PetCue(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expression: Literal[
        "neutral", "happy", "shy", "blink", "wink", "curious",
        "excited", "surprised", "sad", "sleepy", "determined",
        "love", "cheer", "wave", "hug", "pout", "angry", "cry",
        "panic", "smug", "confused", "proud", "sparkly", "laugh",
        "nervous", "celebrate", "peek", "dance", "apologize",
        "thinking", "cat", "kiss", "relieved", "startled",
        "mischievous", "drowsy", "dizzy", "grateful",
    ]
    duration_ms: int = Field(default=1_200, ge=180, le=5_000)
    reason: str | None = Field(default=None, max_length=500)
    caption: str | None = Field(default=None, max_length=40)


class BrowserAction(BaseModel):
    name: Literal[
        "click", "type", "scroll", "go_back", "switch_tab",
        "pet_expression",
        "note_write", "note_delete",
        "file_create", "file_update", "file_delete",
    ]
    reason: str | None = Field(default=None, max_length=2_000)
    ref: str | None = None
    text: str | None = Field(default=None, max_length=100_000)
    press_enter: bool | None = None
    direction: Literal["up", "down"] | None = None
    tab_id: int | None = Field(default=None, ge=0)
    key: str | None = Field(default=None, max_length=200)
    content: str | None = Field(default=None, max_length=1_000_000)
    path: str | None = Field(default=None, max_length=1_000)
    file_id: str | None = Field(default=None, max_length=100)
    file_mode: Literal["overwrite", "append"] | None = None
    pet: PetCue | None = None
    expression: Literal[
        "neutral", "happy", "shy", "blink", "wink", "curious",
        "excited", "surprised", "sad", "sleepy", "determined",
        "love", "cheer", "wave", "hug", "pout", "angry", "cry",
        "panic", "smug", "confused", "proud", "sparkly", "laugh",
        "nervous", "celebrate", "peek", "dance", "apologize",
        "thinking", "cat", "kiss", "relieved", "startled",
        "mischievous", "drowsy", "dizzy", "grateful",
    ] | None = None
    duration_ms: int | None = Field(default=None, ge=180, le=5_000)
    caption: str | None = Field(default=None, max_length=40)

    @model_validator(mode="after")
    def validate_action_arguments(self) -> "BrowserAction":
        if self.name in {"click", "type"} and not self.ref:
            raise ValueError(f"{self.name} action requires ref")
        if self.name == "type" and self.text is None:
            raise ValueError("type action requires text")
        if self.name == "scroll" and self.direction is None:
            raise ValueError("scroll action requires direction")
        if self.name == "switch_tab" and self.tab_id is None:
            raise ValueError("switch_tab action requires tab_id")
        if self.name == "pet_expression" and self.expression is None:
            raise ValueError("pet_expression action requires expression")
        if self.name in {"note_write", "note_delete"} and not self.key:
            raise ValueError(f"{self.name} action requires key")
        if self.name == "note_write" and not self.content:
            raise ValueError("note_write action requires content")
        if self.name == "note_write" and self.content and len(self.content) > 50_000:
            raise ValueError("note_write content exceeds 50000 characters")
        if self.name == "file_create" and (not self.path or self.content is None):
            raise ValueError("file_create action requires path and content")
        if self.name == "file_update" and (not self.file_id or self.content is None):
            raise ValueError("file_update action requires file_id and content")
        if self.name == "file_delete" and not self.file_id:
            raise ValueError("file_delete action requires file_id")
        if self.name == "file_update" and self.file_mode is None:
            self.file_mode = "overwrite"
        return self


class WorkspaceState(BaseModel):
    notes: list[TaskNote] = Field(default_factory=list)
    files: list[CreatedFile] = Field(default_factory=list)


class ToolExecuteRequest(BaseModel):
    action: BrowserAction
    output_directory: str | None = Field(default=None, max_length=4_000)


class PlanStep(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=300)
    outcome: str = Field(min_length=1, max_length=2_000)
    status: Literal["pending", "in_progress", "completed"] = "pending"
    result: str = Field(default="", max_length=20_000)


class PlanState(BaseModel):
    id: str
    session_id: str
    original_request: str = Field(min_length=1, max_length=250_000)
    summary: str = Field(min_length=1, max_length=4_000)
    version: int = Field(default=1, ge=1)
    status: Literal["draft", "accepted", "running", "paused", "completed", "rejected", "cancelled"]
    current_step: int = Field(default=0, ge=0)
    cross_tab_execution: bool = True
    steps: list[PlanStep] = Field(min_length=2, max_length=20)
    created_at: datetime
    updated_at: datetime


class PlanGenerateRequest(BaseModel):
    _api_key: str = PrivateAttr(default="")
    session_id: str | None = Field(default=None, max_length=100)
    run_id: str | None = Field(default=None, max_length=100)
    plan_id: str | None = Field(default=None, max_length=100)
    user_request: str = Field(min_length=1, max_length=250_000)
    feedback: str | None = Field(default=None, max_length=250_000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=10_000)
    page: PageContext
    browser_tabs: list[BrowserTabMetadata] = Field(default_factory=list, max_length=500)
    cross_tab_execution: bool = True
    task_notes: list[TaskNote] = Field(default_factory=list, max_length=200)
    created_files: list[CreatedFile] = Field(default_factory=list, max_length=500)
    llm: LLMConfig


class PlanProgressUpdate(BaseModel):
    status: Literal["accepted", "running", "paused", "completed", "rejected", "cancelled"] | None = None
    current_step: int | None = Field(default=None, ge=0)
    step_index: int | None = Field(default=None, ge=0)
    step_status: Literal["pending", "in_progress", "completed"] | None = None
    step_result: str | None = Field(default=None, max_length=20_000)

    @model_validator(mode="after")
    def validate_progress_update(self) -> "PlanProgressUpdate":
        if self.status is None and self.step_index is None:
            raise ValueError("计划更新至少需要 status 或 step_index")
        if self.step_index is not None and self.step_status is None:
            raise ValueError("更新子任务时必须提供 step_status")
        return self


class TokenUsage(BaseModel):
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    total_tokens: int = Field(default=0, ge=0)
    estimated: bool = False


class PlanGenerateResponse(PlanState):
    usage: TokenUsage = Field(default_factory=TokenUsage)


class AgentDecision(BaseModel):
    type: Literal["answer", "action"]
    page_summary: str = Field(min_length=1, max_length=20_000)
    reason: str = Field(min_length=1, max_length=2_000)
    highlight: list[str] = Field(default_factory=list, max_length=100)
    answer: str | None = Field(default=None, max_length=250_000)
    action: BrowserAction | None = None
    actions: list[BrowserAction] = Field(default_factory=list, max_length=5)
    pet: list[PetCue] = Field(default_factory=list, max_length=32)
    usage: TokenUsage = Field(default_factory=TokenUsage)

    @model_validator(mode="before")
    @classmethod
    def migrate_legacy_pet_actions(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value
        migrated = dict(value)
        raw_actions = migrated.get("actions")
        if not isinstance(raw_actions, list) or not raw_actions:
            raw_action = migrated.get("action")
            raw_actions = [raw_action] if isinstance(raw_action, dict) else []
        browser_actions: list[Any] = []
        pet_cues = list(migrated.get("pet") or [])
        for raw_action in raw_actions:
            if isinstance(raw_action, dict) and raw_action.get("name") == "pet_expression":
                if raw_action.get("expression"):
                    pet_cues.append({
                        "expression": raw_action.get("expression"),
                        "duration_ms": raw_action.get("duration_ms", 1_200),
                        "reason": raw_action.get("reason"),
                        "caption": raw_action.get("caption"),
                    })
                continue
            browser_actions.append(raw_action)
        migrated["pet"] = pet_cues
        migrated["actions"] = browser_actions
        migrated["action"] = browser_actions[0] if browser_actions else None
        if migrated.get("type") == "action" and not browser_actions and pet_cues:
            migrated["type"] = "answer"
            migrated["answer"] = migrated.get("answer") or "已经按你的要求展示表情。"
        return migrated

    @model_validator(mode="after")
    def validate_decision(self) -> "AgentDecision":
        if self.type == "answer" and not self.answer:
            raise ValueError("answer decision requires answer")
        if self.type == "action":
            if not self.actions and self.action is not None:
                self.actions = [self.action]
            if not self.actions:
                raise ValueError("action decision requires actions")
            self.action = self.actions[0]
        self.highlight = list(dict.fromkeys(str(ref).strip() for ref in self.highlight if str(ref).strip()))
        for action in self.actions:
            if not action.reason:
                action.reason = self.reason
            if action.ref and action.ref not in self.highlight:
                self.highlight.append(action.ref)
        return self


class SessionCreate(BaseModel):
    start_url: str = Field(min_length=1, max_length=8_000)
    title: str | None = Field(default=None, max_length=200)


class SessionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    pinned: bool | None = None

    @model_validator(mode="after")
    def validate_changes(self) -> "SessionUpdate":
        if self.title is None and self.pinned is None:
            raise ValueError("至少需要提供一个会话修改字段")
        if self.title is not None:
            self.title = self.title.strip()
            if not self.title:
                raise ValueError("会话标题不能为空")
        return self


class StoredMessageCreate(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=1_000_000)
    metadata: dict[str, Any] = Field(default_factory=dict)


class ContextStatusRequest(BaseModel):
    context_window_tokens: int = Field(default=1_000_000, ge=16_000, le=10_000_000)
    reserved_tokens: int = Field(default=50_000, ge=0, le=2_000_000)


class ContextCompactRequest(ContextStatusRequest):
    _api_key: str = PrivateAttr(default="")
    llm: LLMConfig
    run_id: str | None = Field(default=None, max_length=100)


class SemanticContextState(BaseModel):
    messages: list[ChatMessage] = Field(default_factory=list)
    estimated_tokens: int = Field(default=0, ge=0)
    reserved_tokens: int = Field(default=0, ge=0)
    context_window_tokens: int = Field(default=1_000_000, ge=1)
    trigger_tokens: int = Field(default=800_000, ge=1)
    needs_compaction: bool = False
    compacted: bool = False
    generation: int = Field(default=0, ge=0)
    summarized_through_message_id: int = Field(default=0, ge=0)
    usage: TokenUsage = Field(default_factory=TokenUsage)


class StoredMessage(StoredMessageCreate):
    id: int
    session_id: str
    created_at: datetime


class SessionSummary(BaseModel):
    id: str
    title: str
    start_url: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    usage_estimated: bool = False
    pinned: bool = False


class SessionDetail(SessionSummary):
    messages: list[StoredMessage] = Field(default_factory=list)
    plan: PlanState | None = None


class UsageSummary(BaseModel):
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    total_tokens: int = Field(default=0, ge=0)
    usage_estimated: bool = False
    updated_at: datetime


class ClientLogCreate(BaseModel):
    level: Literal["info", "warning", "error"] = "error"
    event: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=2_000)
    session_id: str | None = Field(default=None, max_length=100)
    details: dict[str, Any] = Field(default_factory=dict)


class PairingRequest(BaseModel):
    code: str = Field(min_length=8, max_length=200)
    extension_origin: str = Field(min_length=1, max_length=200)


class SecurityStatus(BaseModel):
    api_key_configured: bool = False
    api_key_mask: str = ""


class PairingResponse(SecurityStatus):
    pairing_token: str = Field(min_length=32, max_length=500)


class ApiKeyUpdate(BaseModel):
    api_key: str = Field(min_length=1, max_length=500)


class ModelCatalogRequest(BaseModel):
    _api_key: str = PrivateAttr(default="")
    base_url: HttpUrl


class ModelCatalogResponse(BaseModel):
    models: list[str]
