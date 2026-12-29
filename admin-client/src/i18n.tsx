import { createContext, useContext, useState, type ReactNode } from 'react';
import { DEFAULT_LOCALE, type Locale } from '@maralink/shared';
import { passengerMessages } from './passenger-i18n';

const foundation = {
  en: {
    'app.title': 'Maralink',
    'app.tagline': 'Safari Nywee',
    'shell.heading': 'Maralink foundation',
    'shell.description':
      'The web application shell is running. Passenger, operator, admin and boarding features arrive in later phases.',
    'language.toggle': 'Switch language',
    'language.current': 'Language: English',
    'api.heading': 'API status',
    'api.checking': 'Checking API connection…',
    'api.connected': 'API is connected.',
    'api.unavailable': 'API is not reachable. Start the API server and try again.',
    'foundation.badge': 'Phase 1 foundation',
    'footer.note': 'English and Kiswahili are supported from launch.',
  },
  sw: {
    'app.title': 'Maralink',
    'app.tagline': 'Safari Nywee',
    'shell.heading': 'Msingi wa Maralink',
    'shell.description':
      'Muundo wa programu ya wavuti unaendelea. Vipengele vya abiria, waendeshaji, wasimamizi na upandaji vitakuja katika hatua zijazo.',
    'language.toggle': 'Badilisha lugha',
    'language.current': 'Lugha: Kiswahili',
    'api.heading': 'Hali ya API',
    'api.checking': 'Inakagua muunganisho wa API…',
    'api.connected': 'API imeunganishwa.',
    'api.unavailable': 'API haipatikani. Washa seva ya API na ujaribu tena.',
    'foundation.badge': 'Msingi wa Awamu ya 1',
    'footer.note': 'Kiingereza na Kiswahili vinapatiwa kuanzia uzinduzi.',
  },
} as const;

const messages = {
  en: { ...foundation.en, ...passengerMessages.en },
  sw: { ...foundation.sw, ...passengerMessages.sw },
} as const;

export type MessageKey = keyof (typeof messages)['en'];

export function translate(locale: Locale, key: MessageKey, params?: Record<string, string | number>): string {
  let text: string = (messages[locale] as Record<string, string>)[key] ?? (messages.en as Record<string, string>)[key] ?? String(key);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.split(`{${k}}`).join(String(v));
    }
  }
  return text;
}

export function nextLocale(locale: Locale): Locale {
  return locale === DEFAULT_LOCALE ? 'sw' : 'en';
}

interface LocaleContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
}
const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  return <LocaleContext.Provider value={{ locale, setLocale }}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used within LocaleProvider');
  return ctx;
}

export function t(locale: Locale, key: MessageKey, params?: Record<string, string | number>): string {
  return translate(locale, key, params);
}
