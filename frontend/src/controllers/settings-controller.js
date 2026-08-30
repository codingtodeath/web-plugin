const defaults = {
  backendUrl: SuperWebBackendConfig.DEFAULT_BACKEND_URL,
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
  outputDirectory: "",
  backgroundExecution: false,
  petTheme: "cream",
  petScale: 1.25,
  petVisible: true,
  pairingToken: "",
  apiKeyConfigured: false,
  apiKeyMask: "",
  availableModels: [],
  modelsBaseUrl: "",
};

const formKeys = [
  "backendUrl",
  "baseUrl",
  "model",
  "outputDirectory",
  "backgroundExecution",
  "petTheme",
  "petScale",
  "petVisible",
];
const form = document.getElementById("settings-form");
const pairingField = document.getElementById("pairing-field");
const pairingCodeInput = document.getElementById("pairingCode");
const apiKeyInput = document.getElementById("apiKey");
const apiKeyHelp = document.getElementById("api-key-help");
const baseUrlInput = document.getElementById("baseUrl");
const modelSelect = document.getElementById("model");
const fetchModelsButton = document.getElementById("fetch-models");
const modelStatus = document.getElementById("model-status");
const credentialState = document.getElementById("credential-state");
const credentialStateText = document.getElementById("credential-state-text");
const statusNode = document.getElementById("status");
const petScaleInput = document.getElementById("petScale");
const petScaleOutput = document.getElementById("pet-scale-output");
let savedFormSnapshot = null;

function backendEndpoint(backendUrl, path) {
  return `${String(backendUrl || "").replace(/\/$/, "")}${path}`;
}

function writeFormValue(key, value) {
  if (key === "petTheme") {
    const option = form.querySelector(`input[name="petTheme"][value="${CSS.escape(String(value))}"]`)
      || form.querySelector('input[name="petTheme"][value="cream"]');
    if (option) option.checked = true;
    return;
  }
  const input = document.getElementById(key);
  if (input.type === "checkbox") input.checked = Boolean(value);
  else input.value = value;
}

function readFormValue(key) {
  if (key === "petTheme") {
    return form.querySelector('input[name="petTheme"]:checked')?.value || "cream";
  }
  const input = document.getElementById(key);
  return input.type === "checkbox" ? input.checked : input.value.trim();
}

function setModelStatus(message, state = "") {
  modelStatus.textContent = message;
  modelStatus.dataset.state = state;
}

function renderPetScale(value = petScaleInput.value) {
  const scale = Math.min(1.75, Math.max(0.75, Number(value) || 1.25));
  petScaleOutput.value = `${Math.round(scale * 100)}%`;
}

function serializeFormSnapshot(settings, pairingCode, apiKey) {
  return JSON.stringify({
    settings,
    pairingCode,
    apiKey,
  });
}

function currentFormSnapshot() {
  return serializeFormSnapshot(
    Object.fromEntries(formKeys.map((key) => [key, readFormValue(key)])),
    pairingCodeInput.value.trim(),
    apiKeyInput.value.trim(),
  );
}

function hasUnsavedChanges() {
  return savedFormSnapshot !== null && currentFormSnapshot() !== savedFormSnapshot;
}

function updateUnsavedState() {
  form.dataset.unsaved = String(hasUnsavedChanges());
}

function markSettingsSaved(snapshot = currentFormSnapshot()) {
  savedFormSnapshot = snapshot;
  updateUnsavedState();
}

function renderModelOptions(models, selectedModel) {
  const selected = String(selectedModel || "").trim();
  const uniqueModels = [...new Set(
    (Array.isArray(models) ? models : [])
      .filter((model) => typeof model === "string" && model.trim())
      .map((model) => model.trim()),
  )].sort((left, right) => left.localeCompare(right));
  if (selected && !uniqueModels.includes(selected)) uniqueModels.unshift(selected);

  const options = uniqueModels.map((model) => {
    const option = document.createElement("option");
    option.value = model;
    option.textContent = model;
    return option;
  });
  modelSelect.replaceChildren(...options);
  if (selected) modelSelect.value = selected;
}

async function securityRequest(backendUrl, path, options = {}, pairingToken = "") {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (pairingToken) headers["X-SuperWeb-Pairing-Token"] = pairingToken;
  const response = await fetch(backendEndpoint(backendUrl, path), { ...options, headers });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.detail || `后端请求失败 (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return body;
}

function renderSecurityState(values, state = "") {
  const paired = Boolean(values.pairingToken);
  const configured = Boolean(values.apiKeyConfigured);
  pairingField.hidden = paired;
  credentialState.dataset.state = state || (configured ? "ready" : paired ? "pending" : "error");
  credentialStateText.textContent = configured
    ? `已安全保存 ${values.apiKeyMask || ""}`.trim()
    : paired
      ? "已配对，尚未保存模型密钥"
      : "尚未与本地后端配对";
  apiKeyInput.disabled = !paired;
  fetchModelsButton.disabled = !(paired && configured);
  apiKeyInput.placeholder = paired
    ? (configured ? "输入新密钥以替换当前密钥" : "输入需要保存的 API Key")
    : "完成配对后可设置 API Key";
  apiKeyHelp.textContent = configured
    ? `当前凭据：${values.apiKeyMask || "已配置"}。输入新值可替换后端凭据。`
    : paired
      ? "密钥只提交给本机后端一次，并由 Windows Credential Manager 保存。"
      : "请先使用后端启动窗口中显示的一次性配对码完成配对。";
}

async function persistSecurityStatus(values, securityStatus) {
  const updated = {
    ...values,
    apiKeyConfigured: Boolean(securityStatus.api_key_configured),
    apiKeyMask: String(securityStatus.api_key_mask || ""),
  };
  await chrome.storage.local.set({
    apiKeyConfigured: updated.apiKeyConfigured,
    apiKeyMask: updated.apiKeyMask,
  });
  return updated;
}

async function refreshSecurityStatus(values) {
  if (!values.pairingToken) return values;
  try {
    const result = await securityRequest(
      values.backendUrl,
      "/api/security/status",
      { method: "GET" },
      values.pairingToken,
    );
    return await persistSecurityStatus(values, result);
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      await chrome.storage.local.remove(["pairingToken", "apiKeyConfigured", "apiKeyMask"]);
      return { ...values, pairingToken: "", apiKeyConfigured: false, apiKeyMask: "" };
    }
    credentialState.dataset.state = "error";
    credentialStateText.textContent = "无法连接后端检查安全状态";
    return values;
  }
}

async function load() {
  await chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
  await SuperWebBackendConfig.migrateStoredBackendUrl(chrome.storage.local);
  await chrome.storage.local.remove("apiKey");
  let values = await chrome.storage.local.get(defaults);
  for (const key of formKeys) {
    if (key === "model") continue;
    writeFormValue(key, values[key]);
  }
  renderPetScale(values.petScale);
  const cachedModels = values.modelsBaseUrl === values.baseUrl ? values.availableModels : [];
  renderModelOptions(cachedModels, values.model);
  if (cachedModels.length) setModelStatus(`已缓存 ${cachedModels.length} 个模型，可重新获取。`);
  renderSecurityState(values, "loading");
  values = await refreshSecurityStatus(values);
  renderSecurityState(values);
  markSettingsSaved();
}

petScaleInput.addEventListener("input", () => renderPetScale());
form.addEventListener("input", updateUnsavedState);
form.addEventListener("change", updateUnsavedState);

window.addEventListener("beforeunload", (event) => {
  if (!hasUnsavedChanges()) return;
  event.preventDefault();
  event.returnValue = "";
});

fetchModelsButton.addEventListener("click", async () => {
  const values = await chrome.storage.local.get(defaults);
  const backendUrl = document.getElementById("backendUrl").value.trim();
  const baseUrl = baseUrlInput.value.trim();
  if (!baseUrlInput.reportValidity()) return;

  fetchModelsButton.disabled = true;
  fetchModelsButton.textContent = "获取中…";
  setModelStatus("正在从模型服务读取可用模型…");
  try {
    const result = await securityRequest(backendUrl, "/api/models", {
      method: "POST",
      body: JSON.stringify({ base_url: baseUrl }),
    }, values.pairingToken);
    const models = Array.isArray(result.models) ? result.models : [];
    if (!models.length) throw new Error("模型服务没有返回可用模型");

    const selectedModel = modelSelect.value || values.model || models[0];
    renderModelOptions(models, selectedModel);
    await chrome.storage.local.set({ availableModels: models, modelsBaseUrl: baseUrl });
    setModelStatus(`已获取 ${models.length} 个模型。`);
  } catch (error) {
    setModelStatus(error.message || "获取模型失败", "error");
  } finally {
    fetchModelsButton.textContent = "获取模型";
    fetchModelsButton.disabled = !(values.pairingToken && values.apiKeyConfigured);
  }
});

baseUrlInput.addEventListener("input", async () => {
  const values = await chrome.storage.local.get(defaults);
  if (baseUrlInput.value.trim() === values.modelsBaseUrl) return;
  renderModelOptions([], modelSelect.value || values.model);
  setModelStatus("Base URL 已更改，请重新获取模型列表。");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  statusNode.classList.remove("error");
  statusNode.textContent = "正在安全保存…";
  const saveButton = form.querySelector('button[type="submit"]');
  saveButton.disabled = true;
  try {
    const formValues = Object.fromEntries(formKeys.map((key) => [key, readFormValue(key)]));
    const savedValuesSnapshot = serializeFormSnapshot(formValues, "", "");
    await chrome.storage.local.set(formValues);
    let values = { ...(await chrome.storage.local.get(defaults)), ...formValues };

    if (!values.pairingToken) {
      const code = pairingCodeInput.value.trim();
      if (!code) throw new Error("请输入后端启动窗口中显示的首次配对码");
      const paired = await securityRequest(values.backendUrl, "/api/security/pair", {
        method: "POST",
        body: JSON.stringify({ code, extension_origin: location.origin }),
      });
      values = {
        ...values,
        pairingToken: paired.pairing_token,
        apiKeyConfigured: Boolean(paired.api_key_configured),
        apiKeyMask: String(paired.api_key_mask || ""),
      };
      await chrome.storage.local.set({
        pairingToken: values.pairingToken,
        apiKeyConfigured: values.apiKeyConfigured,
        apiKeyMask: values.apiKeyMask,
      });
      pairingCodeInput.value = "";
      renderSecurityState(values);
      statusNode.textContent = values.apiKeyConfigured
        ? "配对完成，已连接后端凭据"
        : "配对完成，请填写 API Key";
      markSettingsSaved(savedValuesSnapshot);
      return;
    }

    const newApiKey = apiKeyInput.value.trim();
    const securityStatus = newApiKey
      ? await securityRequest(values.backendUrl, "/api/security/api-key", {
        method: "POST",
        body: JSON.stringify({ api_key: newApiKey }),
      }, values.pairingToken)
      : await securityRequest(values.backendUrl, "/api/security/status", { method: "GET" }, values.pairingToken);
    values = await persistSecurityStatus(values, securityStatus);
    apiKeyInput.value = "";
    renderSecurityState(values);
    markSettingsSaved(savedValuesSnapshot);
    statusNode.textContent = values.apiKeyConfigured ? "已安全保存" : "已完成配对，请输入 API Key";
    setTimeout(() => { statusNode.textContent = ""; }, 2200);
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      await chrome.storage.local.remove(["pairingToken", "apiKeyConfigured", "apiKeyMask"]);
      renderSecurityState({ pairingToken: "", apiKeyConfigured: false, apiKeyMask: "" });
    }
    statusNode.classList.add("error");
    statusNode.textContent = error.message || String(error);
  } finally {
    saveButton.disabled = false;
  }
});

load().catch((error) => {
  credentialState.dataset.state = "error";
  credentialStateText.textContent = error.message || "设置加载失败";
});
