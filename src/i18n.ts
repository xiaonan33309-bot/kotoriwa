import { locales, resolveLocale, type Locale } from './policies';
import { notices } from './notices/index';
export { locales };
import zh from './locales/zh.json';
import ja from './locales/ja.json';
import vi from './locales/vi.json';
import en from './locales/en.json';
import ko from './locales/ko.json';
import bn from './locales/bn.json';
import th from './locales/th.json';
import es from './locales/es.json';
import de from './locales/de.json';
export const appNames: Record<Locale, string> = {
  zh: '小鸟日语',
  ja: 'ことりわ',
  vi: 'Kotoriwa',
  en: 'Kotoriwa',
  ko: '코토리와',
  bn: 'কোতোরিওয়া',
  th: 'โคโตริวะ',
  es: 'Kotoriwa',
  de: 'Kotoriwa',
};
export const names: Record<Locale, string> = {
  zh: '简体中文',
  ja: '日本語',
  vi: 'Tiếng Việt',
  en: 'English',
  ko: '한국어',
  bn: 'বাংলা',
  th: 'ไทย',
  es: 'Español',
  de: 'Deutsch',
};
export const codes: Record<Locale, string> = {
  zh: 'zh-CN',
  ja: 'ja-JP',
  vi: 'vi-VN',
  en: 'en-US',
  ko: 'ko-KR',
  bn: 'bn-BD',
  th: 'th-TH',
  es: 'es-ES',
  de: 'de-DE',
};
const dictionaries: Record<Locale, typeof zh> = { zh, ja, vi, en, ko, bn, th, es, de };
const preferenceKey = 'kotoriwa.locale';
function isPreference(v: string): v is Locale | 'auto' {
  return v === 'auto' || locales.some((l) => l === v);
}
function readPreference() {
  try {
    const value = localStorage.getItem(preferenceKey);
    if (value && isPreference(value)) return value;
  } catch {}
  return 'auto' as const;
}
export class Language {
  preference: Locale | 'auto' = readPreference();
  get system() {
    return resolveLocale(
      'auto',
      navigator.languages?.length ? navigator.languages : [navigator.language],
    );
  }
  get current() {
    return this.preference === 'auto' ? this.system : this.preference;
  }
  get code() {
    return codes[this.current];
  }
  get appName() {
    return appNames[this.current];
  }
  set(v: Locale | 'auto') {
    if (!isPreference(v)) return;
    this.preference = v;
    try {
      if (v === 'auto') localStorage.removeItem(preferenceKey);
      else localStorage.setItem(preferenceKey, v);
    } catch {}
  }
  t = (key: string) => {
    const dict: Record<string, string> = dictionaries[this.current];
    if (key === 'terms') return notices[this.current].policy;
    return Object.hasOwn(dict, key) ? dict[key]! : key;
  };
  number = (n: number, digits = 1) =>
    new Intl.NumberFormat(this.code, { useGrouping: false, minimumIntegerDigits: digits }).format(n);
  date = (time: number) =>
    new Intl.DateTimeFormat(this.code, {
      timeZone: 'Asia/Tokyo', calendar: 'gregory', year: 'numeric', month: 'short', day: 'numeric',
    }).format(time);
  time = (time: number) =>
    new Intl.DateTimeFormat(this.code, {
      timeZone: 'Asia/Tokyo',
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    }).format(time);
}
