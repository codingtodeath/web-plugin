import { useEffect, useState } from "react";
import { loadStableScripts } from "../shared/loadStableScripts";
import { Composer } from "./components/Composer";
import { Conversation } from "./components/Conversation";
import { Dialogs } from "./components/Dialogs";
import { SessionHeader } from "./components/SessionHeader";
import { SessionRail } from "./components/SessionRail";
import styles from "./PanelApp.module.css";

const PANEL_SCRIPTS = [
  "ui-state.js",
  "markdown-table.js",
  "markdown-list.js",
  "conversation-scroll.js",
  "panel-controller.js",
];

export function PanelApp() {
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    loadStableScripts(PANEL_SCRIPTS).catch((error: unknown) => {
      if (!active) return;
      setLoadError(error instanceof Error ? error.message : String(error));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <main className={`shell ${styles.shell}`}>
        <SessionRail className={styles.sidebar} />
        <div
          id="sidebar-resizer"
          className="sidebar-resizer"
          role="separator"
          aria-label="调整会话目录宽度"
          aria-orientation="vertical"
          tabIndex={0}
        />
        <section className={`chat-pane ${styles.chatPane}`}>
          <SessionHeader className={styles.header} />
          <Conversation loadError={loadError} errorClassName={styles.bootstrapError} />
          <Composer className={styles.composer} />
        </section>
      </main>
      <Dialogs />
    </>
  );
}
