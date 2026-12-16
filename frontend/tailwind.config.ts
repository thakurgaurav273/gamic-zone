import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: {
        sm: "640px",
        md: "768px",
        lg: "1024px",
        xl: "1280px",
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["Inter Variable", "Inter", "system-ui", "sans-serif"],
        display: ["Bricolage Grotesque Variable", "Inter Variable", "system-ui", "sans-serif"],
        mono: ["Geist Mono", "ui-monospace", "monospace"],
      },
      // Three weights in use: 400, 500, 600. "bold" and heavier map to 600 so no screen goes past it.
      fontWeight: {
        bold: "600",
        extrabold: "600",
        black: "600",
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        raised: "hsl(var(--raised))",
        free: "hsl(var(--free))",
        busy: "hsl(var(--busy))",
        chalk: {
          DEFAULT: "hsl(var(--chalk))",
          foreground: "hsl(var(--chalk-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        // Tight, consistent corners. Cards top out at 14px; controls sit at 6-8px.
        // Controls 8 to 10, cards 12 to 16, panels up to 20 (inner radius = outer minus padding).
        sm: "4px",
        md: "6px",
        lg: "8px",
        xl: "10px",
        "2xl": "14px",
        "3xl": "18px",
      },
      boxShadow: {
        'soft': '0 1px 2px hsl(30 20% 5% / 0.06), 0 8px 24px -10px hsl(30 20% 5% / 0.16)',
        'medium': '0 2px 4px hsl(30 20% 4% / 0.10), 0 18px 40px -16px hsl(30 20% 4% / 0.40)',
        // Legacy glow names, now quiet rings in the house colours
        'glow': '0 0 0 1px hsl(var(--primary) / 0.25)',
        'shadow-glow': '0 0 0 1px hsl(var(--primary) / 0.18)',
        'shadow-glow-subtle': '0 0 0 1px hsl(var(--primary) / 0.12)',
        'neon-cyan': '0 0 0 1px hsl(var(--primary) / 0.25)',
        'neon-cyan-subtle': '0 0 0 1px hsl(var(--primary) / 0.12)',
        'neon-purple': '0 0 0 1px hsl(var(--chalk) / 0.25)',
        'neon-pink': '0 0 0 1px hsl(var(--accent) / 0.25)',
        'ios': '0 1px 2px hsl(30 20% 5% / 0.05), 0 4px 12px -4px hsl(30 20% 5% / 0.08)',
        'ios-dark': '0 1px 2px rgba(0, 0, 0, 0.3), 0 6px 14px -4px rgba(0, 0, 0, 0.35)',
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.96)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(16px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.3s ease-out forwards",
        "scale-in": "scale-in 0.2s ease-out forwards",
        "slide-up": "slide-up 0.4s ease-out forwards",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
