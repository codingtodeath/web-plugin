import { AdvancedPopover } from "./AdvancedPopover";

interface ComposerProps {
  className?: string;
}

function PlanProgress() {
  return <div id="plan-progress-host" className="plan-progress-host" hidden />;
}

export function Composer({ className = "" }: ComposerProps) {
  return (
    <>
      <form id="chat-form" className={className}>
        <PlanProgress />
        <div className="composer-surface">
          <div id="quote-list" className="quote-list" hidden />
          <textarea id="prompt" rows={1} placeholder="告诉我你想在当前页面做什么…" />
          <div className="composer-toolbar">
            <span className="hint">Enter 发送 · Shift+Enter 换行</span>
            <div className="composer-actions">
              <AdvancedPopover />
              <button id="send" type="submit">
                <span id="send-icon" className="send-icon" aria-hidden="true">↑</span>
                <span id="send-label" className="visually-hidden">发送</span>
              </button>
            </div>
          </div>
        </div>
      </form>
    </>
  );
}
