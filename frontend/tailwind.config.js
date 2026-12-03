/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Manrope Variable', 'Manrope', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono Variable', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.25rem' }],
        sm: ['0.9375rem', { lineHeight: '1.4rem' }],
      },
      spacing: {
        '4.5': '1.125rem',
      },
      colors: {
        obsidian: {
          900: '#0b0f19',
          950: '#080c14',
        },
        brand: {
          50: '#ecfdf5',
          100: '#d9f2e9',
          500: '#179779',
          600: '#087e68',
          700: '#066c5a',
        }
      },
      boxShadow: {
        'fintech': '0 1px 0 0 rgba(255, 255, 255, 0.05) inset, 0 10px 30px -10px rgba(0, 0, 0, 0.5)',
        'fintech-lg': '0 1px 0 0 rgba(255, 255, 255, 0.08) inset, 0 20px 40px -15px rgba(0, 0, 0, 0.6)',
      }
    },
  },
  plugins: [],
}
