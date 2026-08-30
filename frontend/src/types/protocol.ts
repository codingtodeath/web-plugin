export type TaskMode = "ask" | "action" | "plan";
export type RunStatus =
  | "idle"
  | "planning"
  | "running"
  | "paused"
  | "completed"
  | "cancelled"
  | "failed";

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  usage_estimated?: boolean;
}

export interface SessionSummary {
  id: string;
  title: string;
  start_url: string;
  updated_at: string;
  pinned?: boolean;
  usage?: TokenUsage;
}

export interface PanelGeometry {
  left: number;
  top: number;
  width: number;
  height: number;
  revision?: number;
}

export interface RunState {
  sessionId: string;
  tabId: number;
  status: RunStatus;
  activeActionName?: string | null;
  pauseReason?: string | null;
}

export type PetSemanticState =
  | "idle"
  | "thinking"
  | "planning"
  | "acting"
  | "compacting"
  | "waiting_user"
  | "paused"
  | "success"
  | "error"
  | "sleeping";

export type PetAction =
  | "click"
  | "type"
  | "scroll"
  | "navigate"
  | "switch_tab"
  | "note"
  | "file"
  | "expression"
  | "observe";

export type PetExpression =
  | "neutral"
  | "happy"
  | "shy"
  | "blink"
  | "wink"
  | "curious"
  | "excited"
  | "surprised"
  | "sad"
  | "sleepy"
  | "determined"
  | "love"
  | "cheer"
  | "wave"
  | "hug"
  | "pout"
  | "angry"
  | "cry"
  | "panic"
  | "smug"
  | "confused"
  | "proud"
  | "sparkly"
  | "laugh"
  | "nervous"
  | "celebrate"
  | "peek"
  | "dance"
  | "apologize"
  | "thinking"
  | "cat"
  | "kiss"
  | "relieved"
  | "startled"
  | "mischievous"
  | "drowsy"
  | "dizzy"
  | "grateful";

export interface PetCue {
  expression: PetExpression;
  duration_ms?: number;
  reason?: string | null;
  caption?: string | null;
}

export interface PetStateMessage {
  type: "PET_STATE_CHANGED";
  epoch: string;
  revision: number;
  state: PetSemanticState;
  action: PetAction | null;
  sessionId: string | null;
  tabId: number | null;
  message: string;
}

export interface PetPlacement {
  side: "left" | "right";
  yRatio: number;
}

export interface PlanStep {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "completed";
  result?: string | null;
}

export interface PlanState {
  id: string;
  status: "draft" | "accepted" | "running" | "paused" | "completed" | "rejected" | "cancelled";
  current_step: number;
  steps: PlanStep[];
}

export type AgentEvent =
  | { type: "status"; status: string; detail?: string }
  | { type: "answer_delta"; delta: string }
  | { type: "decision"; decision_type: "answer" | "action" }
  | { type: "action_started"; action: unknown; index: number }
  | { type: "action_completed"; action: unknown; result: unknown; index: number }
  | { type: "usage"; usage: TokenUsage }
  | { type: "error"; message: string }
  | { type: string; [key: string]: unknown };

export interface RuntimeMessage<TPayload = Record<string, unknown>> {
  type: string;
  tabId?: number | null;
  sessionId?: string | null;
  payload?: TPayload;
  [key: string]: unknown;
}
