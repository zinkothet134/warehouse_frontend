import React from "react";
import { useLanguage } from "./LanguageContext";
import "./language.css";

export default function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();
  return (
    <div className="pos-language-switcher" role="group" aria-label="Language / ဘာသာစကား">
      <span className="pos-language-label" aria-hidden="true">🌐</span>
      <button
        type="button"
        lang="en"
        aria-label="Switch to English"
        aria-pressed={language === "en"}
        className={language === "en" ? "active" : ""}
        onClick={() => setLanguage("en")}
      >
        EN
      </button>
      <button
        type="button"
        lang="my"
        aria-label="မြန်မာဘာသာသို့ ပြောင်းရန်"
        aria-pressed={language === "my"}
        className={language === "my" ? "active" : ""}
        onClick={() => setLanguage("my")}
      >
        မြန်မာ
      </button>
    </div>
  );
}
