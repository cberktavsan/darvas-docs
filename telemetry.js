/* Darvas docs latency telemetry. Mintlify loads every .js file in this directory on every page.
   It sends fixed operation names and durations only: never a URL, a page's text, a search or a
   key. It stores nothing on the device and sends no cookie. */
(() => {
  const { userAgent, doNotTrack, globalPrivacyControl, webdriver } = navigator;
  if (location.hostname !== "docs.darvas.app" || webdriver) return;
  if (doNotTrack === "1" || globalPrivacyControl === true) return;
  if (/bot|crawl|spider|headless|lighthouse/i.test(userAgent)) return;

  /* The first match names a control. */
  const CONTROLS = [
    ["copy code", '[data-testid="copy-code-button"]'],
    ["copy page", "#page-context-menu-button"],
    ["page menu", "#page-context-menu"],
    ["search open", '[data-layout-item="search-entry"]'],
    ["search result", '[data-component-part="search-item"], [data-layout-item="search-result"]'],
    ["playground send", '[data-testid="try-it-button"][aria-label="Send"]'],
    ["playground open", '[data-testid="try-it-button"]'],
    ["assistant", '[data-layout-item^="assistant"], [class*="chat-assistant"]'],
    ["feedback", '[data-layout-item="page-feedback"], [data-layout-item="feedback-form"]'],
    ["theme switch", '[data-testid^="mode-switch"], #theme-preference-menu-trigger'],
    ["menu item", '[role="menuitem"]'],
    ["nav link", "a[href]"],
    ["other control", 'button, summary, [role="button"], [role="option"], [role="tab"]'],
  ];
  const ANY_CONTROL = CONTROLS.slice(-3).map(([, selector]) => selector).join();

  let queue = [];
  let timer = 0;
  let visibilityChangedAt = -1;

  const safely = (work) => (argument) => {
    try {
      work(argument);
    } catch {
      /* Telemetry never breaks a page. */
    }
  };
  const flush = () => {
    clearTimeout(timer);
    timer = 0;
    if (queue.length === 0) return;
    const body = JSON.stringify({ samples: queue });
    queue = [];
    /* Not sendBeacon: it always sends cookies, so a browser refuses its cross-origin JSON. */
    fetch("https://darvas.app/api/telemetry/client-latency", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      keepalive: true,
      body,
    }).catch(() => {});
  };
  const record = (name, ms) => {
    if (!(ms >= 0 && ms <= 120000) || queue.length >= 50) return;
    queue.push({ kind: "client.page", operation: `docs ${name}`, outcome: "ok", ms });
    timer ||= setTimeout(safely(flush), 15000);
  };
  /* Two frames later the update is on screen. A span that crossed hidden time measures nothing. */
  const recordPaint = (name, startedAt) =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (visibilityChangedAt < startedAt) record(name, performance.now() - startedAt);
      }),
    );

  const drains = [];
  const observe = (type, each, options) => {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) return false;
    const read = safely((entries) => entries.forEach(each));
    const observer = new PerformanceObserver((list) => read(list.getEntries()));
    observer.observe({ type, buffered: true, ...options });
    drains.push(() => read(observer.takeRecords()));
    return true;
  };

  let lcp = -1;
  let cls = -1;
  let shift = { sum: 0, first: 0, last: 0 };
  const interactions = new Map();
  const watchVitals = () => {
    const [load] = performance.getEntriesByType("navigation");
    const start = load?.activationStart ?? 0;
    const hidden = performance.getEntriesByType("visibility-state").find((e) => e.name === "hidden");
    const hiddenAt = hidden?.startTime ?? (document.hidden ? 0 : Infinity);
    if (load?.responseStart > 0) record("ttfb", Math.max(0, load.responseStart - start));
    observe("paint", ({ name, startTime }) => {
      if (name === "first-contentful-paint" && startTime < hiddenAt) record("fcp", startTime - start);
    });
    observe("largest-contentful-paint", ({ startTime }) => {
      if (startTime < hiddenAt) lcp = startTime - start;
    });
    /* CLS: the worst burst of shifts under 1 s apart and 5 s long. */
    const shifts = observe("layout-shift", ({ hadRecentInput, startTime, value }) => {
      if (hadRecentInput) return;
      const joins = shift.sum > 0 && startTime - shift.last < 1000 && startTime - shift.first < 5000;
      shift = joins
        ? { sum: shift.sum + value, first: shift.first, last: startTime }
        : { sum: value, first: startTime, last: startTime };
      cls = Math.max(cls, shift.sum);
    });
    if (shifts) cls = Math.max(cls, 0);
    const interact = ({ interactionId, duration }) => {
      if (!interactionId) return;
      interactions.set(interactionId, Math.max(interactions.get(interactionId) ?? 0, duration));
    };
    observe("event", interact, { durationThreshold: 40 });
    observe("first-input", interact);
  };
  let reported = false;
  const reportVitals = () => {
    if (reported) return;
    reported = true;
    drains.forEach((drain) => drain());
    record("lcp", lcp);
    record("cls", cls * 1000);
    /* INP: the slowest interaction, without one outlier in every 50. */
    const slowest = [...interactions.values()].sort((a, b) => b - a);
    const count = performance.interactionCount ?? slowest.length;
    record("inp", slowest[Math.min(slowest.length - 1, Math.floor(count / 50))]);
  };

  let path = location.pathname;
  let inputAt = 0;
  const onClick = ({ target, timeStamp }) => {
    inputAt = timeStamp;
    if (!(target instanceof Element) || !target.closest(ANY_CONTROL)) return;
    recordPaint(CONTROLS.find(([, selector]) => target.closest(selector))[0], timeStamp);
  };
  const onKey = ({ key, metaKey, ctrlKey, timeStamp }) => {
    if (key === "Enter") inputAt = timeStamp;
    if (key === "k" && (metaKey || ctrlKey)) recordPaint("search open", timeStamp);
  };
  const onNavigate = () => {
    if (location.pathname === path) return;
    path = location.pathname;
    if (inputAt > 0) recordPaint("route change", inputAt);
    inputAt = 0;
  };
  const onLeave = () => {
    reportVitals();
    flush();
  };

  const listener = { capture: true, passive: true };
  document.addEventListener("click", safely(onClick), listener);
  document.addEventListener("keydown", safely(onKey), listener);
  document.addEventListener(
    "visibilitychange",
    safely(() => {
      visibilityChangedAt = performance.now();
      if (document.hidden) onLeave();
    }),
  );
  addEventListener("popstate", ({ timeStamp }) => (inputAt = timeStamp));
  addEventListener("mintlify:navigate", safely(onNavigate));
  addEventListener("pagehide", safely(onLeave));
  safely(watchVitals)();
})();
