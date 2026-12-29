// custom.js of the demo dashboard
// https://gethomepage.dev/configs/custom-css-js/

// Shows the week number in the browser tab, e.g. "Demo Lab · W51"
(() => {
  const now = new Date();
  const start = new Date(Date.UTC(now.getFullYear(), 0, 1));
  const week = Math.ceil(((now - start) / 86400000 + start.getUTCDay() + 1) / 7);
  document.title = `${document.title} · W${week}`;
})();
