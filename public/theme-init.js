try {
  const storedTheme = localStorage.getItem('papertrail-theme');
  if (storedTheme === 'dark' || storedTheme === 'light') {
    document.documentElement.dataset.theme = storedTheme;
  }
} catch {
  document.documentElement.dataset.theme = 'light';
}
