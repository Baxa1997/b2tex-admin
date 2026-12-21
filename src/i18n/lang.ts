"use client";
/**
 * Current UI language. Stored as a plain string in localStorage "b2tex-lang"
 * (same key as the landing page). `?lang=ru` in the URL overrides it once.
 */
import { create } from "zustand";
import { createTranslator, type Lang } from "./translate";

const KEY = "b2tex-lang";
const valid = (l: unknown): l is Lang => l === "en" || l === "ru" || l === "uz";

function initial(): Lang {
  if (typeof window === "undefined") return "en";
  try {
    const q = new URLSearchParams(window.location.search).get("lang");
    if (valid(q)) {
      localStorage.setItem(KEY, q);
      return q;
    }
    const s = localStorage.getItem(KEY);
    if (valid(s)) return s;
  } catch {}
  const nl = (navigator.language || "").slice(0, 2);
  return nl === "ru" ? "ru" : nl === "uz" ? "uz" : "en";
}

interface LangState {
  lang: Lang;
  ready: boolean;
  init: () => void;
  setLang: (l: Lang) => void;
}

export const useLang = create<LangState>()((set) => ({
  lang: "en",
  ready: false,
  init: () => set({ lang: initial(), ready: true }),
  setLang: (l) => {
    try {
      localStorage.setItem(KEY, l);
    } catch {}
    set({ lang: l });
  },
}));

/**
 * Translates a string outside the DOM (document.title, window.confirm, canvas).
 * Text rendered in React is translated automatically by <DomTranslator />.
 */
export const tr = (s: string) => createTranslator(useLang.getState().lang)(s);
