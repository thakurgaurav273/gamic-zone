/** Joyrack site: same tokens as the app (logo navy + brand cyan, amber for time). */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Geist', 'system-ui', 'sans-serif'],
        display: ['Unbounded', 'Geist', 'system-ui', 'sans-serif'],
      },
      colors: {
        night: '#0B0D17',
        deck: '#12152A',
        raised: '#1A1E38',
        line: '#232845',
        ink: '#EEF1FA',
        mute: '#9AA2BD',
        signal: '#66FEFF',
        ember: '#FFB547',
        free: '#34D399',
        busy: '#FB7185',
      },
      borderRadius: { sm: '4px', md: '6px', lg: '8px', xl: '10px', '2xl': '12px', '3xl': '14px' },
      maxWidth: { page: '72rem' },
    },
  },
  plugins: [],
};
