// Only trusted adapters may produce these domain inputs. No network or storage here.
export const locales = ['zh', 'ja', 'vi', 'en', 'ko', 'bn', 'th', 'es', 'de'] as const;
export type Locale = (typeof locales)[number];

function localeFor(tag: string): Locale | undefined {
  const base = tag.trim().toLowerCase().split(/[-_]/u)[0];
  return locales.find((code) => code === base);
}

export function resolveLocale(preference: 'auto' | Locale, languages: readonly string[]): Locale {
  if (preference !== 'auto') return preference;
  for (const tag of languages) {
    const locale = localeFor(tag);
    if (locale) return locale;
  }
  return 'en';
}
