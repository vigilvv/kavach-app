import { DEFAULT_LANGUAGE, findLanguage, LANGUAGES, type Language, type LanguageCode } from "@shared/languages";
import { createContext, Fragment, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import en from "./locales/en.json";

export type Messages = typeof en;
export type MessageKey = keyof Messages;

const STORAGE_KEY = "kavach.lang";

// English is bundled; every other language is its own lazily loaded chunk.
const loaders = import.meta.glob<{ default: Messages }>(["./locales/*.json", "!./locales/en.json"]);

export async function loadMessages(code: LanguageCode): Promise<Messages> {
  if (code === "en") return en;
  const load = loaders[`./locales/${code}.json`];
  if (!load) return en;
  try {
    return { ...en, ...(await load()).default };
  } catch {
    return en; // offline / chunk failed: fall back to English rather than break the page
  }
}

function readStored(): LanguageCode | undefined {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v ? findLanguage(v)?.code : undefined;
  } catch {
    return undefined;
  }
}

function writeStored(code: LanguageCode) {
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* private mode etc.; the choice just won't persist */
  }
}

/** Saved choice → browser languages (e.g. hi-IN) → English. */
export function detectInitialLanguage(): LanguageCode {
  const stored = readStored();
  if (stored) return stored;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const l = findLanguage(tag);
    if (l) return l.code;
  }
  return DEFAULT_LANGUAGE.code;
}

export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

interface I18nValue {
  lang: LanguageCode;
  language: Language;
  /** True while a newly chosen language's strings are loading. */
  switching: boolean;
  setLang: (code: LanguageCode) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  /** Like t(), but placeholders can be React nodes (links etc.). */
  rich: (key: MessageKey, nodes: Record<string, ReactNode>) => ReactNode;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({
  initialLang,
  initialMessages,
  children,
}: {
  initialLang: LanguageCode;
  initialMessages: Messages;
  children: ReactNode;
}) {
  const [state, setState] = useState({ lang: initialLang, messages: initialMessages });
  const [switching, setSwitching] = useState(false);
  const latest = useRef(initialLang);

  const setLang = useCallback((code: LanguageCode) => {
    latest.current = code;
    writeStored(code);
    setSwitching(true);
    void loadMessages(code).then((messages) => {
      if (latest.current !== code) return; // a newer choice won
      setState({ lang: code, messages });
      setSwitching(false);
    });
  }, []);

  const language = findLanguage(state.lang) ?? DEFAULT_LANGUAGE;

  useEffect(() => {
    const html = document.documentElement;
    html.lang = language.code;
    html.dir = language.dir;
    document.title = state.messages["meta.title"];
  }, [language, state.messages]);

  const value = useMemo<I18nValue>(() => {
    const t = (key: MessageKey, vars?: Record<string, string | number>) => format(state.messages[key] ?? en[key], vars);
    const rich = (key: MessageKey, nodes: Record<string, ReactNode>) =>
      (state.messages[key] ?? en[key]).split(/(\{\w+\})/).map((part, i) => {
        const m = /^\{(\w+)\}$/.exec(part);
        return <Fragment key={i}>{m && m[1]! in nodes ? nodes[m[1]!] : part}</Fragment>;
      });
    return { lang: state.lang, language, switching, setLang, t, rich };
  }, [state, language, switching, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const v = useContext(I18nContext);
  if (!v) throw new Error("useI18n must be used inside <I18nProvider>");
  return v;
}

export { LANGUAGES };
