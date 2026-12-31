/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0b5d6b', light: '#0e7c8c' },
        gain: '#0a8f55',
        loss: '#d12f3f',
      },
    },
  },
  plugins: [],
}
