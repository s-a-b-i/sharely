/** @type {import('tailwindcss').Config} */
// Same neubrutalist system as Social Float and Social Download: ink outlines, hard offset shadows, mono labels.
export default {
  content: ['./src/**/*.{html,tsx,ts}'],
  // Website dark mode: <html data-theme="dark">. The extension never sets it.
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        paper: '#fafafa',
        card: '#ffffff',
        ink: '#111111',
        sun: '#FFD84D',
        mint: '#2ED3A0',
        coral: '#FF5A4E',
        violet: '#6C4CF5',
        sky: '#3D8BFF',
        // Website theme tokens (src/web/web.css switches them for dark mode).
        page: 'var(--bg)',
        alt: 'var(--bg-alt)',
        surface: 'var(--surface)',
        line: 'var(--border)',
        'line-strong': 'var(--border-strong)',
        fg: 'var(--text)',
        muted: 'var(--muted)',
        primary: 'var(--primary)',
        'primary-soft': 'var(--primary-soft)',
      },
      backgroundImage: {
        beam: 'linear-gradient(45deg, #FFD84D, #2ED3A0 35%, #3D8BFF 70%, #6C4CF5)',
      },
      boxShadow: {
        brut: '4px 4px 0 0 #111111',
        'brut-sm': '2px 2px 0 0 #111111',
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        // Website only (the extension keeps the system font).
        display: ['"Plus Jakarta Sans Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      keyframes: {
        slide: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(290%)' } },
      },
      animation: { slide: 'slide 1.1s ease-in-out infinite' },
    },
  },
  plugins: [],
};
