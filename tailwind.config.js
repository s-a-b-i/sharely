/** @type {import('tailwindcss').Config} */
// Theme colours are CSS variables (light/dark in src/ui/theme.css). color-mix keeps Tailwind's opacity modifiers
// (bg-page/75, border-fg/80) working with them; without a modifier the alpha is 1.
const mix = (v) => `color-mix(in srgb, var(${v}) calc(<alpha-value> * 100%), transparent)`;
// DropKiwi design tokens: Geist type, neutral greys, one violet accent (colours live in src/ui/theme.css).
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
        page: mix('--bg'),
        alt: mix('--bg-alt'),
        surface: mix('--surface'),
        line: mix('--border'),
        'line-strong': mix('--border-strong'),
        fg: mix('--text'),
        muted: mix('--muted'),
        primary: mix('--primary'),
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
        sans: ['"Geist Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        display: ['"Geist Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"Geist Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      // Geist reads heavy at 700-800: the whole UI's "bold" and "extrabold" sit a step lighter for a calmer, premium feel.
      fontWeight: { bold: '620', extrabold: '660' },
      keyframes: {
        slide: { '0%': { transform: 'translateX(-100%)' }, '100%': { transform: 'translateX(290%)' } },
      },
      animation: { slide: 'slide 1.1s ease-in-out infinite' },
    },
  },
  plugins: [],
};
