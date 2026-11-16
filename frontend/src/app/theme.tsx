import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../services/api";
import type { Phase, ThemeMode } from "../types";

interface Ctx { mode: ThemeMode; setMode: (m: ThemeMode) => Promise<void>; setEstimatedPhase: (p: Phase) => void }
const ThemeCtx = createContext<Ctx>({ mode: "auto", setMode: async () => {}, setEstimatedPhase: () => {} });
export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("auto");
  const [phase, setPhase] = useState<Phase>("unknown");
  useEffect(() => { api.prefs().then((p) => setModeState(p.theme_mode)).catch(() => {}); }, []);
  useEffect(() => {
    const effective = mode !== "auto" ? mode : phase === "unknown" ? "menstrual" : phase;
    document.documentElement.dataset.phase = effective;
  }, [mode, phase]);
  const value = useMemo<Ctx>(() => ({
    mode, setEstimatedPhase: setPhase,
    setMode: async (m) => { setModeState(m); await api.savePrefs({ theme_mode: m }); },
  }), [mode]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
