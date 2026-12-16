/** Joyrack site: colours and faces come from the tokens in src/index.css (late-night lounge). */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)'],
        display: ['var(--font-display)'],
        mono: ['var(--font-mono)'],
      },
      colors: {
        night: token('night'),
        deck: token('deck'),
        raised: token('raised'),
        line: token('line'),
        ink: token('ink'),
        mute: token('mute'),
        signal: token('signal'),
        ember: token('ember'),
        free: token('free'),
        busy: token('busy'),
      },
      fontWeight: { bold: '600', extrabold: '600', black: '600' },
      borderRadius: { sm: '4px', md: '6px', lg: '8px', xl: '10px', '2xl': '14px', '3xl': '18px' },
      maxWidth: { page: '76rem' },
    },
  },
  plugins: [],
};
