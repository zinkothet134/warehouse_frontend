import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { my } from "./my";

const LanguageContext = createContext(null);
const STORAGE_KEY = "footwear_erp_ui_language";

function savedLanguage() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "my" ? "my" : "en";
  } catch {
    return "en";
  }
}

export function translate(value, language) {
  if (typeof value !== "string" || language !== "my") return value;
  const normalized = value.trim().replace(/\s+/g, " ");
  const localized = Object.prototype.hasOwnProperty.call(my, normalized)
    ? my[normalized]
    : normalized;
  if (localized === normalized) return value;
  // Preserve single inline spaces when a label sits next to a dynamic JSX value.
  const lead = /^ +/.test(value) ? " " : "";
  const tail = / +$/.test(value) ? " " : "";
  return lead + localized + tail;
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(savedLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.language = language;
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Private browsing may disable storage; selection still works in memory.
    }
  }, [language]);

  const t = useCallback((value) => translate(value, language), [language]);
  const contextValue = useMemo(() => ({ language, setLanguage, t }), [language, t]);

  return <LanguageContext.Provider value={contextValue}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used inside LanguageProvider");
  return context;
}

export function useT() {
  return useLanguage().t;
}

export function T({ text }) {
  const t = useT();
  return t(text);
}
