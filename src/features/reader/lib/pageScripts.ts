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

/** How long the page waits for a second tap before a single tap counts (a double tap zooms). */
export const TAP_SETTLE_MS = 260;

/**
 * Tells the app when the reader taps the page itself (2026-12-04, the human's request): the app
 * slides its header and reading bar away for a full-screen read, and back on the next tap. It only
 * listens (passive listeners, nothing on the page changes) and sends one message,
 * `{"type":"tap"}`. Not a tap: a drag or scroll, a long press, a touch with two fingers, a touch on
 * a link, button or form field (the page's own controls keep working), selecting text, or a double
 * tap (which zooms). Guards itself like FIRST_CONTENT_SCRIPT, so it can be injected more than once.
 */
export const TAP_SCRIPT = `
(function () {
  if (window.__grow365Tap) return;
  window.__grow365Tap = true;
  var INTERACTIVE = 'a,button,input,select,textarea,label,summary,video,audio,iframe,' +
    '[role="button"],[role="link"],[role="tab"],[role="checkbox"],[contenteditable="true"]';
  var start = null;
  var pending = null;
  function interactive(el) {
    try { return !!(el && el.closest && el.closest(INTERACTIVE)); } catch (e) { return false; }
  }
  function selecting() {
    try { return !!(window.getSelection && String(window.getSelection())); } catch (e) { return false; }
  }
  var opts = { capture: true, passive: true };
  window.addEventListener('touchstart', function (e) {
    if (!e.touches || e.touches.length !== 1) { start = null; return; }
    var t = e.touches[0];
    start = { x: t.clientX, y: t.clientY, at: Date.now(), sx: window.scrollX, sy: window.scrollY };
  }, opts);
  window.addEventListener('touchmove', function (e) {
    if (!start || !e.touches || !e.touches[0]) return;
    var t = e.touches[0];
    if (Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10) start = null;
  }, opts);
  window.addEventListener('touchcancel', function () { start = null; }, opts);
  window.addEventListener('touchend', function (e) {
    var s = start;
    start = null;
    if (!s || (e.touches && e.touches.length > 0)) return;
    if (Date.now() - s.at > 350) return;
    if (window.scrollX !== s.sx || window.scrollY !== s.sy) return;
    if (interactive(e.target) || selecting()) return;
    if (pending) { clearTimeout(pending); pending = null; return; }
    pending = setTimeout(function () {
      pending = null;
      try { window.ReactNativeWebView.postMessage('{"type":"tap"}'); } catch (err) {}
    }, ${TAP_SETTLE_MS});
  }, opts);
})();
true;
`;

/** How long after a scroll the page checks which section is on screen (a light throttle). */
export const SECTION_CHECK_MS = 120;

/**
 * Tells the app whether the study's Practice section is on screen (6.1f "I did it"): the bar's
 * "I did it" button wakes only there. The study template's sections are `<h2>` headings (PRAY,
 * Read, Process, Peek, Practice, Ponder).
 *
 * The section is the largest box around the Practice heading that holds no other `<h2>`. In
 * Adobe's page mode (checked on the emulator, 2026-12-13) that is the section's card, which the
 * page moves with transforms inside its own panels: the window never scrolls, and the headings
 * aren't in document order on screen. A page without such a box (headings side by side) runs the
 * section from its heading to the next `<h2>`, or to the end of the page. It counts as on screen
 * while it is shown (not `visibility: hidden`), its heading has come above the bottom fifth of the
 * viewport (clear of the reading bar; a card's photo above its heading doesn't count) and the
 * section hasn't yet gone above the top 15% (its last lines are still there to read).
 *
 * Read-only: it listens passively to scrolls of any element (capture), checks every 750 ms for
 * cards moving without a scroll event (page mode animates them; images load), and sends
 * `{"type":"section","practice":true|false}` only when that changes. A study without a Practice
 * heading sends false once. Guards itself like the others.
 */
export const SECTION_SCRIPT = `
(function () {
  if (window.__grow365Section) return;
  window.__grow365Section = true;
  var last = null;
  var pending = null;
  function isPractice(el) {
    var text = String((el && el.textContent) || '').replace(/\\s+/g, ' ').trim().toLowerCase();
    return text === 'practice' || text === 'practise';
  }
  function sectionBox(heading) {
    var box = heading;
    while (box.parentElement && box.parentElement.querySelectorAll('h2').length === 1) {
      box = box.parentElement;
    }
    return box;
  }
  function shown(el) {
    try { return !window.getComputedStyle || window.getComputedStyle(el).visibility !== 'hidden'; }
    catch (e) { return true; }
  }
  function practiceOnScreen() {
    var headings = document.querySelectorAll('h2');
    var height = window.innerHeight || 0;
    if (!height) return false;
    for (var i = 0; i < headings.length; i++) {
      if (!isPractice(headings[i])) continue;
      var box = sectionBox(headings[i]);
      if (!shown(box)) continue;
      var top = headings[i].getBoundingClientRect().top;
      var end = box.getBoundingClientRect().bottom;
      if (box === headings[i]) {
        end = i + 1 < headings.length ? headings[i + 1].getBoundingClientRect().top : Infinity;
      }
      if (top < height * 0.8 && end > height * 0.15) return true;
    }
    return false;
  }
  function check() {
    pending = null;
    var now;
    try { now = practiceOnScreen(); } catch (e) { now = false; }
    if (now === last) return;
    last = now;
    try {
      window.ReactNativeWebView.postMessage('{"type":"section","practice":' + now + '}');
    } catch (e) {}
  }
  function soon() {
    if (pending === null) pending = setTimeout(check, ${SECTION_CHECK_MS});
  }
  var opts = { capture: true, passive: true };
  document.addEventListener('scroll', soon, opts);
  window.addEventListener('resize', soon, opts);
  setInterval(soon, 750);
  soon();
})();
true;
`;

/** Everything the reader injects, at each of its injection points. */
export const READER_SCRIPTS = FIRST_CONTENT_SCRIPT + TAP_SCRIPT + SECTION_SCRIPT;
