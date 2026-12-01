export type ThemeId =
  | "deconstructed"
  | "swiss_pulse"
  | "digital_grid"
  | "maximalist_type"
  | "velvet_standard";

export interface ThemeSpec {
  id: ThemeId;
  accent: string;
  accent2: string;
  washGradient: string;
  gridColor: string;
  gridSize: number;
  fontFamily: string;
  transition: "white_flash" | "grid_wipe" | "snap_cut" | "dissolve";
}

export const THEMES: Record<ThemeId, ThemeSpec> = {
  deconstructed: {
    id: "deconstructed",
    accent: "#38bdf8",
    accent2: "#f43f5e",
    washGradient:
      "linear-gradient(180deg, rgba(5, 8, 20, 0.78) 0%, rgba(15, 23, 42, 0.28) 46%, rgba(5, 8, 20, 0.88) 100%)",
    gridColor: "rgba(56, 189, 248, 0.06)",
    gridSize: 38,
    fontFamily: "Inter, system-ui, sans-serif",
    transition: "white_flash",
  },
  swiss_pulse: {
    id: "swiss_pulse",
    accent: "#f59e0b",
    accent2: "#38bdf8",
    washGradient:
      "linear-gradient(180deg, rgba(9, 13, 22, 0.82) 0%, rgba(17, 24, 39, 0.34) 48%, rgba(9, 13, 22, 0.9) 100%)",
    gridColor: "rgba(245, 158, 11, 0.065)",
    gridSize: 48,
    fontFamily: "Inter, Helvetica Neue, sans-serif",
    transition: "grid_wipe",
  },
  digital_grid: {
    id: "digital_grid",
    accent: "#22d3ee",
    accent2: "#6366f1",
    washGradient:
      "linear-gradient(180deg, rgba(4, 10, 24, 0.78) 0%, rgba(15, 23, 42, 0.3) 48%, rgba(4, 10, 24, 0.88) 100%)",
    gridColor: "rgba(34, 211, 238, 0.07)",
    gridSize: 36,
    fontFamily: "Inter, system-ui, sans-serif",
    transition: "grid_wipe",
  },
  maximalist_type: {
    id: "maximalist_type",
    accent: "#a855f7",
    accent2: "#ec4899",
    washGradient:
      "linear-gradient(180deg, rgba(12, 7, 26, 0.78) 0%, rgba(30, 14, 52, 0.3) 48%, rgba(8, 5, 18, 0.9) 100%)",
    gridColor: "rgba(168, 85, 247, 0.065)",
    gridSize: 44,
    fontFamily: "Inter, system-ui, sans-serif",
    transition: "snap_cut",
  },
  velvet_standard: {
    id: "velvet_standard",
    accent: "#fbbf24",
    accent2: "#94a3b8",
    washGradient:
      "linear-gradient(180deg, rgba(10, 10, 16, 0.76) 0%, rgba(24, 24, 34, 0.28) 50%, rgba(8, 8, 12, 0.88) 100%)",
    gridColor: "rgba(251, 191, 36, 0.045)",
    gridSize: 56,
    fontFamily: "Georgia, Inter, serif",
    transition: "dissolve",
  },
};

export function resolveTheme(preset?: string): ThemeSpec {
  const key = (preset || "digital_grid").toLowerCase() as ThemeId;
  return THEMES[key] || THEMES.digital_grid;
}
