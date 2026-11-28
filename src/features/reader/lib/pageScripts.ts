/**
 * The one script the reader injects into the study page (SPEC §7, .claude/rules/reader.md).
 * It reads nothing from the app and sends one message, `{"type":"content"}`, when the page has
 * painted its first content, so the reader can reveal the page then instead of waiting for
 * `onLoadEnd` (30–60 s, spike 0.7). The page itself is never changed.
 *
 * Android doesn't always run document-start scripts, so the reader injects this at document
 * start, during loading and after load. It guards itself and reports once per page.
 */
export const FIRST_CONTENT_SCRIPT = `
(function () {
  if (window.__grow365Content) return;
  window.__grow365Content = true;
  var sent = false;
  function send() {
    if (sent) return;
    sent = true;
    try { window.ReactNativeWebView.postMessage('{"type":"content"}'); } catch (e) {}
  }
  function painted() {
    try {
      var paints = performance.getEntriesByType('paint');
      for (var i = 0; i < paints.length; i++) {
        if (paints[i].name === 'first-contentful-paint') return true;
      }
    } catch (e) {}
    return false;
  }
  try {
    new PerformanceObserver(function (list) {
      var entries = list.getEntries();
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].name === 'first-contentful-paint') send();
      }
    }).observe({ type: 'paint', buffered: true });
  } catch (e) {}
  var checks = 0;
  var timer = setInterval(function () {
    checks += 1;
    if (painted()) send();
    if (sent || checks > 120) clearInterval(timer);
  }, 250);
})();
true;
`;
