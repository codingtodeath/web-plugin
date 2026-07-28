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
        <div id="quote-list" className="quote-list" hidden />
        <div className="composer-row">
          <textarea id="prompt" rows={2} placeholder="告诉我你想在当前页面做什么…" />
          <AdvancedPopover />
          <button id="send" type="submit">发送</button>
        </div>
      </form>
      <p className="hint">Enter 发送 · Shift+Enter 换行</p>
    </>
  );
}
