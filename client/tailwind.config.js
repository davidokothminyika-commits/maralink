/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#3674D5',
          strong: '#2A5CAD',
          contrast: '#FFFFFF',
          soft: '#DEEAFF',
        },
        accent: {
          DEFAULT: '#DB8F30',
          strong: '#8A5310',
          soft: '#FDF1E0',
        },
        surface: '#FFFFFF',
        background: '#F2F5FC',
        border: '#DCE3EF',
        text: '#0F1F3A',
        muted: '#55627A',
        success: {
          DEFAULT: '#1E6B45',
          soft: '#E3F4EA',
        },
      },
      fontFamily: {
        sans: ['Sora', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        display: ['28px', { lineHeight: '36px', fontWeight: '600' }],
        heading: ['18px', { lineHeight: '26px', fontWeight: '600' }],
        numeric: ['20px', { lineHeight: '28px', fontWeight: '500' }],
        body: ['16px', { lineHeight: '24px', fontWeight: '400' }],
        label: ['14px', { lineHeight: '20px', fontWeight: '500' }],
        caption: ['12px', { lineHeight: '16px', fontWeight: '400' }],
      },
      borderRadius: {
        small: '12px',
        medium: '16px',
        large: '24px',
        pill: '999px',
      },
      boxShadow: {
        card: '0 4px 16px rgba(15,31,58,.06)',
        float: '0 8px 24px rgba(15,31,58,.12)',
      },
      transitionDuration: {
        press: '120ms',
        fast: '150ms',
        panel: '250ms',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
      screens: {
        tablet: '768px',
        desktop: '1024px',
      },
    },
  },
  plugins: [],
};
