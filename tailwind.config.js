/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        radar: {
          950: '#030a07',
          900: '#06130d',
          800: '#0a1f16',
          700: '#10321f',
          600: '#17502f',
          500: '#22c55e',
          400: '#4ade80',
          300: '#86efac',
        },
        alert: { 500: '#ef4444', 400: '#f87171' },
        amber: { 400: '#fbbf24' },
      },
      fontFamily: {
        mono: ['"Share Tech Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      keyframes: {
        sweep: { to: { transform: 'rotate(360deg)' } },
        blink: { '50%': { opacity: '0.25' } },
        flash: { '0%': { opacity: '1' }, '100%': { opacity: '0' } },
        explode: { '0%': { transform: 'scale(0.2)', opacity: '1' }, '100%': { transform: 'scale(2.4)', opacity: '0' } },
        ripple: { '0%': { transform: 'scale(0.3)', opacity: '0.9' }, '100%': { transform: 'scale(2)', opacity: '0' } },
        pop: { '0%': { transform: 'scale(0.4)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
      },
      animation: {
        sweep: 'sweep 4s linear infinite',
        blink: 'blink 1s steps(2, start) infinite',
        pop: 'pop 0.25s ease-out',
        flash: 'flash 0.45s ease-out forwards',
        explode: 'explode 0.6s ease-out forwards',
        ripple: 'ripple 0.7s ease-out forwards',
      },
    },
  },
  plugins: [],
};
