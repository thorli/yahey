/* Set theme and size before the first paint so that nothing flashes (same logic as src/theme.ts).
   Own file instead of an inline script, because the server's Content-Security-Policy only allows scripts from its own origin. */
(function () {
  try {
    var d = document.documentElement, t = localStorage.getItem('hpe:theme') || 'system', s = localStorage.getItem('hpe:scale');
    if (t === 'system') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    d.dataset.theme = t === 'light' ? 'light' : 'dark';
    var o = localStorage.getItem('hpe:tone');
    if (o === 'paper' || o === 'sage') d.dataset.tone = o;
    if (s === 'small' || s === 'large') d.dataset.scale = s;
  } catch (e) {}
})();
