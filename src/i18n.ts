import { locales, resolveLocale, type Locale } from './policies';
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
const extra: Record<string, string[]> = {
  signInLink: [
    '登录链接',
    'ログインリンク',
    'Liên kết đăng nhập',
    'Sign-in link',
    '로그인 링크',
    'সাইন-ইন লিংক',
    'ลิงก์เข้าสู่ระบบ',
    'Enlace de acceso',
    'Anmeldelink',
  ],
  pasteLink: [
    '请复制邮件中的登录链接并粘贴到下方。',
    'メールのログインリンクをコピーし、下に貼り付けてください。',
    'Sao chép liên kết đăng nhập trong email và dán vào bên dưới.',
    'Copy the sign-in link from your email and paste it below.',
    '이메일의 로그인 링크를 복사해 아래에 붙여 넣으세요.',
    'ইমেলের সাইন-ইন লিংকটি কপি করে নিচে পেস্ট করুন।',
    'คัดลอกลิงก์เข้าสู่ระบบจากอีเมลแล้ววางด้านล่าง',
    'Copia el enlace de acceso de tu correo y pégalo aquí.',
    'Kopiere den Anmeldelink aus der E-Mail und füge ihn unten ein.',
  ],
  unavailable: [
    '此测试版本暂未开放此功能。',
    'このテスト版ではまだ利用できません。',
    'Tính năng này chưa có trong bản thử nghiệm.',
    'This feature is unavailable in this test build.',
    '이 테스트 버전에서는 아직 사용할 수 없습니다.',
    'এই পরীক্ষামূলক সংস্করণে সুবিধাটি এখনও চালু হয়নি।',
    'ฟีเจอร์นี้ยังไม่พร้อมใช้งานในเวอร์ชันทดสอบ',
    'Esta función aún no está disponible en la versión de prueba.',
    'Diese Funktion ist in der Testversion noch nicht verfügbar.',
  ],
  noMail: [
    '未找到可用的邮件应用',
    'メールアプリが見つかりません',
    'Không tìm thấy ứng dụng email',
    'No email app available',
    '이메일 앱을 찾을 수 없습니다',
    'কোনো ইমেল অ্যাপ পাওয়া যায়নি',
    'ไม่พบแอปอีเมล',
    'No hay una aplicación de correo',
    'Keine E-Mail-App gefunden',
  ],
  mock: [
    '本地模拟',
    'シミュレーション',
    'Mô phỏng',
    'Simulation',
    '모의 환경',
    'সিমুলেশন',
    'โหมดจำลอง',
    'Simulación',
    'Simulation',
  ],
  trial: [
    '模拟登录，不会发送邮件。请使用示例资料。',
    '確認メールは送信されません。サンプル情報をお使いください。',
    'Không gửi email. Hãy dùng dữ liệu mẫu.',
    'No email will be sent. Use sample details.',
    '메일이 발송되지 않습니다. 예시 정보를 사용하세요.',
    'ইমেল পাঠানো হবে না। নমুনা তথ্য ব্যবহার করুন।',
    'จะไม่มีการส่งอีเมล โปรดใช้ข้อมูลตัวอย่าง',
    'No se enviará ningún correo. Usa datos de ejemplo.',
    'Kein E-Mail-Versand. Bitte Beispieldaten verwenden.',
  ],
  required: [
    '请填写此项',
    '入力してください',
    'Vui lòng điền mục này',
    'Please complete this field',
    '이 항목을 입력하세요',
    'এই ঘরটি পূরণ করুন',
    'โปรดกรอกข้อมูลนี้',
    'Completa este campo',
    'Bitte dieses Feld ausfüllen',
  ],
  mismatch: [
    '邮箱地址不匹配',
    'メールアドレスが一致しません',
    'Email không khớp',
    'Email addresses do not match',
    '이메일 주소가 일치하지 않습니다',
    'ইমেল ঠিকানা মেলেনি',
    'อีเมลไม่ตรงกัน',
    'El correo no coincide',
    'E-Mail-Adressen stimmen nicht überein',
  ],
  noFile: [
    '文件暂不可用',
    'ファイルは現在利用できません',
    'Tệp hiện không có sẵn',
    'File currently unavailable',
    '파일을 사용할 수 없습니다',
    'ফাইলটি এখন পাওয়া যাচ্ছে না',
    'ไฟล์ยังไม่พร้อมใช้งาน',
    'Archivo no disponible',
    'Datei derzeit nicht verfügbar',
  ],
  copiedHelp: [
    '请长按选择并复制',
    '長押ししてコピーしてください',
    'Nhấn giữ để sao chép',
    'Press and hold to copy',
    '길게 눌러 복사하세요',
    'কপি করতে চেপে ধরুন',
    'แตะค้างเพื่อคัดลอก',
    'Mantén pulsado para copiar',
    'Zum Kopieren gedrückt halten',
  ],
  simulation: [
    '模拟操作，仅在本机生效。',
    '操作はこの端末でのみシミュレートされます。',
    'Chỉ mô phỏng trên thiết bị này.',
    'Simulated on this device only.',
    '이 기기에서만 시뮬레이션합니다.',
    'শুধু এই ডিভাইসে সিমুলেশন।',
    'จำลองการทำงานบนอุปกรณ์นี้เท่านั้น',
    'Simulación solo en este dispositivo.',
    'Simulation nur auf diesem Gerät.',
  ],
};
const preferenceKey = 'kotoriwa.locale';
export function isPreference(v: string): v is Locale | 'auto' {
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
    this.preference = v;
    try {
      if (v === 'auto') localStorage.removeItem(preferenceKey);
      else localStorage.setItem(preferenceKey, v);
    } catch {}
  }
  t = (key: string) => {
    const dict: Record<string, string> = dictionaries[this.current];
    return Object.hasOwn(dict, key) ? dict[key]! : (extra[key]?.[locales.indexOf(this.current)] ?? key);
  };
  number = (n: number, digits = 1) =>
    new Intl.NumberFormat(this.code, { useGrouping: false, minimumIntegerDigits: digits }).format(n);
  amount = (n: number) =>
    new Intl.NumberFormat(this.code, {
      style: 'currency',
      currency: 'JPY',
      maximumFractionDigits: 0,
    }).format(n);
  date = (time: number, monthOnly = false) =>
    new Intl.DateTimeFormat(this.code, {
      timeZone: 'Asia/Tokyo',
      calendar: 'gregory',
      year: 'numeric',
      month: monthOnly ? 'long' : 'short',
      ...(monthOnly ? {} : { day: 'numeric' }),
    }).format(time);
  time = (time: number) =>
    new Intl.DateTimeFormat(this.code, {
      timeZone: 'Asia/Tokyo',
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    }).format(time);
}
