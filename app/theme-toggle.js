'use client';

import { useEffect, useState } from 'react';

export default function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.dataset.theme === 'dark');

    function syncTheme(event) {
      if (event.key !== 'theme' && event.key !== null) return;
      const isDark = event.key === 'theme' && event.newValue === 'dark';
      document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
      setDark(isDark);
    }

    window.addEventListener('storage', syncTheme);
    return () => window.removeEventListener('storage', syncTheme);
  }, []);

  function toggleTheme() {
    const isDark = !dark;
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    setDark(isDark);
    try {
      localStorage.setItem('theme', isDark ? 'dark' : 'light');
    } catch (error) {
      console.warn('Could not save theme preference:', error);
    }
  }

  return (
    <button className="theme-toggle" type="button" onClick={toggleTheme}>
      {dark ? 'Light Theme' : 'Dark Theme'}
    </button>
  );
}
