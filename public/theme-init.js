// DropKiwi has one light theme. A file, because extension pages may not run inline scripts.
try {
  document.documentElement.dataset.theme = 'light';
  localStorage.removeItem('hopdrop:theme');
} catch (e) {}
