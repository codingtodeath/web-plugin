export function AdvancedPopover() {
  return (
    <div className="advanced-control">
      <button
        id="advanced-toggle"
        className="advanced-toggle"
        type="button"
        aria-expanded="false"
        aria-controls="advanced-popover"
        title="高级设置"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 5h12M4 10h12M4 15h12" />
          <circle cx="8" cy="5" r="1.5" />
          <circle cx="13" cy="10" r="1.5" />
          <circle cx="7" cy="15" r="1.5" />
        </svg>
        <span className="visually-hidden">高级设置</span>
      </button>
      <section id="advanced-popover" className="advanced-popover" aria-label="任务高级设置" hidden>
        <div className="advanced-heading">
          <strong>任务设置</strong>
          <span>仅影响下一次发送</span>
        </div>
        <fieldset className="mode-options">
          <legend>行动模式</legend>
          <label className="mode-option">
            <input type="radio" name="action-mode" value="ask" />
            <span><strong>Ask</strong><small>只回答，不执行页面动作</small></span>
          </label>
          <label className="mode-option">
            <input type="radio" name="action-mode" value="action" defaultChecked />
            <span><strong>Action</strong><small>观察页面并执行任务</small></span>
          </label>
          <label className="mode-option">
            <input type="radio" name="action-mode" value="plan" />
            <span><strong>Plan</strong><small>先规划并确认，再逐步执行长程任务</small></span>
          </label>
        </fieldset>
        <label className="cross-tab-option" htmlFor="cross-tab-execution">
          <span>
            <strong>跨标签页</strong>
            <small>仅限当前浏览器窗口</small>
          </span>
          <input id="cross-tab-execution" type="checkbox" role="switch" defaultChecked />
        </label>
      </section>
    </div>
  );
}
