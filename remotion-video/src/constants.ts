export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const COLORS = {
  background: "#06132E",
  surface: "#0D214D",
  surfaceLight: "#FFFFFF",
  primary: "#FFFFFF",
  navy: "#002970",
  muted: "#94A3B8",
  accent: "#00BAF2",
  accentBright: "#38D2FF",
  highlight: "#10B981",
  danger: "#F87171",
};

export const TIMELINE = {
  hook: { start: 0, duration: 9.5 },
  reveal: { start: 9.5, duration: 12.5 },
  optimiser: { start: 22.0, duration: 10.5 },
  lender: { start: 32.5, duration: 9.0 },
  close: { start: 41.5, duration: 6.0 },
} as const;

export const TOTAL_DURATION_SEC = 47.5;
