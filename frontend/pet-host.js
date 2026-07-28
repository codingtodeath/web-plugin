((root, factory) => {
  root.SuperWebPetHost = factory(root.SuperWebPetState);
})(typeof globalThis !== "undefined" ? globalThis : this, (PetState) => {
  const HOST_ID = "superweb-pet-host";
  const WIDTH = 84;
  const HEIGHT = 96;
  const EDGE_GAP = 10;
  const DRAG_THRESHOLD = 5;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizedPlacement(value) {
    return {
      side: value?.side === "left" ? "left" : "right",
      yRatio: clamp(Number(value?.yRatio) || 0.72, 0, 1),
    };
  }

  function viewportSize(zoom = 1) {
    return {
      width: Math.max(WIDTH + EDGE_GAP * 2, (window.visualViewport?.width || window.innerWidth) * zoom),
      height: Math.max(HEIGHT + EDGE_GAP * 2, (window.visualViewport?.height || window.innerHeight) * zoom),
    };
  }

  function mount(options = {}) {
    const existing = document.getElementById(HOST_ID);
    if (existing?.__superwebPetController) return existing.__superwebPetController;
    if (!PetState) return null;

    const host = document.createElement("div");
    host.id = HOST_ID;
    host.setAttribute("aria-hidden", "true");
    host.setAttribute("data-superweb-ui", "pet");
    const shadow = host.attachShadow({ mode: "closed" });

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = chrome.runtime.getURL("pet-host.css");

    const pet = document.createElement("div");
    pet.className = "pet";
    pet.dataset.state = "idle";
    pet.dataset.action = "observe";
    pet.dataset.side = "right";
    pet.title = "SuperWeb 小巡：点击打开助手，拖动调整位置";
    pet.innerHTML = `
      <div class="pet__bubble"><span class="pet__label">随时可以开始</span></div>
      <svg class="pet__figure" viewBox="0 0 76 84" aria-hidden="true" focusable="false">
        <ellipse class="pet__shadow" cx="38" cy="77" rx="20" ry="4" />
        <g class="pet__body">
          <path class="pet__orbit" d="M11 47 C5 31 16 14 35 12 C55 10 69 24 66 43 C64 58 52 68 37 68 C24 68 15 61 11 51" />
          <circle class="pet__orbit-dot" cx="11" cy="49" r="2.4" />
          <path class="pet__shell" d="M25 18 L51 18 L59 29 L56 61 L43 70 L23 63 L18 34 Z" />
          <path class="pet__fold" d="M43 55 L56 61 L43 70 Z" />
          <path class="pet__visor" d="M23 29 L52 27 L54 42 L48 48 L27 47 L21 41 Z" />
          <rect class="pet__eye" x="28" y="35" width="7" height="3.2" rx="1.6" />
          <rect class="pet__eye" x="41" y="34" width="7" height="3.2" rx="1.6" />
          <path class="pet__signal" d="M36 14 L39 8 L42 14 Z" />
        </g>
      </svg>`;
    shadow.append(stylesheet, pet);
    document.documentElement.appendChild(host);

    let placement = normalizedPlacement(options.placement);
    let pageZoom = clamp(Number(options.pageZoom) || 1, 0.25, 5);
    let semanticState = { state: "idle", action: "observe", epoch: null, revision: 0 };
    let pointer = null;
    let bubbleTimer = null;
    let transientTimer = null;
    let terminalHoldUntil = 0;
    let queuedState = null;
    let destroyed = false;
    let inactive = document.visibilityState !== "visible";

    function positionForPlacement() {
      const viewport = viewportSize(pageZoom);
      const availableY = Math.max(0, viewport.height - HEIGHT - EDGE_GAP * 2);
      return {
        left: placement.side === "left" ? EDGE_GAP : viewport.width - WIDTH - EDGE_GAP,
        top: EDGE_GAP + availableY * placement.yRatio,
      };
    }

    function applyPlacement({ animate = false } = {}) {
      if (destroyed) return;
      host.style.zoom = String(1 / pageZoom);
      const target = positionForPlacement();
      const from = {
        left: Number.parseFloat(host.style.left) || target.left,
        top: Number.parseFloat(host.style.top) || target.top,
      };
      host.style.left = `${target.left}px`;
      host.style.top = `${target.top}px`;
      pet.dataset.side = placement.side;
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (animate && !reduced && typeof host.animate === "function") {
        host.animate(
          [
            { transform: `translate3d(${from.left - target.left}px, ${from.top - target.top}px, 0)` },
            { transform: "translate3d(0, 0, 0)" },
          ],
          { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
      }
    }

    function showBubble(duration = 1800) {
      clearTimeout(bubbleTimer);
      pet.dataset.bubble = "true";
      bubbleTimer = setTimeout(() => {
        delete pet.dataset.bubble;
      }, duration);
    }

    function playTransition(state) {
      if (inactive || matchMedia("(prefers-reduced-motion: reduce)").matches || typeof pet.animate !== "function") return;
      pet.getAnimations().filter((animation) => animation.id === "superweb-pet-transition").forEach((animation) => animation.cancel());
      let frames = [
        { transform: "scale(.96)", offset: 0 },
        { transform: "scale(1.035)", offset: 0.5 },
        { transform: "scale(1)", offset: 1 },
      ];
      let duration = 240;
      if (state === "success") {
        frames = [
          { transform: "translateY(0) rotate(0deg)" },
          { transform: "translateY(-8px) rotate(-3deg)", offset: 0.42 },
          { transform: "translateY(0) rotate(0deg)" },
        ];
        duration = 520;
      } else if (state === "error") {
        frames = [
          { transform: "translateX(0)" },
          { transform: "translateX(-4px)" },
          { transform: "translateX(4px)" },
          { transform: "translateX(-2px)" },
          { transform: "translateX(0)" },
        ];
        duration = 360;
      }
      const animation = pet.animate(frames, { duration, easing: "ease-out" });
      animation.id = "superweb-pet-transition";
    }

    function renderState(next, { announce = true } = {}) {
      const state = PetState.normalizeState(next?.state);
      const action = PetState.normalizeAction(next?.action);
      const changed = pet.dataset.state !== state || pet.dataset.action !== action;
      pet.dataset.state = state;
      pet.dataset.action = action;
      pet.querySelector(".pet__label").textContent = PetState.stateLabel(state, action, next?.message);
      if (changed) playTransition(state);
      if (announce && changed) showBubble(["error", "waiting_user", "paused"].includes(state) ? 4200 : 1900);
    }

    function setState(next = {}) {
      if (!PetState.acceptsRevision(semanticState, next)) return false;
      const incomingState = PetState.normalizeState(next.state);
      if (Date.now() < terminalHoldUntil && incomingState === "idle") {
        queuedState = next;
        return true;
      }
      clearTimeout(transientTimer);
      semanticState = {
        state: incomingState,
        action: PetState.normalizeAction(next.action),
        message: String(next.message || ""),
        epoch: next.epoch || semanticState.epoch,
        revision: Number(next.revision || 0),
      };
      renderState(semanticState);
      if (["success", "error", "waiting_user"].includes(semanticState.state)) {
        const holdMs = semanticState.state === "success"
          ? 2400
          : semanticState.state === "error"
            ? 4200
            : 30_000;
        terminalHoldUntil = Date.now() + holdMs;
        transientTimer = setTimeout(() => {
          terminalHoldUntil = 0;
          if (queuedState) {
            const queued = queuedState;
            queuedState = null;
            setState(queued);
          } else {
            options.onRequestState?.();
          }
        }, holdMs);
      }
      return true;
    }

    function setInactive(value) {
      inactive = Boolean(value);
      host.dataset.inactive = String(inactive);
    }

    function setCaptureVisible(visible) {
      host.dataset.captureHidden = String(!visible);
    }

    function setInputPassthrough(enabled) {
      pet.style.pointerEvents = enabled ? "none" : "auto";
    }

    function setPlacement(next, settings = {}) {
      placement = normalizedPlacement(next);
      applyPlacement(settings);
    }

    function setPageZoom(value) {
      pageZoom = clamp(Number(value) || 1, 0.25, 5);
      applyPlacement();
    }

    function onPointerDown(event) {
      if (event.button !== 0) return;
      pointer = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        hostLeft: Number.parseFloat(host.style.left) || 0,
        hostTop: Number.parseFloat(host.style.top) || 0,
        dragged: false,
      };
      pet.setPointerCapture?.(event.pointerId);
      event.preventDefault();
      event.stopPropagation();
    }

    function onPointerMove(event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      const dx = (event.clientX - pointer.startX) * pageZoom;
      const dy = (event.clientY - pointer.startY) * pageZoom;
      if (!pointer.dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      pointer.dragged = true;
      pet.dataset.dragging = "true";
      const viewport = viewportSize(pageZoom);
      host.style.left = `${clamp(pointer.hostLeft + dx, 0, viewport.width - WIDTH)}px`;
      host.style.top = `${clamp(pointer.hostTop + dy, 0, viewport.height - HEIGHT)}px`;
      event.preventDefault();
      event.stopPropagation();
    }

    function onPointerUp(event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      const wasDragged = pointer.dragged;
      pointer = null;
      delete pet.dataset.dragging;
      pet.releasePointerCapture?.(event.pointerId);
      if (wasDragged) {
        const viewport = viewportSize(pageZoom);
        const left = Number.parseFloat(host.style.left) || 0;
        const top = Number.parseFloat(host.style.top) || 0;
        const availableY = Math.max(1, viewport.height - HEIGHT - EDGE_GAP * 2);
        placement = normalizedPlacement({
          side: left + WIDTH / 2 < viewport.width / 2 ? "left" : "right",
          yRatio: (top - EDGE_GAP) / availableY,
        });
        applyPlacement({ animate: true });
        options.onPlacementChange?.(placement);
        showBubble(1200);
      } else {
        options.onActivate?.();
      }
      event.preventDefault();
      event.stopPropagation();
    }

    function onViewportChange() {
      applyPlacement();
    }

    function destroy() {
      destroyed = true;
      clearTimeout(bubbleTimer);
      clearTimeout(transientTimer);
      window.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      host.getAnimations?.().forEach((animation) => animation.cancel());
      pet.getAnimations?.().forEach((animation) => animation.cancel());
      host.remove();
    }

    pet.addEventListener("pointerdown", onPointerDown);
    pet.addEventListener("pointermove", onPointerMove);
    pet.addEventListener("pointerup", onPointerUp);
    pet.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("resize", onViewportChange);

    const controller = {
      setState,
      setInactive,
      setCaptureVisible,
      setInputPassthrough,
      setPlacement,
      setPageZoom,
      showBubble,
      destroy,
      host,
    };
    host.__superwebPetController = controller;
    applyPlacement();
    setInactive(inactive);
    renderState(semanticState, { announce: false });
    return controller;
  }

  return { HOST_ID, mount, normalizedPlacement };
});
