/** Colors come from CSS variables (src/styles/tokens.css) and follow the theme. */
const ch = (v) => `rgb(var(${v}) / <alpha-value>)`;
const scale = (name, shades) => Object.fromEntries(shades.map((s) => [s, ch(`--c-${name}-${s}`)]));

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // scales that the existing code uses via Tailwind classes
        slate: scale('slate', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        sky: scale('sky', [300, 400, 500, 600, 700, 900, 950]),
        rose: scale('rose', [300, 400, 900, 950]),
        emerald: scale('emerald', [400]),
        amber: scale('amber', [300, 400, 500]),
        // roles for new components
        bg: ch('--bg'),
        surface: ch('--surface'),
        sunken: ch('--sunken'),
        line: ch('--line'),
        'line-soft': ch('--line-soft'),
        fg: ch('--fg'),
        'fg-2': ch('--fg-2'),
        muted: ch('--muted'),
        faint: ch('--faint'),
        accent: ch('--accent'),
        'accent-strong': ch('--accent-strong'),
        'on-accent': ch('--on-accent'),
        danger: ch('--danger'),
        success: ch('--success'),
        warn: ch('--warn'),
      },
      // minimum size 13 px (at 16 px root font size); everything in rem so that scaling takes effect
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.25rem' }],
        sm: ['0.875rem', { lineHeight: '1.375rem' }],
        base: ['1rem', { lineHeight: '1.5rem' }],
        lg: ['1.125rem', { lineHeight: '1.65rem' }],
        xl: ['1.25rem', { lineHeight: '1.75rem' }],
      },
      fontFamily: {
        sans: ['"Fira Sans"', 'ui-sans-serif', 'system-ui', '"Segoe UI"', 'sans-serif'],
        mono: ['"Fira Code"', 'ui-monospace', 'SFMono-Regular', 'Consolas', 'monospace'],
      },
      boxShadow: { pop: 'var(--shadow-pop)' },
    },
  },
  plugins: [],
};
