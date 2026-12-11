// Colors and type. 1.0.2: crisper neutral (cool) grounds instead of warm beige/brown, a brighter orange,
// a colour per category, real depth (shadows in light, raised surfaces in dark).
import { useColorScheme } from "react-native";
import { useApp } from "./store";

// WCAG AA (checked with tools/contrast2.py): every text colour ≥ 4.5:1 on bg, card and its soft tint.
// or = orange FILL; onOr = text/icons on it (white in light, near-black on the brighter dark-mode orange);
// orT = orange TEXT/ICON on bg/card; line2 = borders of inputs and chips (≥ 3:1); card2 = a raised surface on a card.
export const LIGHT = { bg: "#F4F5F9", card: "#FFFFFF", card2: "#F7F8FB", ink: "#0E1120", mu: "#575E72", line: "#E4E7EE", line2: "#8A91A3",
  or: "#EA580C", onOr: "#FFFFFF", orT: "#C2410C", or2: "#FB923C", soft: "#FFEEE2", oink: "#9A3412",
  ok: "#15803D", okSoft: "#DCFCE7", bad: "#C81E1E", badSoft: "#FEE2E2", warn: "#B45309", warnSoft: "#FEF3C7", star: "#F59E0B", seg: "#E9EBF1",
  overlay: "rgba(14,17,32,0.48)", shadow: "#1B2138", dark: false };
export const DARK = { bg: "#0B0D12", card: "#161A23", card2: "#1E2330", ink: "#F4F6FA", mu: "#A7AFC0", line: "#262C38", line2: "#5F687B",
  or: "#FF7A1A", onOr: "#160A02", orT: "#FF9447", or2: "#FFB27A", soft: "rgba(255,122,26,0.16)", oink: "#FFB27A",
  ok: "#4ADE80", okSoft: "rgba(74,222,128,0.14)", bad: "#F87171", badSoft: "rgba(248,113,113,0.14)", warn: "#FBBF24", warnSoft: "rgba(251,191,36,0.14)", star: "#FBBF24", seg: "#0F1219",
  overlay: "rgba(0,0,0,0.66)", shadow: "#000000", dark: true };

// a colour per category: [light fg, light soft bg, dark fg] (fg/soft ≥ 3:1 for the icon tiles)
const CAT_COL = {
  beauty: ["#DB2777", "#FCE7F3", "#F472B6"], spa: ["#0D9488", "#CCFBF1", "#2DD4BF"], health: ["#0284C7", "#E0F2FE", "#38BDF8"],
  food: ["#C2410C", "#FFEDD5", "#FB923C"], auto: ["#4F46E5", "#E0E7FF", "#818CF8"], sport: ["#15803D", "#DCFCE7", "#4ADE80"],
  edu: ["#7C3AED", "#EDE9FE", "#A78BFA"], fun: ["#B45309", "#FEF3C7", "#FBBF24"], home: ["#475569", "#E2E8F0", "#94A3B8"], pets: ["#4D7C0F", "#ECFCCB", "#A3E635"],
};
// {fg, bg} of a category in the current theme
export function catColor(c, k) {
  const x = CAT_COL[k] || ["#575E72", "#E9EBF1", "#A7AFC0"];
  return c.dark ? { fg: x[2], bg: x[2] + "24" } : { fg: x[0], bg: x[1] };
}

export const F = { r: "Onest_400Regular", m: "Onest_500Medium", s: "Onest_600SemiBold", b: "Onest_700Bold", x: "Onest_800ExtraBold" };
export const R = 20;

// soft elevation: visible in light, nothing in dark (surfaces are lighter there instead)
export const lift = (c, level = 1) => c.dark ? {} : level === 2
  ? { shadowColor: c.shadow, shadowOpacity: 0.12, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 4 }
  : { shadowColor: c.shadow, shadowOpacity: 0.07, shadowRadius: 14, shadowOffset: { width: 0, height: 5 }, elevation: 2 };

export function useTheme() {
  const sys = useColorScheme();
  const { prefs } = useApp();
  const mode = prefs.theme === "system" || !prefs.theme ? sys : prefs.theme;
  return mode === "dark" ? DARK : LIGHT;
}
