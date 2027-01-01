/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Social Imperialism brand palette (navy + cyan + imperial gold)
        si: {
          bg: '#050a14',
          panel: '#0a1530',
          surface: '#10203f',
          border: '#20365f',
          cyan: '#38bdf8',
          gold: '#f5c04a',
          purple: '#a855f7',
        },
      },
    },
  },
  plugins: [],
};
