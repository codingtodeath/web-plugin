import { useEffect, useState } from "react";
import { loadStableScripts } from "../shared/loadStableScripts";
import styles from "./SettingsApp.module.css";

function CredentialSection() {
  return (
    <section className="security-setting" aria-labelledby="security-title">
      <div className="security-heading">
        <div>
          <strong id="security-title">后端保险库</strong>
          <small>API Key 由 Windows Credential Manager 保管，扩展只保存本地配对凭证。</small>
        </div>
        <div id="credential-state" className="credential-state" data-state="loading" role="status">
          <span className="credential-dot" aria-hidden="true" />
          <span id="credential-state-text">正在检查安全状态</span>
        </div>
      </div>
      <label id="pairing-field">
        首次配对码
        <input
          id="pairingCode"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="输入后端启动窗口中显示的配对码"
        />
        <small>配对码使用一次后立即失效；需要重新配对时，重启后端可生成新码。</small>
      </label>
      <label>
        API Key
        <input
          id="apiKey"
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          placeholder="配对后输入密钥"
        />
        <small id="api-key-help">完成配对后，密钥只提交给本机后端并由 Windows Credential Manager 保存。</small>
      </label>
    </section>
  );
}

function ModelSection() {
  return (
    <div className="model-setting">
      <label htmlFor="model">模型</label>
      <div className="model-picker">
        <select id="model" required aria-describedby="model-status" />
        <button id="fetch-models" className="secondary-button" type="button">获取模型</button>
      </div>
      <small id="model-status" role="status">保存 API Key 后可获取模型列表。</small>
    </div>
  );
}

function RuntimeSection() {
  return (
    <section className="runtime-setting" aria-labelledby="background-execution-title">
      <label className="toggle-row" htmlFor="backgroundExecution">
        <span className="toggle-copy">
          <strong id="background-execution-title">后台运行</strong>
          <small>切换标签页或最小化浏览器后，允许当前任务继续执行。</small>
        </span>
        <span className="switch-control">
          <input
            id="backgroundExecution"
            type="checkbox"
            role="switch"
            aria-describedby="background-execution-warning"
          />
          <span className="switch-track" aria-hidden="true" />
        </span>
      </label>
      <p id="background-execution-warning" className="runtime-warning">
        后台运行会尽力保持任务执行，但仍有小概率因浏览器资源调度、页面冻结或标签页回收而停止。
      </p>
    </section>
  );
}

const petThemes = [
  {
    value: "cream",
    name: "奶油机器人",
    description: "奶油白主线、暖灰括号与极弱暖光",
    colors: ["#F7F2EA", "#D8D1C8", "#F59AB6", "#F6C96B"],
  },
  {
    value: "cotton",
    name: "棉花糖",
    description: "柔粉主体，搭配淡紫、薄荷与暖黄",
    colors: ["#FFF6FA", "#F2A3BE", "#C2B4DA", "#9ED6C3"],
  },
  {
    value: "warm-gray",
    name: "暖灰电子宠物",
    description: "低饱和暖灰，像耐看的日系消费电子",
    colors: ["#ECE7DF", "#625C58", "#9BBCC7", "#E99BA8"],
  },
];

function PetAppearanceSection() {
  return (
    <section className="pet-appearance-setting" aria-labelledby="pet-appearance-title">
      <div className="pet-appearance-heading">
        <strong id="pet-appearance-title">颜文字配色</strong>
        <small>脸部保持统一主色，情绪色只用于脸红、泪滴与闪光等局部。</small>
      </div>
      <div className="pet-theme-options">
        {petThemes.map((theme, index) => (
          <label className="pet-theme-option" key={theme.value}>
            <input
              type="radio"
              name="petTheme"
              value={theme.value}
              defaultChecked={index === 0}
            />
            <span className="pet-theme-card">
              <span className="pet-theme-copy">
                <strong>{theme.name}</strong>
                <small>{theme.description}</small>
              </span>
              <span className="pet-theme-swatches" aria-hidden="true">
                {theme.colors.map((color) => (
                  <i key={color} style={{ background: color }} />
                ))}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="pet-display-controls">
        <label className="pet-scale-control" htmlFor="petScale">
          <span>
            <strong>显示大小</strong>
            <small>也可以把鼠标移到颜文字上快速放大或缩小。</small>
          </span>
          <span className="pet-scale-input">
            <input id="petScale" type="range" min="0.75" max="1.75" step="0.05" />
            <output id="pet-scale-output" htmlFor="petScale">125%</output>
          </span>
        </label>
        <label className="toggle-row pet-visibility-control" htmlFor="petVisible">
          <span className="toggle-copy">
            <strong>显示颜文字</strong>
            <small>关闭后可随时回到这里重新显示。</small>
          </span>
          <span className="switch-control">
            <input id="petVisible" type="checkbox" role="switch" defaultChecked />
            <span className="switch-track" aria-hidden="true" />
          </span>
        </label>
      </div>
    </section>
  );
}

export function SettingsApp() {
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    loadStableScripts(["backend-config.js", "settings-controller.js"]).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : String(error));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className={styles.page}>
      <div className="eyebrow">SUPERWEB / LOCAL AGENT</div>
      <h1>连接与运行</h1>
      <p className="intro">连接本地 Agent，并选择兼容 OpenAI Chat Completions 的纯文本模型。</p>

      {loadError ? <p className={styles.bootstrapError} role="alert">{loadError}</p> : null}

      <form id="settings-form">
        <label>后端地址<input id="backendUrl" type="url" required /></label>
        <CredentialSection />
        <label>API Base URL<input id="baseUrl" type="url" required /></label>
        <ModelSection />
        <label>
          文件存放目录
          <input id="outputDirectory" type="text" placeholder="留空则使用当前 Windows 用户的 Downloads 目录" />
          <small>模型只能在此目录内创建相对路径文件；修改和删除仅限当前会话由 SuperWeb 创建的文件。</small>
        </label>
        <PetAppearanceSection />
        <RuntimeSection />
        <div className="actions">
          <button type="submit">保存设置</button>
          <span id="status" role="status" />
        </div>
      </form>
    </main>
  );
}
