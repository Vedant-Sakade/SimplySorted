// Runs before the page paints so there is no flash of the wrong theme.
(function () {
  var saved;
  try { saved = localStorage.getItem('ss.theme'); } catch (e) {}
  var dark = saved === 'dark' || ((!saved || saved === 'system') && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (/Mac|iPhone|iPad/.test(navigator.platform)) document.documentElement.dataset.mac = '';
})();
