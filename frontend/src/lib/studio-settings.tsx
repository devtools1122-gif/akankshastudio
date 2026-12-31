"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";

export type StudioSettings = {
  studioName: string;
  logoLabel: string;
  brandColor: string;
  contactEmail: string;
  studioPhone: string;
  personalEmail: string;
  studioAddress: string;
  mapUrl: string;
  instagramUrl: string;
  youtubeUrl: string;
  reelsUrl: string;
  clientFeedback: string;
  demoMode: boolean;
  tagline: string;
  heroEyebrow: string;
  heroTitle: string;
  heroAccent: string;
  heroDescription: string;
  heroImageUrl: string;
  portfolioEyebrow: string;
  portfolioTitle: string;
  experienceEyebrow: string;
  experienceTitle: string;
};

export const defaultStudioSettings: StudioSettings = {
  studioName: "Akanksha Studio",
  logoLabel: "A",
  brandColor: "#D4AF37",
  contactEmail: "contact@akankshastudio.com",
  studioPhone: "8429744685",
  personalEmail: "akankshastudioakb@gmail.com",
  studioAddress: "Baskhari Road RAMABAI P.G. COLLEGE Shreenathpur Akbarpur Ambedkar Nagar",
  mapUrl: "",
  instagramUrl: "",
  youtubeUrl: "",
  reelsUrl: "",
  clientFeedback: "",
  demoMode: false,
  tagline: "Wedding Stories, Artfully Told",
  heroEyebrow: "Wedding photography & cinema",
  heroTitle: "A love like",
  heroAccent: "no other.",
  heroDescription: "Honest, artful stories of the people and moments you will carry with you — made slowly, and made to last.",
  heroImageUrl: "/media/01-jpg.webp",
  portfolioEyebrow: "A few of our favorites",
  portfolioTitle: "Stories that stay.",
  experienceEyebrow: "The Akanksha Studio approach",
  experienceTitle: "Presence over poses.",
};

type StudioSettingsContextValue = {
  settings: StudioSettings;
  setSettings: (settings: StudioSettings) => void;
  theme: "dark" | "light";
  setStudioTheme: (theme: "dark" | "light") => void;
};

const StudioSettingsContext = createContext<StudioSettingsContextValue | null>(null);

export function StudioSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(defaultStudioSettings);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    let active = true;
    apiFetch<{ settings: StudioSettings }>("/settings")
      .then(({ settings: loaded }) => {
        if (active) setSettings(loaded);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("akanksha-theme");
    const nextTheme = savedTheme === "light" ? "light" : "dark";
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
  }, []);

  const setStudioTheme = (nextTheme: "dark" | "light") => {
    setTheme(nextTheme);
    window.localStorage.setItem("akanksha-theme", nextTheme);
    document.documentElement.dataset.theme = nextTheme;
  };

  useEffect(() => {
    const accent = theme === "light" ? "#A32638" : settings.brandColor;
    const color = accent.match(/^#([0-9a-f]{6})$/i);
    if (!color) return;
    const value = Number.parseInt(color[1], 16);
    document.documentElement.style.setProperty("--gold", accent);
    document.documentElement.style.setProperty(
      "--gold-rgb",
      `${(value >> 16) & 255} ${(value >> 8) & 255} ${value & 255}`,
    );
  }, [settings.brandColor, theme]);

  return (
    <StudioSettingsContext.Provider value={{ settings, setSettings, theme, setStudioTheme }}>
      {children}
    </StudioSettingsContext.Provider>
  );
}

function useStudioSettingsContext() {
  const context = useContext(StudioSettingsContext);
  if (!context) throw new Error("StudioSettingsProvider is missing.");
  return context;
}

export function useStudioSettings() {
  return useStudioSettingsContext().settings;
}

export function useUpdateStudioSettings() {
  return useStudioSettingsContext().setSettings;
}

export function useStudioTheme() {
  const { theme, setStudioTheme } = useStudioSettingsContext();
  return { theme, setStudioTheme };
}
