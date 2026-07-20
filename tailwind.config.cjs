/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        base: {
          900: '#0a0b12',
          800: '#0f1119',
          700: '#161927',
          600: '#1e2233',
          500: '#2a2f45'
        },
        ink: {
          DEFAULT: '#e7e9f3',
          muted: '#9aa0bd',
          faint: '#646b8c'
        },
        accent: {
          DEFAULT: '#6d8bff',
          soft: '#8ba3ff',
          glow: '#5a76ff'
        },
        good: '#3ddc97',
        warn: '#ffb454',
        danger: '#ff6b81'
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        card: '0 8px 30px rgba(0,0,0,0.35)',
        glow: '0 0 24px rgba(109,139,255,0.35)'
      },
      backgroundImage: {
        'radial-fade': 'radial-gradient(1200px 600px at 20% -10%, rgba(109,139,255,0.18), transparent 60%)'
      },
      keyframes: {
        shimmer: {
          '100%': { transform: 'translateX(100%)' }
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.9)', opacity: '0.7' },
          '100%': { transform: 'scale(1.6)', opacity: '0' }
        }
      },
      animation: {
        shimmer: 'shimmer 1.6s infinite',
        'pulse-ring': 'pulse-ring 1.8s ease-out infinite'
      }
    }
  },
  plugins: []
}
