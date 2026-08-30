(() => {
  if (globalThis.__superwebAgentLoaded) return;
  globalThis.__superwebAgentLoaded = true;

  const HOST_ID = "superweb-agent-host";
  const SELECTION_HOST_ID = "superweb-selection-action";
  const DEFAULT_PANEL_SIZE = { width: 760, height: 680 };
  const MIN_PANEL_SIZE = { width: 460, height: 400 };
  const HEADER_ACTIONS_RESERVE = 130;
  let sharedPanelPosition = null;
  let sharedPanelSize = null;
  let owningTabId = null;
  let panelFrame = null;
  let panelDragHandle = null;
  let panelResizeHandle = null;
  let panelSidebarWidth = 202;
  let panelInputPassthrough = false;
  let pageZoom = 1;
  let panelGeometryRevision = 0;
  let geometryPreviewTimer = null;
  let pendingGeometryPreview = null;
  let petController = null;
  let petEnabled = false;
  let petPlacement = null;
  let petTheme = "cream";
  let petScale = 1.25;
  let petVisible = true;
  let latestPetState = null;

  function requestPetState() {
    try {
      chrome.runtime.sendMessage({ type: "PET_GET_STATE" })
        .then((response) => {
          if (response?.petState) {
            latestPetState = response.petState;
            petController?.setState(latestPetState);
          }
        })
        .catch(() => {});
    } catch {
      // The current visual state remains usable if the extension was reloaded.
    }
  }

  function ensurePet() {
    if (!petEnabled || petController || !globalThis.SuperWebPetHost) return petController;
    petController = globalThis.SuperWebPetHost.mount({
      placement: petPlacement,
      theme: petTheme,
      scale: petScale,
      visible: petVisible,
      pageZoom,
      onActivate() {
        try {
          chrome.runtime.sendMessage({ type: "PET_TOGGLE_PANEL" }).catch(() => {
            togglePanel();
          });
        } catch {
          togglePanel();
        }
      },
      onPlacementChange(placement) {
        petPlacement = placement;
        try {
          chrome.runtime.sendMessage({ type: "PET_PLACEMENT_CHANGED", placement }).catch(() => {});
        } catch {
          // Keep the local placement when the extension context is stale.
        }
      },
      onScaleChange(scale) {
        petScale = scale;
        try {
          chrome.runtime.sendMessage({ type: "PET_SCALE_CHANGED", scale }).catch(() => {});
        } catch {
          // Keep the local scale when the extension context is stale.
        }
      },
      onVisibilityChange(visible) {
        petVisible = visible;
        try {
          chrome.runtime.sendMessage({ type: "PET_VISIBILITY_CHANGED", visible }).catch(() => {});
        } catch {
          // The settings page can restore a locally hidden pet.
        }
      },
      onRequestState: requestPetState,
    });
    petController?.setInactive(document.visibilityState !== "visible");
    petController?.setInputPassthrough(panelInputPassthrough);
    if (latestPetState) petController?.setState(latestPetState);
    return petController;
  }

  function normalizeZoom(value) {
    const zoom = Number(value);
    return Number.isFinite(zoom) && zoom > 0 ? Math.min(5, Math.max(0.25, zoom)) : 1;
  }

  function logicalViewport() {
    return {
      width: innerWidth * pageZoom,
      height: innerHeight * pageZoom,
    };
  }

  function panelSize(preferredSize = sharedPanelSize) {
    const viewport = logicalViewport();
    const availableWidth = Math.max(0, viewport.width - 40);
    const availableHeight = Math.max(0, viewport.height - 40);
    const preferredWidth = Number(preferredSize?.width);
    const preferredHeight = Number(preferredSize?.height);
    const width = Number.isFinite(preferredWidth) && preferredWidth > 0
      ? preferredWidth
      : DEFAULT_PANEL_SIZE.width;
    const height = Number.isFinite(preferredHeight) && preferredHeight > 0
      ? preferredHeight
      : DEFAULT_PANEL_SIZE.height;
    return {
      width: Math.min(availableWidth, Math.max(Math.min(MIN_PANEL_SIZE.width, availableWidth), width)),
      height: Math.min(availableHeight, Math.max(Math.min(MIN_PANEL_SIZE.height, availableHeight), height)),
    };
  }

  function defaultPanelPosition() {
    const viewport = logicalViewport();
    const { width } = panelSize();
    return {
      left: Math.max(0, viewport.width - width - 20),
      top: 20,
    };
  }

  function applyPanelPosition(host, position) {
    if (!host || !position || !Number.isFinite(Number(position.left)) || !Number.isFinite(Number(position.top))) return;
    const viewport = logicalViewport();
    const { width, height } = panelSize();
    const left = Math.min(Math.max(0, viewport.width - width), Math.max(0, Number(position.left)));
    const top = Math.min(Math.max(0, viewport.height - height), Math.max(0, Number(position.top)));
    host.style.width = `${width / pageZoom}px`;
    host.style.height = `${height / pageZoom}px`;
    host.style.left = `${left / pageZoom}px`;
    host.style.top = `${top / pageZoom}px`;
    host.style.right = "auto";
    host.style.transform = "none";
    host.style.overflow = "hidden";
    host.style.borderRadius = `${8 / pageZoom}px`;
    host.style.background = "white";
    host.style.boxShadow = `0 ${18 / pageZoom}px ${50 / pageZoom}px rgba(15, 23, 42, .28)`;

    if (panelFrame) {
      // CSS zoom participates in layout and keeps text glyphs sharp, unlike a
      // fractional transform that raster-scales the completed iframe layer.
      panelFrame.style.width = `${width}px`;
      panelFrame.style.height = `${height}px`;
      panelFrame.style.zoom = String(1 / pageZoom);
    }
    if (panelDragHandle) {
      const sidebarWidth = Math.min(Math.max(132, panelSidebarWidth), Math.max(132, width - 280));
      const handleLeft = sidebarWidth + 6;
      const handleWidth = Math.min(360, Math.max(0, width - handleLeft - HEADER_ACTIONS_RESERVE));
      panelDragHandle.style.left = `${handleLeft / pageZoom}px`;
      panelDragHandle.style.width = `${handleWidth / pageZoom}px`;
      panelDragHandle.style.height = `${56 / pageZoom}px`;
    }
    if (panelResizeHandle) {
      panelResizeHandle.style.width = `${18 / pageZoom}px`;
      panelResizeHandle.style.height = `${18 / pageZoom}px`;
      panelResizeHandle.style.borderBottomRightRadius = `${7 / pageZoom}px`;
    }
  }

  function queueGeometryPreview(geometry) {
    pendingGeometryPreview = geometry;
    if (geometryPreviewTimer !== null) return;
    geometryPreviewTimer = setTimeout(() => {
      geometryPreviewTimer = null;
      const preview = pendingGeometryPreview;
      pendingGeometryPreview = null;
      if (!preview) return;
      chrome.runtime.sendMessage({
        type: "PANEL_GEOMETRY_PREVIEW",
        tabId: owningTabId,
        ...preview,
      }).catch(() => {});
    }, 40);
  }

  function cancelGeometryPreview() {
    if (geometryPreviewTimer !== null) clearTimeout(geometryPreviewTimer);
    geometryPreviewTimer = null;
    pendingGeometryPreview = null;
  }

  function removePanel() {
    cancelGeometryPreview();
    document.getElementById(HOST_ID)?.remove();
    panelFrame = null;
    panelDragHandle = null;
    panelResizeHandle = null;
  }

  function createPanel(position = sharedPanelPosition) {
    let host = document.getElementById(HOST_ID);
    if (host) {
      applyPanelPosition(host, position || sharedPanelPosition || defaultPanelPosition());
      return host;
    }

    host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText = [
      "all: initial",
      "position: fixed",
      "left: 0",
      "top: 0",
      "right: auto",
      "z-index: 2147483647",
    ].join(";");
    host.style.pointerEvents = panelInputPassthrough ? "none" : "auto";
    applyPanelPosition(host, position || defaultPanelPosition());

    const shadow = host.attachShadow({ mode: "closed" });
    const iframe = document.createElement("iframe");
    const panelUrl = new URL(chrome.runtime.getURL("panel.html"));
    if (Number.isInteger(owningTabId)) panelUrl.searchParams.set("tabId", String(owningTabId));
    iframe.src = panelUrl.href;
    iframe.loading = "eager";
    iframe.title = "SuperWeb Agent";
    iframe.style.cssText = [
      "position: absolute",
      "left: 0",
      "top: 0",
      "border: 0",
      "background: white",
      "display: block",
    ].join(";");
    panelFrame = iframe;
    shadow.appendChild(iframe);

    const dragHandle = document.createElement("div");
    dragHandle.title = "拖动 SuperWeb 悬浮窗";
    dragHandle.style.cssText = [
      "position: absolute",
      "left: 0",
      "top: 0",
      "z-index: 2",
      "width: 0",
      "height: 0",
      "cursor: grab",
      "touch-action: none",
      "user-select: none",
    ].join(";");
    panelDragHandle = dragHandle;
    shadow.appendChild(dragHandle);

    const resizeHandle = document.createElement("div");
    resizeHandle.title = "拖动调整 SuperWeb 悬浮窗大小";
    resizeHandle.setAttribute("role", "separator");
    resizeHandle.setAttribute("aria-label", "调整悬浮窗大小");
    resizeHandle.tabIndex = 0;
    resizeHandle.style.cssText = [
      "position: absolute",
      "right: 0",
      "bottom: 0",
      "z-index: 3",
      "width: 18px",
      "height: 18px",
      "cursor: nwse-resize",
      "touch-action: none",
      "user-select: none",
      "background: linear-gradient(135deg, transparent 0 50%, rgba(71,85,105,.2) 51% 57%, transparent 58% 66%, rgba(71,85,105,.42) 67% 73%, transparent 74%)",
      "outline: none",
    ].join(";");
    panelResizeHandle = resizeHandle;
    shadow.appendChild(resizeHandle);
    applyPanelPosition(host, position || defaultPanelPosition());

    let dragState = null;
    dragHandle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const rect = host.getBoundingClientRect();
      dragState = {
        pointerId: event.pointerId,
        offsetX: (event.clientX - rect.left) * pageZoom,
        offsetY: (event.clientY - rect.top) * pageZoom,
        width: rect.width * pageZoom,
        height: rect.height * pageZoom,
      };
      host.style.left = `${rect.left}px`;
      host.style.top = `${rect.top}px`;
      host.style.right = "auto";
      dragHandle.style.cursor = "grabbing";
      dragHandle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    dragHandle.addEventListener("pointermove", (event) => {
      if (!dragState || dragState.pointerId !== event.pointerId) return;
      const viewport = logicalViewport();
      const maxLeft = Math.max(0, viewport.width - dragState.width);
      const maxTop = Math.max(0, viewport.height - dragState.height);
      const left = Math.min(maxLeft, Math.max(0, event.clientX * pageZoom - dragState.offsetX));
      const top = Math.min(maxTop, Math.max(0, event.clientY * pageZoom - dragState.offsetY));
      host.style.left = `${left / pageZoom}px`;
      host.style.top = `${top / pageZoom}px`;
      sharedPanelPosition = { left, top };
      queueGeometryPreview({ position: sharedPanelPosition });
    });

    function stopDragging(event) {
      if (!dragState || dragState.pointerId !== event.pointerId) return;
      dragState = null;
      dragHandle.style.cursor = "grab";
      if (dragHandle.hasPointerCapture(event.pointerId)) {
        dragHandle.releasePointerCapture(event.pointerId);
      }
      const rect = host.getBoundingClientRect();
      sharedPanelPosition = {
        left: Math.round(rect.left * pageZoom),
        top: Math.round(rect.top * pageZoom),
      };
      cancelGeometryPreview();
      chrome.runtime.sendMessage({
        type: "PANEL_GEOMETRY_CHANGED",
        tabId: owningTabId,
        position: sharedPanelPosition,
      }).catch(() => {});
    }

    dragHandle.addEventListener("pointerup", stopDragging);
    dragHandle.addEventListener("pointercancel", stopDragging);

    let resizeState = null;

    function persistPanelSize() {
      const position = sharedPanelPosition && {
        left: Math.max(0, Math.round(sharedPanelPosition.left)),
        top: Math.max(0, Math.round(sharedPanelPosition.top)),
      };
      cancelGeometryPreview();
      chrome.runtime.sendMessage({
        type: "PANEL_GEOMETRY_CHANGED",
        tabId: owningTabId,
        position,
        size: sharedPanelSize,
      }).catch(() => {});
    }

    resizeHandle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      const rect = host.getBoundingClientRect();
      resizeState = {
        pointerId: event.pointerId,
        startX: event.clientX * pageZoom,
        startY: event.clientY * pageZoom,
        width: rect.width * pageZoom,
        height: rect.height * pageZoom,
        position: {
          left: rect.left * pageZoom,
          top: rect.top * pageZoom,
        },
      };
      sharedPanelPosition = resizeState.position;
      resizeHandle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    resizeHandle.addEventListener("pointermove", (event) => {
      if (!resizeState || resizeState.pointerId !== event.pointerId) return;
      const viewport = logicalViewport();
      const maxWidth = Math.max(0, viewport.width - resizeState.position.left);
      const maxHeight = Math.max(0, viewport.height - resizeState.position.top);
      sharedPanelSize = {
        width: Math.min(maxWidth, Math.max(Math.min(MIN_PANEL_SIZE.width, maxWidth), resizeState.width + event.clientX * pageZoom - resizeState.startX)),
        height: Math.min(maxHeight, Math.max(Math.min(MIN_PANEL_SIZE.height, maxHeight), resizeState.height + event.clientY * pageZoom - resizeState.startY)),
      };
      applyPanelPosition(host, resizeState.position);
      queueGeometryPreview({ position: resizeState.position, size: sharedPanelSize });
    });

    function stopResizing(event) {
      if (!resizeState || resizeState.pointerId !== event.pointerId) return;
      resizeState = null;
      if (resizeHandle.hasPointerCapture(event.pointerId)) resizeHandle.releasePointerCapture(event.pointerId);
      const resolved = panelSize(sharedPanelSize);
      sharedPanelSize = { width: Math.round(resolved.width), height: Math.round(resolved.height) };
      persistPanelSize();
    }

    resizeHandle.addEventListener("pointerup", stopResizing);
    resizeHandle.addEventListener("pointercancel", stopResizing);
    resizeHandle.addEventListener("keydown", (event) => {
      if (!event.key.startsWith("Arrow")) return;
      const amount = event.shiftKey ? 48 : 16;
      const current = panelSize(sharedPanelSize);
      sharedPanelSize = {
        width: current.width + (event.key === "ArrowRight" ? amount : event.key === "ArrowLeft" ? -amount : 0),
        height: current.height + (event.key === "ArrowDown" ? amount : event.key === "ArrowUp" ? -amount : 0),
      };
      applyPanelPosition(host, sharedPanelPosition || defaultPanelPosition());
      const resolved = panelSize(sharedPanelSize);
      sharedPanelSize = { width: Math.round(resolved.width), height: Math.round(resolved.height) };
      persistPanelSize();
      event.preventDefault();
    });
    document.documentElement.appendChild(host);
    return host;
  }

  function togglePanel() {
    const host = document.getElementById(HOST_ID);
    if (host) removePanel();
    else createPanel();
    return !host;
  }

  function removeSelectionAction() {
    document.getElementById(SELECTION_HOST_ID)?.remove();
  }

  function showSelectionAction() {
    const selection = window.getSelection();
    const text = String(selection?.toString() || "").replace(/\s+/g, " ").trim().slice(0, 50_000);
    if (!text || !selection?.rangeCount) {
      removeSelectionAction();
      return;
    }
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return;

    removeSelectionAction();
    const host = document.createElement("div");
    host.id = SELECTION_HOST_ID;
    const viewport = logicalViewport();
    const left = Math.min(Math.max(8, rect.left * pageZoom), Math.max(8, viewport.width - 150));
    const top = Math.min(Math.max(8, rect.bottom * pageZoom + 8), Math.max(8, viewport.height - 46));
    host.style.cssText = [
      "all: initial",
      "position: fixed",
      `left: ${left / pageZoom}px`,
      `top: ${top / pageZoom}px`,
      "z-index: 2147483647",
    ].join(";");
    const shadow = host.attachShadow({ mode: "closed" });
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "添加到对话中";
    button.style.cssText = [
      "border: 1px solid rgba(49,85,217,.22)",
      "border-radius: 999px",
      "padding: 7px 11px",
      "color: #3155d9",
      "background: rgba(255,255,255,.98)",
      "box-shadow: 0 8px 24px rgba(15,23,42,.18)",
      "font: 600 12px/1.2 system-ui,-apple-system,Segoe UI,sans-serif",
      "cursor: pointer",
      "white-space: nowrap",
      `zoom: ${1 / pageZoom}`,
    ].join(";");
    button.addEventListener("pointerdown", (event) => event.preventDefault());
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "正在添加…";
      try {
        const response = await chrome.runtime.sendMessage({
          type: "ADD_SELECTION_QUOTE",
          quote: { text, url: location.href, title: document.title },
        });
        if (!response?.ok) throw new Error(response?.error || "添加失败");
        button.textContent = "已添加到对话";
        setTimeout(removeSelectionAction, 450);
      } catch {
        button.disabled = false;
        button.textContent = "添加失败，请重试";
      }
    });
    shadow.appendChild(button);
    document.documentElement.appendChild(host);
  }

  document.addEventListener("mouseup", (event) => {
    if (event.composedPath().some((node) => node?.id === HOST_ID || node?.id === SELECTION_HOST_ID)) return;
    setTimeout(showSelectionAction, 0);
  });
  document.addEventListener("keyup", (event) => {
    if (event.key === "Shift" || event.shiftKey) setTimeout(showSelectionAction, 0);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!event.composedPath().some((node) => node?.id === SELECTION_HOST_ID)) removeSelectionAction();
  }, true);

  window.addEventListener("resize", () => {
    const host = document.getElementById(HOST_ID);
    if (!host) return;
    applyPanelPosition(host, sharedPanelPosition || defaultPanelPosition());
  });

  document.addEventListener("visibilitychange", () => {
    petController?.setInactive(document.visibilityState !== "visible");
  });

  window.addEventListener("message", (event) => {
    if (event.source !== panelFrame?.contentWindow) return;
    if (event.data?.type === "SUPERWEB_CLOSE_PANEL_REQUEST") {
      removePanel();
      try {
        chrome.runtime.sendMessage({
          type: "CLOSE_PANEL",
          tabId: owningTabId,
        }).catch(() => {});
      } catch {
        // The local panel is already closed even if this extension context is stale.
      }
      return;
    }
    if (event.data?.type === "SUPERWEB_SIDEBAR_WIDTH") {
      const width = Number(event.data.width);
      if (!Number.isFinite(width)) return;
      panelSidebarWidth = Math.min(260, Math.max(132, width));
      const host = document.getElementById(HOST_ID);
      if (host) applyPanelPosition(host, sharedPanelPosition || defaultPanelPosition());
    }
  });

  function setPageZoom(value) {
    const nextZoom = normalizeZoom(value);
    if (Math.abs(nextZoom - pageZoom) < 0.001) return;
    const host = document.getElementById(HOST_ID);
    pageZoom = nextZoom;
    if (host) applyPanelPosition(host, sharedPanelPosition || defaultPanelPosition());
    petController?.setPageZoom(pageZoom);
    removeSelectionAction();
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    try {
      if (message.type === "TOGGLE_PANEL") sendResponse({ open: togglePanel() });
      if (message.type === "OPEN_PANEL") {
        petEnabled = true;
        ensurePet();
        if (message.position) sharedPanelPosition = message.position;
        if (message.size) sharedPanelSize = message.size;
        createPanel(sharedPanelPosition);
        sendResponse({ open: true });
      }
      if (message.type === "CLOSE_PANEL") {
        petEnabled = true;
        ensurePet();
        removePanel();
        sendResponse({ open: false });
      }
      if (message.type === "SET_PANEL_POSITION") {
        sharedPanelPosition = message.position || null;
        applyPanelPosition(document.getElementById(HOST_ID), sharedPanelPosition);
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PANEL_SIZE") {
        sharedPanelSize = message.size || null;
        applyPanelPosition(document.getElementById(HOST_ID), sharedPanelPosition || defaultPanelPosition());
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PANEL_GEOMETRY") {
        const revision = Number(message.revision) || 0;
        if (revision >= panelGeometryRevision) {
          panelGeometryRevision = revision;
          if (Object.hasOwn(message, "position")) sharedPanelPosition = message.position || null;
          if (Object.hasOwn(message, "size")) sharedPanelSize = message.size || null;
          applyPanelPosition(document.getElementById(HOST_ID), sharedPanelPosition || defaultPanelPosition());
        }
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PAGE_ZOOM") {
        setPageZoom(message.zoomFactor);
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PANEL_INPUT_PASSTHROUGH") {
        panelInputPassthrough = Boolean(message.enabled);
        const host = document.getElementById(HOST_ID);
        if (host) host.style.pointerEvents = panelInputPassthrough ? "none" : "auto";
        petController?.setInputPassthrough(panelInputPassthrough);
        sendResponse({ ok: true, enabled: panelInputPassthrough });
      }
      if (message.type === "PET_STATE_CHANGED") {
        latestPetState = message;
        petEnabled = true;
        ensurePet()?.setState(message);
        sendResponse({ ok: true });
      }
      if (message.type === "PET_PLAY_EXPRESSION") {
        petEnabled = true;
        ensurePet()?.playExpression(message.expression, {
          duration: message.duration_ms,
          source: "agent",
          label: message.label,
        });
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PET_PLACEMENT") {
        petPlacement = message.placement || null;
        ensurePet()?.setPlacement(petPlacement, { animate: true });
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PET_THEME") {
        petTheme = message.theme || "cream";
        ensurePet()?.setTheme(petTheme);
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PET_SCALE") {
        petScale = Number(message.scale) || 1.25;
        ensurePet()?.setScale(petScale);
        sendResponse({ ok: true });
      }
      if (message.type === "SET_PET_VISIBILITY") {
        petVisible = message.visible !== false;
        ensurePet()?.setVisible(petVisible);
        sendResponse({ ok: true });
      }
      if (message.type === "SUPERWEB_SET_PET_CAPTURE_VISIBILITY") {
        petController?.setCaptureVisible(message.visible !== false);
        sendResponse({ ok: true });
      }
      if (message.type === "GET_PAGE_IDENTITY") {
        sendResponse({
          ok: true,
          page: { url: location.href, title: document.title },
        });
      }
    } catch (error) {
      sendResponse({ ok: false, message: error.message });
    }
    return false;
  });

  chrome.runtime.sendMessage({
    type: "CONTENT_READY",
    page: { url: location.href, title: document.title },
  }).then((response) => {
    const tabId = Number(response?.tabId);
    if (Number.isInteger(tabId)) {
      owningTabId = tabId;
      panelFrame?.contentWindow?.postMessage({ type: "SUPERWEB_TAB_CONTEXT", tabId }, "*");
    }
    sharedPanelPosition = response?.position || null;
    sharedPanelSize = response?.size || null;
    petEnabled = Boolean(response?.petEnabled);
    petPlacement = response?.petPlacement || null;
    petTheme = response?.petTheme || "cream";
    petScale = Number(response?.petScale) || 1.25;
    petVisible = response?.petVisible !== false;
    latestPetState = response?.petState || null;
    setPageZoom(response?.zoomFactor);
    ensurePet();
    if (response?.open) createPanel(sharedPanelPosition);
  }).catch(() => {});
})();
