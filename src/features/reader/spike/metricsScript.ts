/**
 * SPIKE 0.7 ONLY. Injected into the study page's main frame at document start. It reads the page's
 * own performance entries and scroll position, and posts the two message shapes that
 * parseReaderMessage() accepts. It sends nothing from the app into the page.
 *
 * Android doesn't always run document-start scripts (seen 2026-11-22), so the screen injects
 * this at document start, during loading and after load. It runs once per page (guard flag).
 *
 * Data used is a lower bound: cross-origin resources report transferSize 0 unless the server
 * allows timing. chrome://inspect gives the real number.
 */
export const METRICS_SCRIPT = `
(function () {
  if (window.__grow365Metrics) return;
  window.__grow365Metrics = true;
  function send(message) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(message)); } catch (e) {}
  }
  var largest = null;
  try {
    new PerformanceObserver(function (list) {
      var entries = list.getEntries();
      if (entries.length) largest = Math.round(entries[entries.length - 1].startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (e) {}
  function report() {
    var first = null, bytes = null, count = null;
    try {
      var paints = performance.getEntriesByType('paint');
      for (var i = 0; i < paints.length; i++) {
        if (paints[i].name === 'first-contentful-paint') first = Math.round(paints[i].startTime);
      }
      var nav = performance.getEntriesByType('navigation')[0];
      var resources = performance.getEntriesByType('resource');
      count = resources.length;
      bytes = (nav && nav.transferSize) || 0;
      for (var j = 0; j < resources.length; j++) bytes += resources[j].transferSize || 0;
      bytes = Math.round(bytes);
    } catch (e) {}
    send({ type: 'metrics', firstContentMs: first, largestContentMs: largest,
           transferBytes: bytes, resourceCount: count });
  }
  setTimeout(report, 1000);
  setTimeout(report, 5000);
  setTimeout(report, 15000);
  setTimeout(report, 30000);
  setTimeout(report, 60000);
  setTimeout(report, 2500);

  var lastDepth = -1, pending = null;
  function onScroll(event) {
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      var target = event.target && event.target.nodeType === 1 ? event.target
        : (document.scrollingElement || document.documentElement);
      var max = target.scrollHeight - target.clientHeight;
      if (max <= 0) return;
      var depth = Math.min(1, Math.max(0, target.scrollTop / max));
      if (Math.abs(depth - lastDepth) >= 0.01) { lastDepth = depth; send({ type: 'scroll', depth: depth }); }
    }, 250);
  }
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
})();
true;
`;

/**
 * SPIKE 0.7 ONLY, static mode, behind the "Scroll fix" switch. Adobe's runtime CSS sets
 * body { touch-action: pinch-zoom }, which turns off finger scrolling when Adobe's own scroller
 * isn't running. This restores normal scrolling. It changes how the page behaves (not what it
 * shows), so using it for real needs the ministry's OK (SPEC §12 Q9).
 */
export const TOUCH_FIX_SCRIPT = `
(function () {
  if (document.getElementById('grow365-touch-fix')) return;
  var style = document.createElement('style');
  style.id = 'grow365-touch-fix';
  style.textContent = 'html, body { touch-action: auto !important; }';
  (document.head || document.documentElement).appendChild(style);
})();
`;
