import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter Variable', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Manrope Variable', 'Manrope', 'Inter Variable', 'ui-sans-serif', 'sans-serif'],
      },
      colors: {
        brand: {
          DEFAULT: 'rgb(var(--brand-rgb) / <alpha-value>)',
          50: 'rgb(var(--brand-rgb) / 0.06)',
          100: 'rgb(var(--brand-rgb) / 0.12)',
          200: 'rgb(var(--brand-rgb) / 0.24)',
          300: 'rgb(var(--brand-rgb) / 0.42)',
          400: 'rgb(var(--brand-rgb) / 0.65)',
          500: 'rgb(var(--brand-rgb) / <alpha-value>)',
          600: 'color-mix(in srgb, rgb(var(--brand-rgb)) 88%, black)',
          700: 'color-mix(in srgb, rgb(var(--brand-rgb)) 74%, black)',
          800: 'color-mix(in srgb, rgb(var(--brand-rgb)) 60%, black)',
          900: 'color-mix(in srgb, rgb(var(--brand-rgb)) 45%, black)',
          950: 'color-mix(in srgb, rgb(var(--brand-rgb)) 30%, black)',
        },
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        ink: {
          50: '#f7f8fa',
          100: '#eef1f5',
          200: '#e2e7ee',
          300: '#c9d2de',
          400: '#94a1b3',
          500: '#64748b',
          600: '#475569',
          700: '#334155',
          800: '#1e293b',
          900: '#0f172a',
          950: '#070d18',
        },
      },
      borderRadius: {
        xl: '0.9rem',
        '2xl': '1.15rem',
        '3xl': '1.6rem',
        '4xl': '2rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.12)',
        lift: '0 12px 40px -16px rgba(15, 23, 42, 0.22)',
        brand: '0 10px 30px -10px color-mix(in srgb, var(--brand) 55%, transparent)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        float: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        pulseSoft: {
          '0%,100%': { opacity: '0.6' },
          '50%': { opacity: '1' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s cubic-bezier(0.22,1,0.36,1) both',
        'fade-in': 'fade-in 0.4s ease both',
        float: 'float 6s ease-in-out infinite',
        shimmer: 'shimmer 1.6s infinite',
        'pulse-soft': 'pulseSoft 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
