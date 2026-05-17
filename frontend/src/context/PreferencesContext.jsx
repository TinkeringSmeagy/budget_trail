/**
 * Preferences context — loads user prefs from /api/preferences and applies them
 * to <html> via data attributes + CSS variables. Honors prefers-reduced-motion.
 */
import { createContext, useContext, useEffect, useState, useCallback } from "react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const PrefsContext = createContext(null);

const DEFAULTS = {
  theme: "light",
  font: "default",
  palette: "default",
  text_size: "normal",
  ledger_density: "comfortable",
  high_contrast: false,
  reduced_motion: false,
  underline_links: false,
  budget_alert_emails: true,
  digest_frequency: "weekly",
};

function applyPreferences(prefs) {
  const html = document.documentElement;
  // Theme
  let theme = prefs.theme;
  if (theme === "system") {
    theme = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
  }
  html.setAttribute("data-theme", theme);
  // Font
  html.setAttribute("data-font", prefs.font);
  // Palette
  html.setAttribute("data-palette", prefs.palette);
  // Text size
  html.setAttribute("data-text-size", prefs.text_size);
  // Ledger row density
  html.setAttribute("data-ledger-density", prefs.ledger_density || "comfortable");
  // High contrast
  html.toggleAttribute("data-high-contrast", !!prefs.high_contrast);
  // Reduced motion (also honor OS preference)
  const osReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  html.toggleAttribute("data-reduced-motion", !!prefs.reduced_motion || !!osReducedMotion);
  // Underline links
  html.toggleAttribute("data-underline-links", !!prefs.underline_links);
}

export function PreferencesProvider({ children }) {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState(DEFAULTS);
  const [profile, setProfile] = useState(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get("/preferences");
      setPrefs({ ...DEFAULTS, ...(data.preferences || {}) });
      setProfile(data.profile);
    } catch { /* noop */ }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    applyPreferences(prefs);
  }, [prefs]);

  const save = useCallback(async (patch) => {
    const { data } = await api.patch("/preferences", patch);
    setPrefs({ ...DEFAULTS, ...data.preferences });
    setProfile(data.profile);
    return data;
  }, []);

  return (
    <PrefsContext.Provider value={{ prefs, profile, save, reload: load }}>
      {children}
    </PrefsContext.Provider>
  );
}

export const usePreferences = () => useContext(PrefsContext) || { prefs: DEFAULTS };
