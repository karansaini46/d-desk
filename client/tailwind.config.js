/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        "bg-primary": "#0a0a0a",
        surface: "#111111",
        "surface-border": "#1f1f1f",
        elevated: "#161616",
        "elevated-border": "#2a2a2a",
        accent: "#8b5cf6",
        "accent-hover": "#7c3aed",
        "text-primary": "#f0f0f0",
        "text-secondary": "#6b6b6b",
        "text-tertiary": "#3a3a3a",
        "text-muted": "#a0a0a0",
        "border-subtle": "#1a1a1a",
        sidebar: "#0d0d0d",
        "sidebar-border": "#141414",
        "kanban-column": "#0d0d0d",
        "priority-low": "#4ade80",
        "priority-medium": "#f59e0b",
        "priority-high": "#f87171",
        "priority-low-bg": "#1a2a1a",
        "priority-medium-bg": "#2a1f0a",
        "priority-high-bg": "#2a0f0f",
        skeleton: "#161616",
        "skeleton-shimmer": "#1f1f1f",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      borderRadius: {
        card: "8px",
        button: "6px",
        modal: "12px",
        badge: "4px",
      },
      fontSize: {
        "page-title": ["20px", { lineHeight: "28px", fontWeight: "500" }],
        "section-header": [
          "12px",
          { lineHeight: "16px", fontWeight: "500", letterSpacing: "0.08em" },
        ],
        body: ["13px", { lineHeight: "20px", fontWeight: "400" }],
        label: [
          "11px",
          { lineHeight: "16px", fontWeight: "500", letterSpacing: "0.08em" },
        ],
        mono: ["12px", { lineHeight: "16px", fontWeight: "400" }],
        logo: ["15px", { lineHeight: "20px", fontWeight: "600" }],
        nav: ["13px", { lineHeight: "20px", fontWeight: "400" }],
        button: ["12px", { lineHeight: "16px", fontWeight: "500" }],
      },
      spacing: {
        18: "4.5rem",
        88: "22rem",
      },
      animation: {
        shimmer: "shimmer 2s infinite",
        "fade-in": "fadeIn 250ms ease-out",
        "slide-up": "slideUp 250ms ease-out",
        "modal-in": "modalIn 200ms ease-out",
        "slide-in-left": "slideInLeft 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
        "slide-in-right": "slideInRight 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
        "slide-up-large": "slideUpLarge 0.8s cubic-bezier(0.16, 1, 0.3, 1)",
      },
      keyframes: {
        shimmer: {
          "0%": { backgroundPosition: "-1000px 0" },
          "100%": { backgroundPosition: "1000px 0" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        slideUp: {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        modalIn: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        slideInLeft: {
          "0%": { opacity: "0", transform: "translateX(-30px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        slideInRight: {
          "0%": { opacity: "0", transform: "translateX(30px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        slideUpLarge: {
          "0%": { opacity: "0", transform: "translateY(40px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      transitionDuration: {
        150: "150ms",
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(139, 92, 246, 0.15)",
        "glow-subtle": "0 0 0 1px rgba(139, 92, 246, 0.1)",
        "glow-focus": "0 0 0 3px rgba(139, 92, 246, 0.08)",
        "glow-accent": "0 0 0 1px rgba(139, 92, 246, 0.4)",
      },
      backgroundImage: {
        "hero-gradient":
          "radial-gradient(ellipse at top, #1a0f2e 0%, #0a0a0a 60%)",
      },
    },
  },
  plugins: [],
};
