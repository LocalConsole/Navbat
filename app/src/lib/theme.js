// Colors and type: the same orange, calm style as the Telegram Mini App.
import { useColorScheme } from "react-native";
import { useApp } from "./store";

export const LIGHT = { bg: "#F2F2F0", card: "#FFFFFF", ink: "#18181B", mu: "#76767A", line: "#E4E4E1", or: "#EA580C", or2: "#FB923C",
  soft: "#FFEDD5", oink: "#9A3412", ok: "#15803D", okSoft: "#DCFCE7", bad: "#DC2626", badSoft: "#FEE2E2", star: "#F59E0B", overlay: "rgba(10,8,6,0.45)", dark: false };
export const DARK = { bg: "#12100E", card: "#1D1A17", ink: "#F6F1EA", mu: "#A39A90", line: "#2C2723", or: "#F97316", or2: "#FDBA74",
  soft: "rgba(249,115,22,0.16)", oink: "#FDBA74", ok: "#4ADE80", okSoft: "rgba(74,222,128,0.14)", bad: "#F87171", badSoft: "rgba(248,113,113,0.14)", star: "#FBBF24", overlay: "rgba(0,0,0,0.6)", dark: true };

export const F = { r: "Onest_400Regular", m: "Onest_500Medium", s: "Onest_600SemiBold", b: "Onest_700Bold", x: "Onest_800ExtraBold" };
export const R = 20;

export function useTheme() {
  const sys = useColorScheme();
  const { prefs } = useApp();
  const mode = prefs.theme === "system" || !prefs.theme ? sys : prefs.theme;
  return mode === "dark" ? DARK : LIGHT;
}
