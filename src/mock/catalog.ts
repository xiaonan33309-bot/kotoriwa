import type { Category, StudyCatalog } from '../contracts';
const categories: Category[] = [
  {
    key: 'basic',
    route: 'C02',
    glyph: 'あ',
    sub: ['onom', 'grammar'],
    items: ['basic', 'onom', 'grammar'].map((title) => ({ title, icon: 'book' })),
  },
  {
    key: 'exam',
    route: 'C03',
    glyph: '試',
    sub: ['JLPT', 'JFT-Basic'],
    items: [
      { title: 'JLPT', target: 'C10', subtitle: 'N5 – N1', icon: 'book' },
      { title: 'JFT-Basic', subtitle: 'Irodori', icon: 'order' },
    ],
  },
  {
    key: 'life',
    route: 'C04',
    glyph: '日',
    sub: ['living', 'working'],
    items: [
      { title: 'living', icon: 'home' },
      { title: 'working', icon: 'case' },
      { title: 'ori', icon: 'play', target: 'C07', subtitle: 'langCount5' },
    ],
  },
  {
    key: 'skill',
    route: 'C05',
    glyph: '技',
    sub: ['care', 'build'],
    items: 'before care build food manufacture farm factory ship clean aviation hotel'
      .split(' ')
      .map((title) => ({
        title,
        icon: 'case',
        ...(title === 'care' ? { target: 'C12' as const, badge: 8 } : {}),
      })),
  },
  {
    key: 'other',
    route: 'C06',
    glyph: '文',
    sub: ['culture'],
    items: [{ title: 'culture', icon: 'play' }],
  },
];
// No third-party media, test questions, invented grades or certificate files.
export function fixtures(withCertificate = false): StudyCatalog {
  return {
    categories,
    lessonList(topic) {
      const count = topic === 'ori' ? 46 : topic === 'JLPT N4' ? 15 : 0;
      return Array.from({ length: count }, (_, i) => ({
        id: topic + '-' + (i + 1),
        number: i + 1,
        completeAllowed: topic === 'ori' && i === 0,
        ...(topic === 'ori' && i === 0 ? { duration: 900 } : {}),
      }));
    },
    practice: { questions: 6, minutes: 5 },
    radio: [160, 217, 193].map((duration, i) => ({ number: i + 1, duration })),
    words: (level) => (level === 4 ? { review: 0, newWords: 5 } : { review: null, newWords: null }),
    languages: [{ label: 'bangla', id: 'bn' }],
    guide: [{ label: 'bangla', id: 'bn' }],
    ...(withCertificate ? { certificate: { milestone: 'JLPT N4' } } : {}),
  };
}
