interface ConversationProps {
  loadError?: string;
  errorClassName?: string;
}

export function Conversation({ loadError = "", errorClassName = "" }: ConversationProps) {
  return (
    <>
      {loadError ? (
        <div className={errorClassName} role="alert">
          <strong>界面模块加载失败</strong>
          <span>{loadError}</span>
        </div>
      ) : null}
      <section id="messages" className="messages" aria-live="polite" />
    </>
  );
}
