// The offline QA bundle and the explicit StoreKit fallback keep their old navigation.
export const readerMode = typeof document !== 'undefined' &&
  !!document.querySelector?.('meta[name="kotoriwa-reader"]');
export const hiddenCommerce = /^(A03|M(?:0[1-8]|1[012])|U0[2-6]|P0[2-5]|D04|D15|membership|storePay|restoreStore|storeUpdate|order-.*)$/;
export const missingAccount:Record<string,string>={
  ja:'登録済みのメールアドレスでログインしてください。',zh:'请使用已注册的邮箱登录。',
  en:'Sign in with a registered email address.',vi:'Đăng nhập bằng email đã đăng ký.',
  ko:'등록된 이메일로 로그인해 주세요.',bn:'নিবন্ধিত ইমেল দিয়ে লগ ইন করুন।',
  th:'กรุณาเข้าสู่ระบบด้วยอีเมลที่ลงทะเบียนไว้',es:'Inicia sesión con un correo registrado.',
  de:'Melde dich mit einer registrierten E-Mail-Adresse an.'
};
