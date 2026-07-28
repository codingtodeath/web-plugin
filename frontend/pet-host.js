((root, factory) => {
  root.SuperWebPetHost = factory(root.SuperWebPetState);
})(typeof globalThis !== "undefined" ? globalThis : this, (PetState) => {
  const HOST_ID = "superweb-pet-host";
  const WIDTH = 84;
  const HEIGHT = 96;
  const EDGE_GAP = 10;
  const DRAG_THRESHOLD = 5;
  const STATE_FACES = {
    idle: "˶ᵔ ᵕ ᵔ˶",
    thinking: "• ᴗ •?",
    planning: "◕ ᴗ ◕",
    acting: "•̀ ᴗ •́",
    compacting: "⊙ ︿ ⊙",
    waiting_user: "◕ ᴗ ◕",
    paused: "－ ᴗ －",
    success: "≧ ▽ ≦",
    error: "； ︿ ；",
    sleeping: "－ ω －",
  };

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
    host.style.cssText = [
      "all: initial",
      "position: fixed",
      "z-index: 2147483646",
      `width: ${WIDTH}px`,
      `height: ${HEIGHT}px`,
      "left: 0",
      "top: 0",
      "display: block",
      "pointer-events: none",
      "contain: layout style",
      "opacity: 0",
      "transition: opacity 160ms ease",
    ].join(";");
    const shadow = host.attachShadow({ mode: "closed" });

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = chrome.runtime.getURL("pet-host.css");
    const revealHost = () => {
      if (host.isConnected) host.style.opacity = "1";
    };
    stylesheet.addEventListener("load", revealHost, { once: true });

    const pet = document.createElement("div");
    pet.className = "pet";
    pet.dataset.state = "idle";
    pet.dataset.action = "observe";
    pet.dataset.side = "right";
    pet.title = "SuperWeb 小巡：点击打开助手，拖动调整位置";
    pet.innerHTML = `
      <div class="pet__bubble"><span class="pet__label">随时可以开始</span></div>
      <svg class="pet__figure" viewBox="0 0 76 84" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id="superweb-pet-pearl" x1="15%" y1="8%" x2="84%" y2="92%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity=".98" />
            <stop offset="45%" stop-color="#e9fbff" stop-opacity=".94" />
            <stop offset="100%" stop-color="#e9ddff" stop-opacity=".9" />
          </linearGradient>
          <linearGradient id="superweb-pet-edge" x1="8%" y1="12%" x2="92%" y2="88%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="36%" stop-color="#7ce8ff" />
            <stop offset="72%" stop-color="#c7a7ff" />
            <stop offset="100%" stop-color="#fff3a8" />
          </linearGradient>
          <radialGradient id="superweb-pet-shimmer" cx="35%" cy="22%" r="72%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity=".9" />
            <stop offset="48%" stop-color="#ffffff" stop-opacity=".18" />
            <stop offset="100%" stop-color="#80ddff" stop-opacity="0" />
          </radialGradient>
          <filter id="superweb-pet-glow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <ellipse class="pet__shadow" cx="38" cy="77" rx="19" ry="3.5" />
        <path class="pet__orbit" d="M9 45 C5 28 18 11 37 10 C57 9 70 25 67 44 C65 60 53 70 37 70 C22 70 13 61 9 49" />
        <circle class="pet__orbit-dot" cx="9" cy="47" r="2.2" />
        <g class="pet__sparkles" filter="url(#superweb-pet-glow)">
          <path class="pet__spark pet__spark--one" d="M62 12 L64 17 L69 19 L64 21 L62 26 L60 21 L55 19 L60 17 Z" />
          <path class="pet__spark pet__spark--two" d="M13 18 L14.4 21.6 L18 23 L14.4 24.4 L13 28 L11.6 24.4 L8 23 L11.6 21.6 Z" />
          <path class="pet__spark pet__spark--three" d="M65 53 L66 55.5 L68.5 56.5 L66 57.5 L65 60 L64 57.5 L61.5 56.5 L64 55.5 Z" />
        </g>
        <g class="pet__body">
          <path class="pet__aura" d="M20 26 C22 16 30 11 38 11 C47 11 55 16 57 26 C63 31 65 40 62 49 C60 61 51 68 38 68 C25 68 16 61 14 49 C11 40 14 31 20 26 Z" />
          <path class="pet__shell" d="M22 27 C23 18 30 14 38 14 C47 14 54 19 55 28 C61 34 61 43 58 51 C55 60 48 65 38 65 C28 65 20 60 17 51 C14 42 16 34 22 27 Z" />
          <path class="pet__shimmer" d="M24 27 C28 19 36 17 44 19 C35 22 29 29 27 39 C24 49 29 57 35 62 C25 60 19 53 18 45 C17 37 19 31 24 27 Z" />
          <circle class="pet__blush pet__blush--left" cx="25" cy="47" r="3.2" />
          <circle class="pet__blush pet__blush--right" cx="51" cy="47" r="3.2" />
          <text class="pet__face-text" x="38" y="43.5" text-anchor="middle" textLength="46" lengthAdjust="spacingAndGlyphs">˶ᵔ ᵕ ᵔ˶</text>
          <path class="pet__signal" d="M35 15 C36 11 38 8 41 6 C41 10 40 13 38 16 Z" />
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
    const styleReadyTimer = setTimeout(revealHost, 800);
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
      pet.querySelector(".pet__face-text").textContent = STATE_FACES[state] || STATE_FACES.idle;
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
      clearTimeout(styleReadyTimer);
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
