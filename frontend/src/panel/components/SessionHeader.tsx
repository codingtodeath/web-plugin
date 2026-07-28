interface SessionHeaderProps {
  className?: string;
}

export function SessionHeader({ className = "" }: SessionHeaderProps) {
  return (
    <header className={className}>
      <div className="session-heading">
        <div className="session-title-line">
          <strong id="current-session-title">首页</strong>
          <span id="token-usage" className="token-usage" />
        </div>
        <span id="current-session-url" />
      </div>
      <div className="header-actions">
        <button
          id="independent-position"
          title="使用独立位置"
          aria-label="使用独立位置"
          aria-pressed="false"
        >
          <span className="independent-position-icon" aria-hidden="true" />
        </button>
        <button id="settings" title="设置" aria-label="打开设置">
          <span aria-hidden="true">⚙</span>
        </button>
        <button id="close" title="关闭" aria-label="关闭面板">
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </header>
  );
}
