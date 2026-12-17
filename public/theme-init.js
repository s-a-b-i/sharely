// Applies the saved (or system) light/dark theme before the page paints. A file, because extension pages may not
// run inline scripts.
try {
  var t = localStorage.getItem('hopdrop:theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = t;
} catch (e) {}
