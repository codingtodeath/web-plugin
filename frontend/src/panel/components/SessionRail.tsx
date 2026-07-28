interface SessionRailProps {
  className?: string;
}

export function SessionRail({ className = "" }: SessionRailProps) {
  return (
    <aside className={`sidebar ${className}`} aria-label="会话目录">
      <div className="brand">
        <strong>
          <span className="brand-product">SuperWeb</span>
          <span className="brand-role">网页助手</span>
        </strong>
        <div
          id="global-token-usage"
          className="global-token-usage"
          title="历史累计 Token，删除会话不会清零"
        >
          token消耗 0M
        </div>
      </div>

      <button id="new-session" className="new-session" type="button">
        <span aria-hidden="true">＋</span>
        新建会话
      </button>

      <div className="session-toolbar" aria-label="会话目录操作">
        <span id="session-count" className="session-toolbar-label">会话 0</span>
        <button id="session-select-toggle" className="session-toolbar-button" type="button">多选</button>
        <div id="session-batch-actions" className="session-batch-actions" hidden>
          <button id="session-select-all" className="session-toolbar-button" type="button">全选</button>
          <button id="session-batch-delete" className="session-toolbar-button danger" type="button" disabled>删除</button>
          <button
            id="session-select-cancel"
            className="session-toolbar-button compact"
            type="button"
            aria-label="退出多选"
            title="退出多选"
          >
            ×
          </button>
        </div>
      </div>
      <nav id="session-list" className="session-list" aria-label="会话列表" />
    </aside>
  );
}
