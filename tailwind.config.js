/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        ink: {
          950: '#080b0a',
          900: '#0b100e',
          850: '#0f1613',
          800: '#131c17',
          700: '#1a2620',
          600: '#24352c',
          500: '#33493d',
        },
        turf: {
          300: '#7af0a4',
          400: '#4fe07f',
          500: '#2fd06a',
          600: '#1f9c4f',
          700: '#177a3e',
          800: '#12552d',
        },
        gold: { 400: '#f6c445', 500: '#e8b02a', 600: '#c48f16' },
        flare: { 400: '#ff7a59', 500: '#f2543a' },
      },
      boxShadow: {
        pixel: '0 4px 0 0 rgba(0,0,0,0.55)',
        'pixel-sm': '0 2px 0 0 rgba(0,0,0,0.5)',
        glow: '0 0 0 1px rgba(47,208,106,0.35), 0 0 32px -8px rgba(47,208,106,0.45)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(0.94)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        'flash-in': {
          '0%': { opacity: '0' },
          '15%': { opacity: '0.85' },
          '100%': { opacity: '0' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.35s ease-out both',
        'pop-in': 'pop-in 0.25s ease-out both',
        marquee: 'marquee 26s linear infinite',
        'flash-in': 'flash-in 1.2s ease-out forwards',
      },
    },
  },
  plugins: [],
};
