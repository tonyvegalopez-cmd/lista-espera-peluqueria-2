/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        salon: { 50: '#fbf6f3', 100: '#f4e8e1', 300: '#d9b3a0', 500: '#a8644a', 700: '#6e3a28', 900: '#3a1d13' },
      },
    },
  },
  plugins: [],
};
