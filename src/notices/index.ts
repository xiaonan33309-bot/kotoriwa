import type { Locale } from '../policies';
import ja from './ja.json';
import en from './en.json';
import zh from './zh.json';
import vi from './vi.json';
import ko from './ko.json';
import bn from './bn.json';
import th from './th.json';
import es from './es.json';
import de from './de.json';

export const notices: Record<Locale, typeof ja> = { ja, en, zh, vi, ko, bn, th, es, de };
export const updated = '2026-12-23';
export const supportEmail = 'info@mbtix-g.com';
export const site = 'https://xiaonan33309-bot.github.io/kotoriwa/';
export function publicUrl(page: 'privacy' | 'support', lang: Locale): string {
  return site + page + '/' + (lang === 'ja' ? '' : lang + '/');
}
export function operator(lang: Locale) {
  return lang === 'ja' || lang === 'zh'
    ? ['MBTIX株式会社', '〒100-0005 東京都千代田区丸の内1-8-2 鉄鋼ビルディング']
    : ['MBTIX Co., Ltd.', 'Tekko Building, 1-8-2 Marunouchi, Chiyoda-ku, Tokyo 100-0005, Japan'];
}
