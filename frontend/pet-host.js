((root, factory) => {
  root.SuperWebPetHost = factory(root.SuperWebPetState);
})(typeof globalThis !== "undefined" ? globalThis : this, (PetState) => {
  const HOST_ID = "superweb-pet-host";
  const WIDTH = 118;
  const HEIGHT = 70;
  const EDGE_GAP = 10;
  const DRAG_THRESHOLD = 5;
  const EXPRESSIONS = new Set([
    "neutral",
    "happy",
    "shy",
    "blink",
    "wink",
    "curious",
    "excited",
    "surprised",
    "sad",
    "sleepy",
    "determined",
  ]);
  const STATE_EXPRESSIONS = {
    idle: "neutral",
    thinking: "curious",
    planning: "curious",
    acting: "determined",
    compacting: "blink",
    waiting_user: "surprised",
    paused: "sleepy",
    success: "excited",
    error: "sad",
    sleeping: "sleepy",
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

  function normalizeExpression(value) {
    const normalized = String(value || "").trim().toLowerCase();
    return EXPRESSIONS.has(normalized) ? normalized : "neutral";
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
      "transition: opacity 120ms ease",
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
    pet.dataset.expression = "neutral";
    pet.dataset.side = "right";
    pet.title = "SuperWeb 机器人：点击打开助手，拖动调整位置";
    pet.innerHTML = `
      <div class="pet__caption"><span class="pet__label">随时可以开始</span></div>
      <svg class="pet__figure" viewBox="0 0 112 58" aria-hidden="true" focusable="false">
        <defs>
          <filter id="superweb-pet-line-glow" x="-45%" y="-90%" width="190%" height="280%">
            <feGaussianBlur stdDeviation="1.35" result="blur" />
            <feFlood flood-color="#58ddff" flood-opacity=".62" result="color" />
            <feComposite in="color" in2="blur" operator="in" result="glow" />
            <feMerge>
              <feMergeNode in="glow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <g class="pet__face" filter="url(#superweb-pet-line-glow)">
          <g class="pet__frames">
            <path class="pet__frame pet__frame--left" d="M14 8 C7 17 7 41 14 50" />
            <path class="pet__frame pet__frame--right" d="M98 8 C105 17 105 41 98 50" />
          </g>
          <g class="pet__eyes">
            <g class="pet__eye-cluster pet__eye-cluster--left">
              <rect class="pet__eye pet__eye--normal" x="18" y="22" width="17" height="5" rx="2.5" />
              <path class="pet__eye pet__eye--closed" d="M18 25 H35" />
              <path class="pet__eye pet__eye--happy" d="M18 27 Q26.5 18.5 35 27" />
              <path class="pet__eye pet__eye--determined" d="M18 22 L35 27" />
            </g>
            <g class="pet__eye-cluster pet__eye-cluster--right">
              <rect class="pet__eye pet__eye--normal" x="77" y="22" width="17" height="5" rx="2.5" />
              <path class="pet__eye pet__eye--closed" d="M77 25 H94" />
              <path class="pet__eye pet__eye--happy" d="M77 27 Q85.5 18.5 94 27" />
              <path class="pet__eye pet__eye--determined" d="M77 27 L94 22" />
            </g>
          </g>
          <g class="pet__mouths">
            <path class="pet__mouth pet__mouth--neutral" d="M48 37 Q56 42 64 37" />
            <path class="pet__mouth pet__mouth--happy" d="M45 36 Q56 48 67 36" />
            <path class="pet__mouth pet__mouth--shy" d="M48 39 Q52 35 56 39 Q60 35 64 39" />
            <path class="pet__mouth pet__mouth--small" d="M52 39 Q56 35 60 39 Q56 43 52 39 Z" />
            <path class="pet__mouth pet__mouth--sad" d="M48 42 Q56 34 64 42" />
            <path class="pet__mouth pet__mouth--flat" d="M50 39 H62" />
          </g>
          <g class="pet__blush">
            <path d="M16 35 L20 32 M20 38 L24 35 M88 35 L92 32 M92 38 L96 35" />
          </g>
          <g class="pet__question">
            <path d="M101 16 Q107 10 109 16 Q109 20 105 21 V24" />
            <circle cx="105" cy="29" r="1.3" />
          </g>
          <g class="pet__excitement">
            <path d="M8 18 L13 14 M99 14 L104 18 M7 24 H12 M100 24 H105" />
          </g>
        </g>
      </svg>`;
    shadow.append(stylesheet, pet);
    document.documentElement.appendChild(host);

    const face = pet.querySelector(".pet__face");
    const eyes = pet.querySelector(".pet__eyes");
    const leftEye = pet.querySelector(".pet__eye-cluster--left");
    const label = pet.querySelector(".pet__label");
    let placement = normalizedPlacement(options.placement);
    let pageZoom = clamp(Number(options.pageZoom) || 1, 0.25, 5);
    let semanticState = { state: "idle", action: "observe", epoch: null, revision: 0 };
    let pointer = null;
    let captionTimer = null;
    let transientTimer = null;
    let expressionTimer = null;
    let idleGestureTimer = null;
    let idleGestureCount = 0;
    let expressionLockUntil = 0;
    let activeExpressionSource = "";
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

    function showCaption(duration = 1600) {
      clearTimeout(captionTimer);
      pet.dataset.caption = "true";
      captionTimer = setTimeout(() => {
        delete pet.dataset.caption;
      }, duration);
    }

    function baseExpression() {
      return STATE_EXPRESSIONS[PetState.normalizeState(semanticState.state)] || "neutral";
    }

    function applyExpression(expression) {
      pet.dataset.expression = normalizeExpression(expression);
    }

    function cancelExpressionMotion() {
      [face, eyes, leftEye].forEach((element) => {
        element?.getAnimations?.()
          .filter((animation) => animation.id?.startsWith("superweb-pet-expression"))
          .forEach((animation) => animation.cancel());
      });
    }

    function animatePart(element, frames, timing, suffix) {
      if (
        inactive
        || matchMedia("(prefers-reduced-motion: reduce)").matches
        || typeof element?.animate !== "function"
      ) return null;
      const animation = element.animate(frames, timing);
      animation.id = `superweb-pet-expression-${suffix}`;
      return animation;
    }

    function playExpressionMotion(expression, duration) {
      cancelExpressionMotion();
      if (expression === "blink") {
        animatePart(eyes, [
          { transform: "scaleY(1)", offset: 0 },
          { transform: "scaleY(.72)", offset: .18 },
          { transform: "scaleY(.08)", offset: .42 },
          { transform: "scaleY(.08)", offset: .58 },
          { transform: "scaleY(.66)", offset: .82 },
          { transform: "scaleY(1)", offset: 1 },
        ], { duration: Math.min(duration, 240), easing: "linear" }, "blink");
        return;
      }
      if (expression === "wink") {
        animatePart(leftEye, [
          { transform: "scaleY(1) translateY(0)", offset: 0 },
          { transform: "scaleY(.55) translateY(1px)", offset: .14 },
          { transform: "scaleY(.08) translateY(2px)", offset: .34 },
          { transform: "scaleY(.08) translateY(2px)", offset: .62 },
          { transform: "scaleY(.55) translateY(1px)", offset: .84 },
          { transform: "scaleY(1) translateY(0)", offset: 1 },
        ], { duration: Math.min(duration, 620), easing: "linear" }, "wink-eye");
        animatePart(face, [
          { transform: "rotate(0deg) translateY(0)" },
          { transform: "rotate(-2deg) translateY(-1px)", offset: .32 },
          { transform: "rotate(-2deg) translateY(-1px)", offset: .64 },
          { transform: "rotate(0deg) translateY(0)" },
        ], { duration: Math.min(duration, 620), easing: "ease-in-out" }, "wink-face");
        return;
      }
      if (expression === "shy") {
        animatePart(face, [
          { transform: "translate3d(0,0,0)" },
          { transform: "translate3d(-1px,1px,0)", offset: .18 },
          { transform: "translate3d(1px,1.5px,0)", offset: .36 },
          { transform: "translate3d(-.6px,1px,0)", offset: .54 },
          { transform: "translate3d(.5px,.5px,0)", offset: .72 },
          { transform: "translate3d(0,0,0)" },
        ], { duration: Math.min(duration, 980), easing: "ease-in-out" }, "shy");
        return;
      }
      if (["happy", "excited"].includes(expression)) {
        animatePart(face, [
          { transform: "translateY(0) scale(1)", offset: 0 },
          { transform: "translateY(-1px) scale(1.02,.98)", offset: .16 },
          { transform: "translateY(-4px) scale(.98,1.04)", offset: .34 },
          { transform: "translateY(-1px) scale(1.02,.98)", offset: .52 },
          { transform: "translateY(-3px) scale(.99,1.02)", offset: .68 },
          { transform: "translateY(0) scale(1)", offset: 1 },
        ], { duration: Math.min(duration, 920), easing: "cubic-bezier(.2,.8,.25,1)" }, "happy");
        return;
      }
      animatePart(face, [
        { transform: "translateY(0)", offset: 0 },
        { transform: "translateY(-1.5px)", offset: .38 },
        { transform: "translateY(-1.5px)", offset: .62 },
        { transform: "translateY(0)", offset: 1 },
      ], { duration: Math.min(duration, 720), easing: "ease-in-out" }, "soft");
    }

    function scheduleIdleGesture() {
      clearTimeout(idleGestureTimer);
      if (destroyed || inactive || semanticState.state !== "idle" || Date.now() < expressionLockUntil) return;
      const delay = 2600 + Math.round(Math.random() * 2800);
      idleGestureTimer = setTimeout(() => {
        if (destroyed || inactive || semanticState.state !== "idle") return;
        idleGestureCount += 1;
        const specials = ["wink", "shy", "curious", "happy"];
        const expression = idleGestureCount % 4 === 0
          ? specials[Math.floor(Math.random() * specials.length)]
          : "blink";
        const duration = expression === "blink" ? 220 : 900 + Math.round(Math.random() * 420);
        playExpression(expression, { duration, source: "idle" });
      }, delay);
    }

    function playExpression(expression, settings = {}) {
      const normalized = normalizeExpression(expression);
      const duration = clamp(Number(settings.duration) || 1200, 180, 5000);
      clearTimeout(expressionTimer);
      clearTimeout(idleGestureTimer);
      activeExpressionSource = String(settings.source || "interaction");
      expressionLockUntil = Date.now() + duration;
      if (settings.label) label.textContent = String(settings.label).slice(0, 40);
      applyExpression(normalized);
      playExpressionMotion(normalized, duration);
      if (settings.announce !== false) showCaption(Math.min(duration + 500, 2600));
      expressionTimer = setTimeout(() => {
        expressionLockUntil = 0;
        activeExpressionSource = "";
        cancelExpressionMotion();
        label.textContent = PetState.stateLabel(
          semanticState.state,
          semanticState.action,
          semanticState.message,
        );
        applyExpression(baseExpression());
        scheduleIdleGesture();
      }, duration);
      return true;
    }

    function clearExpressionOverride() {
      clearTimeout(expressionTimer);
      expressionLockUntil = 0;
      activeExpressionSource = "";
      cancelExpressionMotion();
      applyExpression(baseExpression());
    }

    function playTransition(state) {
      if (inactive || matchMedia("(prefers-reduced-motion: reduce)").matches || typeof pet.animate !== "function") return;
      pet.getAnimations().filter((animation) => animation.id === "superweb-pet-transition").forEach((animation) => animation.cancel());
      let frames = [
        { transform: "scale(.98)", offset: 0 },
        { transform: "scale(1.025)", offset: .48 },
        { transform: "scale(1)", offset: 1 },
      ];
      let duration = 220;
      if (state === "success") {
        frames = [
          { transform: "translateY(0)" },
          { transform: "translateY(-5px)", offset: .38 },
          { transform: "translateY(0)", offset: .72 },
          { transform: "translateY(-2px)", offset: .86 },
          { transform: "translateY(0)" },
        ];
        duration = 560;
      } else if (state === "error") {
        frames = [
          { transform: "translateX(0)" },
          { transform: "translateX(-3px)" },
          { transform: "translateX(3px)" },
          { transform: "translateX(-1px)" },
          { transform: "translateX(0)" },
        ];
        duration = 340;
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
      if (["error", "waiting_user", "paused", "success", "sleeping"].includes(state)) {
        clearExpressionOverride();
      } else if (Date.now() >= expressionLockUntil) {
        applyExpression(STATE_EXPRESSIONS[state] || "neutral");
      }
      if (changed) playTransition(state);
      if (announce && changed) showCaption(["error", "waiting_user", "paused"].includes(state) ? 4200 : 1700);
      scheduleIdleGesture();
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
      if (inactive) clearTimeout(idleGestureTimer);
      else scheduleIdleGesture();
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
        showCaption(1100);
      } else {
        playExpression("wink", { duration: 560, source: "interaction", announce: false });
        options.onActivate?.();
      }
      event.preventDefault();
      event.stopPropagation();
    }

    function onPointerEnter() {
      if (!pointer && semanticState.state === "idle" && activeExpressionSource !== "agent") {
        playExpression("curious", { duration: 760, source: "interaction", announce: false });
      }
    }

    function onViewportChange() {
      applyPlacement();
    }

    function destroy() {
      destroyed = true;
      clearTimeout(captionTimer);
      clearTimeout(transientTimer);
      clearTimeout(expressionTimer);
      clearTimeout(idleGestureTimer);
      clearTimeout(styleReadyTimer);
      window.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      host.getAnimations?.().forEach((animation) => animation.cancel());
      pet.getAnimations?.().forEach((animation) => animation.cancel());
      cancelExpressionMotion();
      host.remove();
    }

    pet.addEventListener("pointerdown", onPointerDown);
    pet.addEventListener("pointermove", onPointerMove);
    pet.addEventListener("pointerup", onPointerUp);
    pet.addEventListener("pointercancel", onPointerUp);
    pet.addEventListener("pointerenter", onPointerEnter);
    window.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("resize", onViewportChange);

    const controller = {
      setState,
      setInactive,
      setCaptureVisible,
      setInputPassthrough,
      setPlacement,
      setPageZoom,
      playExpression,
      showBubble: showCaption,
      destroy,
      host,
    };
    host.__superwebPetController = controller;
    applyPlacement();
    setInactive(inactive);
    renderState(semanticState, { announce: false });
    return controller;
  }

  return { HOST_ID, EXPRESSIONS, mount, normalizedPlacement, normalizeExpression };
});
