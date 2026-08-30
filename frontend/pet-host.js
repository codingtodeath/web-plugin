((root, factory) => {
  root.SuperWebPetHost = factory(root.SuperWebPetState, root.SuperWebPetBehavior);
})(typeof globalThis !== "undefined" ? globalThis : this, (PetState, PetBehavior) => {
  const HOST_ID = "superweb-pet-host";
  const WIDTH = 118;
  const HEIGHT = 70;
  const EDGE_GAP = 10;
  const DRAG_THRESHOLD = 5;
  const DEFAULT_SCALE = 1.25;
  const MIN_SCALE = 0.75;
  const MAX_SCALE = 1.75;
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
    "love",
    "cheer",
    "wave",
    "hug",
    "pout",
    "angry",
    "cry",
    "panic",
    "smug",
    "confused",
    "proud",
    "sparkly",
    "laugh",
    "nervous",
    "celebrate",
    "peek",
    "dance",
    "apologize",
    "thinking",
    "cat",
    "kiss",
    "relieved",
    "startled",
    "mischievous",
    "drowsy",
    "dizzy",
    "grateful",
  ]);
  const THEMES = new Set(["cream", "cotton", "warm-gray"]);
  const STATE_EXPRESSIONS = {
    idle: "neutral",
    thinking: "curious",
    planning: "thinking",
    acting: "determined",
    compacting: "blink",
    waiting_user: "surprised",
    paused: "sleepy",
    success: "celebrate",
    error: "sad",
    sleeping: "sleepy",
  };
  const ACTION_EXPRESSIONS = {
    click: "curious",
    type: "determined",
    scroll: "surprised",
    navigate: "excited",
    switch_tab: "curious",
    note: "thinking",
    file: "proud",
    expression: "happy",
    observe: "curious",
  };
  const IDLE_CAPTIONS = [
    "在呢。",
    "想看点什么？",
    "我准备好了。",
    "一起逛逛吧。",
    "今天也有精神。",
    "网页里见。",
  ];

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizedPlacement(value) {
    const legacyXRatio = value?.side === "left" ? 0 : 1;
    return {
      xRatio: clamp(
        Number.isFinite(Number(value?.xRatio)) ? Number(value.xRatio) : legacyXRatio,
        0,
        1,
      ),
      yRatio: clamp(
        Number.isFinite(Number(value?.yRatio)) ? Number(value.yRatio) : 1,
        0,
        1,
      ),
    };
  }

  function normalizeScale(value) {
    const scale = Number(value);
    return clamp(Number.isFinite(scale) ? scale : DEFAULT_SCALE, MIN_SCALE, MAX_SCALE);
  }

  function normalizeExpression(value) {
    const normalized = String(value || "").trim().toLowerCase();
    return EXPRESSIONS.has(normalized) ? normalized : "neutral";
  }

  function normalizeTheme(value) {
    const normalized = String(value || "").trim().toLowerCase();
    return THEMES.has(normalized) ? normalized : "cream";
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
    host.dataset.petTheme = normalizeTheme(options.theme);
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
    pet.title = "SuperWeb 机器人：点击打开助手，拖动可自由放置";
    pet.innerHTML = `
      <div class="pet__caption"><span class="pet__label">随时可以开始</span></div>
      <svg class="pet__figure" viewBox="0 0 112 58" aria-hidden="true" focusable="false">
        <defs>
          <filter id="superweb-pet-line-glow" x="-45%" y="-90%" width="190%" height="280%">
            <feGaussianBlur stdDeviation=".7" result="blur" />
            <feFlood class="pet__glow-source" flood-color="#F7F2EA" flood-opacity=".22" result="color" />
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
          <g class="pet__gaze">
            <g class="pet__eyes">
              <g class="pet__eye-cluster pet__eye-cluster--left">
                <rect class="pet__eye pet__eye--normal" x="17" y="21.25" width="19" height="6.5" rx="3.25" />
                <path class="pet__eye pet__eye--closed" d="M17 25 H36" />
                <path class="pet__eye pet__eye--happy" d="M17 27.5 Q26.5 17.5 36 27.5" />
                <path class="pet__eye pet__eye--determined" d="M17 21.5 L36 27.5" />
                <path class="pet__eye pet__eye--cross" d="M20 20 L33 29 M33 20 L20 29" />
                <circle class="pet__eye pet__eye--wide" cx="26.5" cy="24.5" r="5.2" />
                <path class="pet__eye pet__eye--heart" d="M26.5 29 C22 25 18.5 22.5 20.5 19.5 C22 17.2 25 18.2 26.5 20.5 C28 18.2 31 17.2 32.5 19.5 C34.5 22.5 31 25 26.5 29 Z" />
              </g>
              <g class="pet__eye-cluster pet__eye-cluster--right">
                <rect class="pet__eye pet__eye--normal" x="76" y="21.25" width="19" height="6.5" rx="3.25" />
                <path class="pet__eye pet__eye--closed" d="M76 25 H95" />
                <path class="pet__eye pet__eye--happy" d="M76 27.5 Q85.5 17.5 95 27.5" />
                <path class="pet__eye pet__eye--determined" d="M76 27.5 L95 21.5" />
                <path class="pet__eye pet__eye--cross" d="M79 20 L92 29 M92 20 L79 29" />
                <circle class="pet__eye pet__eye--wide" cx="85.5" cy="24.5" r="5.2" />
                <path class="pet__eye pet__eye--heart" d="M85.5 29 C81 25 77.5 22.5 79.5 19.5 C81 17.2 84 18.2 85.5 20.5 C87 18.2 90 17.2 91.5 19.5 C93.5 22.5 90 25 85.5 29 Z" />
              </g>
            </g>
          </g>
          <g class="pet__mouths">
            <path class="pet__mouth pet__mouth--neutral" d="M48 37 Q56 42 64 37" />
            <path class="pet__mouth pet__mouth--happy" d="M45 36 Q56 48 67 36" />
            <path class="pet__mouth pet__mouth--shy" d="M48 39 Q52 35 56 39 Q60 35 64 39" />
            <path class="pet__mouth pet__mouth--small" d="M52 39 Q56 35 60 39 Q56 43 52 39 Z" />
            <path class="pet__mouth pet__mouth--sad" d="M48 42 Q56 34 64 42" />
            <path class="pet__mouth pet__mouth--flat" d="M50 39 H62" />
            <path class="pet__mouth pet__mouth--laugh" d="M45 36 Q56 51 67 36 Q56 43 45 36 Z" />
            <path class="pet__mouth pet__mouth--cat" d="M48 38 Q52 42 56 38 Q60 42 64 38" />
            <path class="pet__mouth pet__mouth--kiss" d="M52 37 L60 41 M60 37 L52 41" />
            <path class="pet__mouth pet__mouth--panic" d="M47 40 Q51 34 55 40 Q59 46 65 38" />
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
          <g class="pet__tears">
            <path d="M23 30 C19 36 20 41 23 42 C26 41 27 36 23 30 Z M89 30 C85 36 86 41 89 42 C92 41 93 36 89 30 Z" />
          </g>
          <g class="pet__sweat">
            <path d="M100 15 C96 21 97 25 100 26 C103 25 104 21 100 15 Z" />
          </g>
          <g class="pet__heart">
            <path d="M56 14 C49 8 43 12 45 17 C47 21 52 24 56 27 C60 24 65 21 67 17 C69 12 63 8 56 14 Z" />
          </g>
          <g class="pet__anger">
            <path d="M96 14 L101 9 M101 14 L106 9 M96 9 L101 14 M101 9 L106 14" />
          </g>
          <g class="pet__sparkles">
            <path d="M9 12 V18 M6 15 H12 M102 34 V42 M98 38 H106" />
          </g>
          <g class="pet__hands">
            <g class="pet__hand pet__hand--left">
              <path d="M15 41 Q6 39 4 30 M7 36 L1 32 M8 32 L3 27 M12 31 L9 25" />
            </g>
            <g class="pet__hand pet__hand--right">
              <path d="M97 41 Q106 39 108 30 M105 36 L111 32 M104 32 L109 27 M100 31 L103 25" />
            </g>
          </g>
          <g class="pet__thought-dots">
            <circle cx="100" cy="13" r="1.2" />
            <circle cx="105" cy="9" r="1.7" />
            <circle cx="111" cy="5" r="2.2" />
          </g>
          <g class="pet__action-symbols">
            <g class="pet__action-symbol pet__action-symbol--click">
              <circle cx="56" cy="8" r="3.3" /><path d="M56 1 V4 M56 12 V15 M49 8 H52 M60 8 H63" />
            </g>
            <g class="pet__action-symbol pet__action-symbol--type">
              <path d="M48 8 H52 M55 8 H59 M62 8 H66" />
            </g>
            <g class="pet__action-symbol pet__action-symbol--scroll">
              <path d="M51 7 L56 12 L61 7 M51 12 L56 17 L61 12" />
            </g>
            <g class="pet__action-symbol pet__action-symbol--navigate">
              <path d="M48 11 H63 M59 7 L63 11 L59 15" />
            </g>
            <g class="pet__action-symbol pet__action-symbol--switch-tab">
              <rect x="49" y="5" width="11" height="8" rx="1" /><rect x="54" y="8" width="11" height="8" rx="1" />
            </g>
            <g class="pet__action-symbol pet__action-symbol--note">
              <path d="M50 14 L61 3 L65 7 L54 18 L49 19 Z" />
            </g>
            <g class="pet__action-symbol pet__action-symbol--file">
              <path d="M50 3 H60 L65 8 V18 H50 Z M60 3 V8 H65" />
            </g>
          </g>
        </g>
      </svg>
      <div class="pet__controls" aria-hidden="true">
        <button class="pet__control" type="button" data-pet-control="smaller" title="缩小颜文字">−</button>
        <button class="pet__control" type="button" data-pet-control="larger" title="放大颜文字">＋</button>
        <button class="pet__control pet__control--hide" type="button" data-pet-control="hide" title="隐藏颜文字">×</button>
      </div>`;
    shadow.append(stylesheet, pet);
    document.documentElement.appendChild(host);

    const face = pet.querySelector(".pet__face");
    const gaze = pet.querySelector(".pet__gaze");
    const eyes = pet.querySelector(".pet__eyes");
    const leftEye = pet.querySelector(".pet__eye-cluster--left");
    const rightEye = pet.querySelector(".pet__eye-cluster--right");
    const label = pet.querySelector(".pet__label");
    let placement = normalizedPlacement(options.placement);
    let petScale = normalizeScale(options.scale);
    let visible = options.visible !== false;
    let pageZoom = clamp(Number(options.pageZoom) || 1, 0.25, 5);
    let semanticState = { state: "idle", action: "observe", epoch: null, revision: 0 };
    let pointer = null;
    let captionTimer = null;
    let transientTimer = null;
    let expressionTimer = null;
    let blinkTimer = null;
    let gazeTimer = null;
    let idleGestureTimer = null;
    let pointerFrame = null;
    let pendingPointerPoint = null;
    let expressionLockUntil = 0;
    let activeExpressionSource = "";
    let lastInteractionAt = Date.now();
    let lastPointerMoveAt = 0;
    let successStreak = 0;
    let errorStreak = 0;
    const recentGestures = [];
    const styleReadyTimer = setTimeout(revealHost, 800);
    let terminalHoldUntil = 0;
    let queuedState = null;
    let destroyed = false;
    let inactive = document.visibilityState !== "visible";

    function positionForPlacement() {
      const viewport = viewportSize(pageZoom);
      const scaledWidth = WIDTH * petScale;
      const scaledHeight = HEIGHT * petScale;
      const availableX = Math.max(0, viewport.width - scaledWidth - EDGE_GAP * 2);
      const availableY = Math.max(0, viewport.height - scaledHeight - EDGE_GAP * 2);
      return {
        left: EDGE_GAP + availableX * placement.xRatio,
        top: EDGE_GAP + availableY * placement.yRatio,
      };
    }

    function applyPlacement({ animate = false } = {}) {
      if (destroyed) return;
      host.style.zoom = String(1 / pageZoom);
      host.style.width = `${WIDTH * petScale}px`;
      host.style.height = `${HEIGHT * petScale}px`;
      host.style.display = visible ? "block" : "none";
      host.dataset.captionAlign = placement.xRatio < 0.24
        ? "start"
        : placement.xRatio > 0.76 ? "end" : "center";
      pet.style.zoom = String(petScale);
      const target = positionForPlacement();
      const from = {
        left: Number.parseFloat(host.style.left) || target.left,
        top: Number.parseFloat(host.style.top) || target.top,
      };
      host.style.left = `${target.left}px`;
      host.style.top = `${target.top}px`;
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

    function randomIdleCaption() {
      return IDLE_CAPTIONS[Math.floor(Math.random() * IDLE_CAPTIONS.length)];
    }

    function expressionForState(state, action) {
      const normalizedState = PetState.normalizeState(state);
      if (normalizedState === "acting") {
        return ACTION_EXPRESSIONS[PetState.normalizeAction(action)] || "determined";
      }
      return STATE_EXPRESSIONS[normalizedState] || "neutral";
    }

    function baseExpression() {
      return expressionForState(semanticState.state, semanticState.action);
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

    function cancelMicroMotion() {
      [pet, face, gaze, eyes, leftEye, rightEye].forEach((element) => {
        element?.getAnimations?.()
          .filter((animation) => animation.id?.startsWith("superweb-pet-micro"))
          .forEach((animation) => animation.cancel());
      });
    }

    function animatePart(element, frames, timing, suffix, kind = "expression") {
      if (
        inactive
        || matchMedia("(prefers-reduced-motion: reduce)").matches
        || typeof element?.animate !== "function"
      ) return null;
      const animation = element.animate(frames, timing);
      animation.id = `superweb-pet-${kind}-${suffix}`;
      return animation;
    }

    function playExpressionMotion(expression, duration, settings = {}) {
      cancelMicroMotion();
      cancelExpressionMotion();
      if (expression === "blink") {
        const frames = settings.doubleBlink
          ? [
            { transform: "scaleY(1)", offset: 0 },
            { transform: "scaleY(.08)", offset: .18 },
            { transform: "scaleY(1)", offset: .38 },
            { transform: "scaleY(1)", offset: .53 },
            { transform: "scaleY(.08)", offset: .72 },
            { transform: "scaleY(1)", offset: 1 },
          ]
          : [
            { transform: "scaleY(1)", offset: 0 },
            { transform: "scaleY(.72)", offset: .18 },
            { transform: "scaleY(.08)", offset: .42 },
            { transform: "scaleY(.08)", offset: .58 },
            { transform: "scaleY(.66)", offset: .82 },
            { transform: "scaleY(1)", offset: 1 },
          ];
        animatePart(
          eyes,
          frames,
          { duration: Math.min(duration, settings.doubleBlink ? 520 : 240), easing: "linear" },
          settings.doubleBlink ? "double-blink" : "blink",
        );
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
      if (["happy", "excited", "cheer", "laugh", "celebrate", "dance", "grateful", "relieved"].includes(expression)) {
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
      if (["panic", "nervous", "angry"].includes(expression)) {
        animatePart(face, [
          { transform: "translateX(0)", offset: 0 },
          { transform: "translateX(-2px) rotate(-1deg)", offset: .16 },
          { transform: "translateX(2px) rotate(1deg)", offset: .32 },
          { transform: "translateX(-1.5px) rotate(-.8deg)", offset: .48 },
          { transform: "translateX(1.5px) rotate(.8deg)", offset: .64 },
          { transform: "translateX(-.6px)", offset: .82 },
          { transform: "translateX(0)", offset: 1 },
        ], { duration: Math.min(duration, 680), easing: "linear" }, "nervous");
        return;
      }
      if (expression === "startled") {
        animatePart(eyes, [
          { transform: "scale(1)" },
          { transform: "scale(1.16,1.45)", offset: .22 },
          { transform: "scale(1.16,1.45)", offset: .48 },
          { transform: "scale(1)" },
        ], { duration: Math.min(duration, 720), easing: "cubic-bezier(.2,.9,.25,1)" }, "startled-eyes");
        animatePart(face, [
          { transform: "translateY(0)" },
          { transform: "translateY(-3px)", offset: .22 },
          { transform: "translateY(0)" },
        ], { duration: Math.min(duration, 720), easing: "cubic-bezier(.2,.9,.25,1)" }, "startled-face");
        return;
      }
      if (expression === "dizzy") {
        animatePart(face, [
          { transform: "translateX(0) rotate(0)" },
          { transform: "translateX(-2px) rotate(-2deg)", offset: .2 },
          { transform: "translateX(2px) rotate(2deg)", offset: .4 },
          { transform: "translateX(-1.5px) rotate(-1deg)", offset: .6 },
          { transform: "translateX(1px) rotate(1deg)", offset: .8 },
          { transform: "translateX(0) rotate(0)" },
        ], { duration: Math.min(duration, 920), easing: "ease-in-out" }, "dizzy");
        return;
      }
      animatePart(face, [
        { transform: "translateY(0)", offset: 0 },
        { transform: "translateY(-1.5px)", offset: .38 },
        { transform: "translateY(-1.5px)", offset: .62 },
        { transform: "translateY(0)", offset: 1 },
      ], { duration: Math.min(duration, 720), easing: "ease-in-out" }, "soft");
    }

    function rememberGesture(name) {
      recentGestures.push(name);
      if (recentGestures.length > 4) recentGestures.splice(0, recentGestures.length - 4);
    }

    function runMicroGesture(name) {
      if (
        destroyed
        || inactive
        || Date.now() < expressionLockUntil
        || !PetBehavior?.MICRO_GESTURES?.has(name)
      ) return false;
      cancelMicroMotion();
      rememberGesture(name);
      const micro = (element, frames, timing, suffix) => (
        animatePart(element, frames, timing, suffix, "micro")
      );
      const blinkFrames = [
        { transform: "scaleY(1)", offset: 0 },
        { transform: "scaleY(.08) translateY(1.5px)", offset: .38 },
        { transform: "scaleY(.08) translateY(1.5px)", offset: .58 },
        { transform: "scaleY(1)", offset: 1 },
      ];
      const direction = {
        "glance-left": [-2.4, 0],
        "glance-right": [2.4, 0],
        "glance-up": [0, -1.45],
        "glance-down": [0, 1.45],
      }[name];

      if (name === "blink" || name === "slow-blink") {
        micro(eyes, blinkFrames, {
          duration: name === "slow-blink" ? 680 : 230,
          easing: name === "slow-blink" ? "ease-in-out" : "linear",
        }, name);
      } else if (name === "double-blink") {
        micro(eyes, [
          { transform: "scaleY(1)", offset: 0 },
          { transform: "scaleY(.08)", offset: .16 },
          { transform: "scaleY(1)", offset: .34 },
          { transform: "scaleY(1)", offset: .52 },
          { transform: "scaleY(.08)", offset: .7 },
          { transform: "scaleY(1)", offset: 1 },
        ], { duration: 520, easing: "linear" }, name);
      } else if (name === "stagger-blink") {
        micro(leftEye, blinkFrames, { duration: 360, easing: "linear" }, `${name}-left`);
        micro(rightEye, blinkFrames, { duration: 360, delay: 105, easing: "linear" }, `${name}-right`);
      } else if (direction) {
        const [x, y] = direction;
        micro(gaze, [
          { transform: "translate3d(0,0,0)", offset: 0 },
          { transform: `translate3d(${x}px,${y}px,0)`, offset: .28 },
          { transform: `translate3d(${x}px,${y}px,0)`, offset: .72 },
          { transform: "translate3d(0,0,0)", offset: 1 },
        ], { duration: 1050, easing: "cubic-bezier(.2,.7,.2,1)" }, name);
      } else if (name === "scan") {
        micro(gaze, [
          { transform: "translate3d(0,0,0)", offset: 0 },
          { transform: "translate3d(-2.5px,-.2px,0)", offset: .22 },
          { transform: "translate3d(-2.5px,-.2px,0)", offset: .38 },
          { transform: "translate3d(2.5px,.25px,0)", offset: .62 },
          { transform: "translate3d(2.5px,.25px,0)", offset: .78 },
          { transform: "translate3d(0,0,0)", offset: 1 },
        ], { duration: 1450, easing: "ease-in-out" }, name);
      } else if (name === "nod") {
        micro(face, [
          { transform: "translateY(0) rotate(0)" },
          { transform: "translateY(1.8px) rotate(.5deg)", offset: .32 },
          { transform: "translateY(-.6px) rotate(-.3deg)", offset: .58 },
          { transform: "translateY(0) rotate(0)" },
        ], { duration: 720, easing: "ease-in-out" }, name);
      } else if (name === "tilt-left" || name === "tilt-right") {
        const angle = name === "tilt-left" ? -3.2 : 3.2;
        micro(face, [
          { transform: "rotate(0) translateY(0)" },
          { transform: `rotate(${angle}deg) translateY(-.7px)`, offset: .28 },
          { transform: `rotate(${angle}deg) translateY(-.7px)`, offset: .72 },
          { transform: "rotate(0) translateY(0)" },
        ], { duration: 1250, easing: "ease-in-out" }, name);
      } else if (name === "breathe") {
        micro(face, [
          { transform: "scale(1) translateY(0)" },
          { transform: "scale(1.018,.975) translateY(.6px)", offset: .5 },
          { transform: "scale(1) translateY(0)" },
        ], { duration: 1550, easing: "ease-in-out" }, name);
      } else if (name === "squish") {
        micro(pet, [
          { transform: "scale(1)" },
          { transform: "scale(1.07,.88)", offset: .28 },
          { transform: "scale(.97,1.055)", offset: .58 },
          { transform: "scale(1)" },
        ], { duration: 390, easing: "cubic-bezier(.2,.9,.25,1.25)" }, name);
      } else if (name === "peek") {
        micro(gaze, [
          { transform: "translateX(0)" },
          { transform: "translateX(-2.7px)", offset: .3 },
          { transform: "translateX(-2.7px)", offset: .7 },
          { transform: "translateX(0)" },
        ], { duration: 1250, easing: "ease-in-out" }, `${name}-gaze`);
        micro(face, [
          { transform: "translateX(0) rotate(0)" },
          { transform: "translateX(-1px) rotate(-1.8deg)", offset: .3 },
          { transform: "translateX(-1px) rotate(-1.8deg)", offset: .7 },
          { transform: "translateX(0) rotate(0)" },
        ], { duration: 1250, easing: "ease-in-out" }, `${name}-face`);
      } else if (name === "drowse") {
        micro(eyes, [
          { transform: "scaleY(1)" },
          { transform: "scaleY(.34) translateY(1px)", offset: .35 },
          { transform: "scaleY(.16) translateY(1.7px)", offset: .68 },
          { transform: "scaleY(1)" },
        ], { duration: 1850, easing: "ease-in-out" }, `${name}-eyes`);
        micro(face, [
          { transform: "translateY(0) rotate(0)" },
          { transform: "translateY(1.8px) rotate(1.2deg)", offset: .66 },
          { transform: "translateY(0) rotate(0)" },
        ], { duration: 1850, easing: "ease-in-out" }, `${name}-face`);
      } else if (name === "startle") {
        micro(eyes, [
          { transform: "scale(1)" },
          { transform: "scale(1.16,1.45)", offset: .22 },
          { transform: "scale(1.16,1.45)", offset: .48 },
          { transform: "scale(1)" },
        ], { duration: 720, easing: "cubic-bezier(.2,.9,.25,1)" }, `${name}-eyes`);
        micro(face, [
          { transform: "translateY(0)" },
          { transform: "translateY(-3px)", offset: .22 },
          { transform: "translateY(0)" },
        ], { duration: 720, easing: "cubic-bezier(.2,.9,.25,1)" }, `${name}-face`);
      } else if (name === "sigh" || name === "comfort") {
        micro(eyes, blinkFrames, { duration: 780, easing: "ease-in-out" }, `${name}-eyes`);
        micro(face, [
          { transform: "translateY(0) scale(1)" },
          { transform: "translateY(1.3px) scale(.985,1.02)", offset: .48 },
          { transform: "translateY(0) scale(1)" },
        ], { duration: name === "comfort" ? 1500 : 1250, easing: "ease-in-out" }, `${name}-face`);
      } else if (name === "proud-bob") {
        micro(face, [
          { transform: "translateY(0) rotate(0)" },
          { transform: "translateY(-2.7px) rotate(-1deg)", offset: .28 },
          { transform: "translateY(-1px) rotate(1deg)", offset: .52 },
          { transform: "translateY(-2px) rotate(-.5deg)", offset: .72 },
          { transform: "translateY(0) rotate(0)" },
        ], { duration: 1050, easing: "cubic-bezier(.2,.8,.2,1)" }, name);
      }
      return true;
    }

    function clearBehaviorTimers() {
      clearTimeout(blinkTimer);
      clearTimeout(gazeTimer);
      clearTimeout(idleGestureTimer);
    }

    function behaviorReady() {
      return !destroyed && !inactive && Date.now() >= expressionLockUntil;
    }

    function scheduleBlink() {
      clearTimeout(blinkTimer);
      if (!behaviorReady()) return;
      blinkTimer = setTimeout(() => {
        if (behaviorReady()) {
          const roll = Math.random();
          runMicroGesture(roll < 0.3 ? "double-blink" : roll < 0.4 ? "stagger-blink" : "blink");
        }
        scheduleBlink();
      }, PetBehavior?.nextDelay?.("blink") || 3800);
    }

    function scheduleGaze() {
      clearTimeout(gazeTimer);
      if (!behaviorReady()) return;
      gazeTimer = setTimeout(() => {
        if (behaviorReady() && Date.now() - lastPointerMoveAt > 3600) {
          gaze.style.transform = "translate3d(0,0,0)";
          const directions = ["glance-left", "glance-right", "glance-up", "glance-down"];
          runMicroGesture(directions[Math.floor(Math.random() * directions.length)]);
        }
        scheduleGaze();
      }, PetBehavior?.nextDelay?.("gaze") || 4200);
    }

    function scheduleIdleGesture() {
      clearTimeout(idleGestureTimer);
      if (!behaviorReady()) return;
      const kind = semanticState.state === "idle" ? "idle" : "active";
      const delay = PetBehavior?.nextDelay?.(kind) || (kind === "idle" ? 9200 : 6800);
      idleGestureTimer = setTimeout(() => {
        if (!behaviorReady()) return;
        const gesture = semanticState.state === "idle"
          ? PetBehavior?.pickIdleGesture?.({
            idleMs: Date.now() - lastInteractionAt,
            successStreak,
            errorStreak,
            recent: recentGestures,
          })
          : PetBehavior?.pickStateGesture?.(semanticState.state, semanticState.action);
        runMicroGesture(gesture || "breathe");
        if (semanticState.state === "idle" && Math.random() < 0.2) {
          label.textContent = randomIdleCaption();
          showCaption(1250);
        }
        scheduleIdleGesture();
      }, delay);
    }

    function scheduleBehavior() {
      clearBehaviorTimers();
      if (!behaviorReady()) return;
      scheduleBlink();
      scheduleGaze();
      scheduleIdleGesture();
    }

    function playExpression(expression, settings = {}) {
      const normalized = normalizeExpression(expression);
      const duration = clamp(Number(settings.duration) || 1200, 180, 5000);
      clearTimeout(expressionTimer);
      clearBehaviorTimers();
      activeExpressionSource = String(settings.source || "interaction");
      expressionLockUntil = Date.now() + duration;
      if (settings.label) label.textContent = String(settings.label).slice(0, 40);
      applyExpression(normalized);
      playExpressionMotion(normalized, duration, settings);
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
        scheduleBehavior();
      }, duration);
      return true;
    }

    function clearExpressionOverride() {
      clearTimeout(expressionTimer);
      expressionLockUntil = 0;
      activeExpressionSource = "";
      cancelMicroMotion();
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
      if (state !== "idle") gaze.style.transform = "translate3d(0,0,0)";
      pet.querySelector(".pet__label").textContent = PetState.stateLabel(state, action, next?.message);
      if (["error", "waiting_user", "paused", "success", "sleeping"].includes(state)) {
        clearExpressionOverride();
      } else if (Date.now() >= expressionLockUntil) {
        applyExpression(expressionForState(state, action));
      }
      if (changed) playTransition(state);
      if (announce && changed) showCaption(["error", "waiting_user", "paused"].includes(state) ? 4200 : 1700);
      scheduleBehavior();
    }

    function setState(next = {}) {
      if (!PetState.acceptsRevision(semanticState, next)) return false;
      const incomingState = PetState.normalizeState(next.state);
      if (Date.now() < terminalHoldUntil && incomingState === "idle") {
        queuedState = next;
        return true;
      }
      clearTimeout(transientTimer);
      if (incomingState !== semanticState.state) {
        lastInteractionAt = Date.now();
        if (incomingState === "success") {
          successStreak += 1;
          errorStreak = 0;
        } else if (incomingState === "error") {
          errorStreak += 1;
          successStreak = 0;
        }
      }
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
      if (inactive) {
        clearBehaviorTimers();
        cancelMicroMotion();
      } else {
        scheduleBehavior();
      }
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

    function setScale(value, settings = {}) {
      petScale = normalizeScale(value);
      applyPlacement(settings);
    }

    function setVisible(value) {
      visible = value !== false;
      applyPlacement();
    }

    function setPageZoom(value) {
      pageZoom = clamp(Number(value) || 1, 0.25, 5);
      applyPlacement();
    }

    function setTheme(value) {
      host.dataset.petTheme = normalizeTheme(value);
    }

    function onPointerDown(event) {
      if (event.button !== 0) return;
      if (event.target.closest?.(".pet__controls")) return;
      pointer = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        hostLeft: Number.parseFloat(host.style.left) || 0,
        hostTop: Number.parseFloat(host.style.top) || 0,
        dragged: false,
      };
      lastInteractionAt = Date.now();
      runMicroGesture("squish");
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
      const scaledWidth = WIDTH * petScale;
      const scaledHeight = HEIGHT * petScale;
      const maxLeft = Math.max(EDGE_GAP, viewport.width - scaledWidth - EDGE_GAP);
      const maxTop = Math.max(EDGE_GAP, viewport.height - scaledHeight - EDGE_GAP);
      host.style.left = `${clamp(pointer.hostLeft + dx, EDGE_GAP, maxLeft)}px`;
      host.style.top = `${clamp(pointer.hostTop + dy, EDGE_GAP, maxTop)}px`;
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
        const availableX = Math.max(1, viewport.width - WIDTH * petScale - EDGE_GAP * 2);
        const availableY = Math.max(1, viewport.height - HEIGHT * petScale - EDGE_GAP * 2);
        placement = normalizedPlacement({
          xRatio: (left - EDGE_GAP) / availableX,
          yRatio: (top - EDGE_GAP) / availableY,
        });
        options.onPlacementChange?.(placement);
        label.textContent = "停在这里。";
        showCaption(1100);
      } else {
        playExpression("wink", { duration: 620, source: "interaction", announce: false });
        options.onActivate?.();
      }
      event.preventDefault();
      event.stopPropagation();
    }

    function onPointerEnter() {
      if (!pointer && semanticState.state === "idle" && activeExpressionSource !== "agent") {
        lastInteractionAt = Date.now();
        label.textContent = randomIdleCaption();
        runMicroGesture(Math.random() < 0.5 ? "tilt-right" : "peek");
      }
    }

    function applyPointerGaze() {
      pointerFrame = null;
      if (
        !pendingPointerPoint
        || pointer
        || inactive
        || semanticState.state !== "idle"
        || Date.now() < expressionLockUntil
      ) return;
      const point = pendingPointerPoint;
      pendingPointerPoint = null;
      const offset = PetBehavior?.gazeFromPointer?.(pet.getBoundingClientRect(), point);
      if (!offset) return;
      gaze.style.transform = `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`;
    }

    function onDocumentPointerMove(event) {
      if (event.pointerType === "touch" || pointer || inactive) return;
      lastPointerMoveAt = Date.now();
      pendingPointerPoint = { clientX: event.clientX, clientY: event.clientY };
      if (pointerFrame == null) pointerFrame = requestAnimationFrame(applyPointerGaze);
    }

    function onControlClick(event) {
      const control = event.target.closest?.("[data-pet-control]")?.dataset.petControl;
      if (!control) return;
      if (control === "hide") {
        setVisible(false);
        options.onVisibilityChange?.(false);
      } else {
        const nextScale = normalizeScale(petScale + (control === "larger" ? 0.1 : -0.1));
        setScale(nextScale);
        options.onScaleChange?.(nextScale);
      }
      event.preventDefault();
      event.stopPropagation();
    }

    function onViewportChange() {
      applyPlacement();
    }

    function destroy() {
      destroyed = true;
      clearTimeout(captionTimer);
      clearTimeout(transientTimer);
      clearTimeout(expressionTimer);
      clearBehaviorTimers();
      clearTimeout(styleReadyTimer);
      if (pointerFrame != null) cancelAnimationFrame(pointerFrame);
      window.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      document.removeEventListener("pointermove", onDocumentPointerMove);
      host.getAnimations?.().forEach((animation) => animation.cancel());
      pet.getAnimations?.().forEach((animation) => animation.cancel());
      cancelMicroMotion();
      cancelExpressionMotion();
      host.remove();
    }

    pet.addEventListener("pointerdown", onPointerDown);
    pet.addEventListener("pointermove", onPointerMove);
    pet.addEventListener("pointerup", onPointerUp);
    pet.addEventListener("pointercancel", onPointerUp);
    pet.addEventListener("pointerenter", onPointerEnter);
    pet.querySelector(".pet__controls")?.addEventListener("click", onControlClick);
    document.addEventListener("pointermove", onDocumentPointerMove, { passive: true });
    window.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("resize", onViewportChange);

    const controller = {
      setState,
      setInactive,
      setCaptureVisible,
      setInputPassthrough,
      setPlacement,
      setScale,
      setVisible,
      setPageZoom,
      setTheme,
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

  return { HOST_ID, EXPRESSIONS, THEMES, mount, normalizedPlacement, normalizeExpression, normalizeTheme };
});
