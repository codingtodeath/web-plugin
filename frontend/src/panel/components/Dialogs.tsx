export function Dialogs() {
  return (
    <>
      <div id="confirm-overlay" className="confirm-overlay" hidden>
        <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="confirm-icon" aria-hidden="true">!</div>
          <h2 id="confirm-title">删除会话？</h2>
          <p id="confirm-message">该会话及其全部对话记录将被永久删除。</p>
          <div className="confirm-actions">
            <button id="confirm-cancel" type="button">取消</button>
            <button id="confirm-delete" type="button">删除</button>
          </div>
        </section>
      </div>

      <div id="rename-overlay" className="confirm-overlay" hidden>
        <form
          id="rename-form"
          className="confirm-dialog rename-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rename-title"
        >
          <h2 id="rename-title">重命名会话</h2>
          <label htmlFor="rename-input">会话名称</label>
          <input id="rename-input" type="text" maxLength={200} autoComplete="off" />
          <div className="confirm-actions">
            <button id="rename-cancel" type="button">取消</button>
            <button id="rename-save" type="submit">保存</button>
          </div>
        </form>
      </div>
    </>
  );
}
