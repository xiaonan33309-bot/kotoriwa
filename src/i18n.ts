import { locales, resolveLocale, type Locale } from './policies';
import { courseText } from './v2copy';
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
  ...courseText,
  restore: [
    "恢复购买",
    "購入を復元",
    "Khôi phục giao dịch",
    "Restore purchases",
    "구입 항목 복원",
    "কেনাকাটা পুনরুদ্ধার করুন",
    "กู้คืนการซื้อ",
    "Restaurar compras",
    "Käufe wiederherstellen",
  ],
  buyApple: [
    "通过 App Store 购买",
    "App Storeで購入",
    "Mua trên App Store",
    "Buy on the App Store",
    "App Store에서 구입",
    "App Store থেকে কিনুন",
    "ซื้อผ่าน App Store",
    "Comprar en el App Store",
    "Im App Store kaufen",
  ],
  restored: [
    "会员状态已更新",
    "会員情報を更新しました",
    "Đã cập nhật gói thành viên",
    "Membership updated",
    "이용권을 업데이트했습니다",
    "সদস্যপদ হালনাগাদ হয়েছে",
    "อัปเดตสิทธิ์แล้ว",
    "Membresía actualizada",
    "Mitgliedschaft aktualisiert",
  ],
  storeError: [
    "当前无法购买，请稍后再试。",
    "現在購入できません。しばらくしてからお試しください。",
    "Hiện không thể mua. Vui lòng thử lại sau.",
    "Purchases are currently unavailable. Try again later.",
    "지금은 구매할 수 없습니다. 나중에 다시 시도하세요.",
    "এখন কেনা যাচ্ছে না। পরে চেষ্টা করুন।",
    "ยังซื้อไม่ได้ โปรดลองอีกครั้งภายหลัง",
    "Compra no disponible. Inténtalo más tarde.",
    "Kauf derzeit nicht möglich. Versuche es später erneut.",
  ],
  verifyLater: [
    "付款状态尚未确认，请恢复购买，勿重复付款。",
    "支払いを確認できません。再購入せず「購入を復元」をお試しください。",
    "Chưa xác nhận giao dịch. Hãy khôi phục, đừng mua lại.",
    "Payment unconfirmed. Restore purchases before trying again.",
    "결제 미확인. 다시 구매하지 말고 구입 항목을 복원하세요.",
    "পেমেন্ট নিশ্চিত হয়নি। আবার না কিনে পুনরুদ্ধার করুন।",
    "ยังไม่ยืนยันการชำระเงิน โปรดกู้คืนการซื้อ อย่าซื้อซ้ำ",
    "Pago sin confirmar. Restaura las compras antes de volver a pagar.",
    "Zahlung unbestätigt. Stelle zuerst deine Käufe wieder her.",
  ],
  awaitApple: [
    "正在等待购买确认，请勿重复购买。",
    "購入の承認待ちです。再購入しないでください。",
    "Đang chờ xác nhận. Đừng mua lại.",
    "Purchase pending. Do not purchase again.",
    "구입 승인 대기 중입니다. 다시 구매하지 마세요.",
    "অনুমোদনের অপেক্ষায়। আবার কিনবেন না।",
    "รอยืนยันการซื้อ โปรดอย่าซื้อซ้ำ",
    "Compra pendiente. No repitas la compra.",
    "Kauf ausstehend. Bitte nicht erneut kaufen.",
  ],
  alreadyBought: [
    "该月已购买",
    "購入済みの月です",
    "Đã mua tháng này",
    "Month already purchased",
    "이미 구매한 달입니다",
    "এই মাসের জন্য কেনা হয়েছে",
    "ซื้อเดือนนี้แล้ว",
    "Mes ya comprado",
    "Monat bereits gekauft",
  ],
  storeReview: [
    "订单需要人工核对，请联系客服。",
    "注文の確認が必要です。サポートにご連絡ください。",
    "Liên hệ hỗ trợ để xác minh đơn hàng.",
    "Contact support to check this order.",
    "주문 확인은 고객 지원팀에 문의하세요.",
    "অর্ডার যাচাই করতে যোগাযোগ করুন।",
    "ติดต่อฝ่ายช่วยเหลือเพื่อตรวจสอบคำสั่งซื้อ",
    "Contacta con soporte para verificar el pedido.",
    "Bitte kontaktiere den Support zu dieser Bestellung.",
  ],
  checkMonth: [
    "请重新选择月份",
    "対象月を選び直してください",
    "Vui lòng chọn lại tháng",
    "Select the month again",
    "이용 월을 다시 선택하세요",
    "মাস আবার বেছে নিন",
    "โปรดเลือกเดือนอีกครั้ง",
    "Vuelve a elegir el mes",
    "Monat erneut auswählen",
  ],
  refundApple: [
    "App Store 购买请在 reportaproblem.apple.com 申请退款，结果以苹果审核为准。",
    "App Storeでの購入は reportaproblem.apple.com から返金を申請できます。返金の可否はAppleが審査します。",
    "Yêu cầu hoàn tiền tại reportaproblem.apple.com. Apple xét duyệt yêu cầu.",
    "Request a refund at reportaproblem.apple.com. Apple reviews the request.",
    "reportaproblem.apple.com에서 환불을 요청하세요. Apple에서 검토합니다.",
    "reportaproblem.apple.com থেকে ফেরতের আবেদন করুন। Apple পর্যালোচনা করবে।",
    "ขอเงินคืนที่ reportaproblem.apple.com โดย Apple จะพิจารณาคำขอ",
    "Solicita un reembolso en reportaproblem.apple.com. Apple revisa la solicitud.",
    "Beantrage eine Erstattung auf reportaproblem.apple.com. Apple prüft deine Anfrage.",
  ],
  closeError: [
    "无法确认删除申请，请稍后重试。",
    "削除申請を確認できません。後でもう一度お試しください。",
    "Chưa thể xác nhận yêu cầu xóa. Hãy thử lại sau.",
    "Unable to confirm deletion. Try again later.",
    "삭제 요청을 확인하지 못했습니다. 잠시 후 다시 시도하세요.",
    "মোছার আবেদন নিশ্চিত হয়নি। পরে চেষ্টা করুন।",
    "ยังยืนยันคำขอลบไม่ได้ โปรดลองอีกครั้งภายหลัง",
    "No se pudo confirmar la solicitud. Inténtalo más tarde.",
    "Löschantrag nicht bestätigt. Bitte später erneut versuchen.",
  ],
  closeImpact: [
    "删除账号会停止访问，并请求删除关联的 IPPO 学员账号和学习记录，无法撤销。独立订阅的 IPPO 个人账号会保留。不会自动退款。",
    "利用を停止し、連携先のIPPO学習アカウントと学習履歴の削除も依頼します。元には戻せません。別途個人で契約中のIPPOアカウントは残ります。自動返金はありません。",
    "Quyền truy cập sẽ bị khóa và IPPO được yêu cầu xóa tài khoản học tập cùng lịch sử đã liên kết. Không thể hoàn tác. Tài khoản IPPO có đăng ký riêng vẫn được giữ. Không tự động hoàn tiền.",
    "Access ends and we request deletion of the linked IPPO learner account and history. This cannot be undone. A separately subscribed IPPO account remains. There is no automatic refund.",
    "이용이 중지되고 연결된 IPPO 학습 계정 및 기록 삭제가 요청됩니다. 되돌릴 수 없습니다. 별도 구독 중인 IPPO 개인 계정은 유지됩니다. 자동 환불되지 않습니다.",
    "প্রবেশ বন্ধ হবে এবং সংযুক্ত IPPO শিক্ষার্থী অ্যাকাউন্ট ও ইতিহাস মুছতে বলা হবে। এটি আর ফেরানো যাবে না। আলাদা IPPO সাবস্ক্রিপশনের অ্যাকাউন্ট থাকবে। স্বয়ংক্রিয়ভাবে টাকা ফেরত দেওয়া হবে না।",
    "ระบบจะหยุดการเข้าถึงและขอลบบัญชีผู้เรียน IPPO ที่เชื่อมไว้พร้อมประวัติ ย้อนกลับไม่ได้ บัญชี IPPO ส่วนตัวที่สมัครแยกไว้ยังคงอยู่ ไม่มีการคืนเงินอัตโนมัติ",
    "Se cerrará el acceso y se solicitará eliminar la cuenta de estudiante vinculada en IPPO y su historial. Es irreversible. Se conserva tu cuenta personal con suscripción independiente a IPPO. No hay reembolso automático.",
    "Der Zugriff endet. Wir beantragen auch die Löschung des verknüpften IPPO-Lernkontos samt Verlauf. Das lässt sich nicht rückgängig machen. Ein privates IPPO-Konto mit eigenem Abo bleibt bestehen. Es erfolgt keine automatische Erstattung.",
  ],
  freshAuth: [
    "为保障安全，登录超过 5 分钟需重新登录后再申请。",
    "ログインから5分を過ぎた場合は、再ログイン後にお申し込みください。",
    "Nếu đã đăng nhập hơn 5 phút, hãy đăng nhập lại trước khi yêu cầu.",
    "Sign in again if you last signed in over five minutes ago.",
    "로그인 후 5분이 지났다면 다시 로그인한 후 신청하세요.",
    "পাঁচ মিনিট পার হলে আবার সাইন ইন করে আবেদন করুন।",
    "หากเข้าสู่ระบบเกิน 5 นาที โปรดเข้าสู่ระบบอีกครั้งก่อนขอลบ",
    "Si han pasado más de 5 minutos, vuelve a iniciar sesión antes de solicitarlo.",
    "Nach mehr als fünf Minuten bitte erneut anmelden und dann die Löschung beantragen.",
  ],
  closePending: [
    "个人资料已删除，访问已停止。其他删除手续仍在处理中。请保留申请编号。",
    "プロフィールを削除し、アクセスを停止しました。残りの削除手続きは対応中です。受付番号をお控えください。",
    "Đã xóa hồ sơ và khóa truy cập. Các bước còn lại đang được xử lý. Hãy giữ mã yêu cầu.",
    "Your profile has been removed and access has stopped. Further deletion steps are pending. Keep your reference number.",
    "프로필을 삭제하고 이용을 중지했습니다. 남은 삭제 절차는 처리 중입니다. 접수 번호를 보관하세요.",
    "প্রোফাইল মুছে দিয়েছি এবং প্রবেশ বন্ধ করেছি। বাকি কাজ চলছে। আবেদন নম্বরটি রাখুন।",
    "ลบโปรไฟล์และระงับการเข้าถึงแล้ว ขั้นตอนที่เหลืออยู่ระหว่างดำเนินการ โปรดเก็บเลขคำขอไว้",
    "Se eliminó el perfil y se cerró el acceso. El resto sigue en trámite. Guarda la referencia.",
    "Profil entfernt und Zugang beendet. Weitere Schritte stehen noch aus. Bitte die Vorgangsnummer aufbewahren.",
  ],
  closeDone: [
    "已删除 Kotoriwa 账号。",
    "ことりわのアカウントを削除しました。",
    "Đã xóa tài khoản Kotoriwa.",
    "Your Kotoriwa account has been deleted.",
    "코토리와 계정을 삭제했습니다.",
    "কোতোরিওয়া অ্যাকাউন্ট মুছে দেওয়া হয়েছে।",
    "ลบบัญชี Kotoriwa แล้ว",
    "Se eliminó tu cuenta de Kotoriwa.",
    "Dein Kotoriwa-Konto wurde gelöscht.",
  ],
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
