export const missingAccount:Record<string,string>={
  ja:'登録済みのメールアドレスでログインしてください。',zh:'请使用已注册的邮箱登录。',
  en:'Sign in with a registered email address.',vi:'Đăng nhập bằng email đã đăng ký.',
  ko:'등록된 이메일로 로그인해 주세요.',bn:'নিবন্ধিত ইমেল দিয়ে লগ ইন করুন।',
  th:'กรุณาเข้าสู่ระบบด้วยอีเมลที่ลงทะเบียนไว้',es:'Inicia sesión con un correo registrado.',
  de:'Melde dich mit einer registrierten E-Mail-Adresse an.'
};

export const accessMessage:Record<string,[string,string,string]>={
  ja:['現在、学習を開始できません','ログイン中のアカウントをご確認ください。','利用状況を再確認'],
  zh:['暂时无法开始学习','请确认当前登录的账号是否正确。','重新检查学习权限'],
  en:['Learning is unavailable','Check that you’re signed in to the right account.','Check access again'],
  ko:['지금은 학습을 시작할 수 없습니다','로그인한 계정을 확인해 주세요.','학습 권한 다시 확인'],
  vi:['Chưa thể bắt đầu học','Vui lòng kiểm tra tài khoản đang đăng nhập.','Kiểm tra lại quyền truy cập'],
  bn:['এখন শেখা শুরু করা যাচ্ছে না','সঠিক অ্যাকাউন্টে লগ ইন করেছেন কি না দেখুন।','আবার যাচাই করুন'],
  th:['ยังไม่สามารถเริ่มเรียนได้','ตรวจสอบว่าคุณเข้าสู่ระบบด้วยบัญชีที่ถูกต้อง','ตรวจสอบสิทธิ์อีกครั้ง'],
  es:['Aprendizaje no disponible','Comprueba que has iniciado sesión con la cuenta correcta.','Volver a comprobar el acceso'],
  de:['Lernen derzeit nicht möglich','Prüfe, ob du mit dem richtigen Konto angemeldet bist.','Zugriff erneut prüfen']
};

export const accessHints:Record<string,[string,string,string,string,string,string]>={
  zh:["学习资格尚未生效，生效后将自动检查。","学习资格已撤销，请联系支持人员。","当前账号的学习权限已暂停。","账号关联需要核对，请联系支持人员。","当前没有有效的学习资格，请确认登录邮箱。","这门课程暂时无法打开，请重新打开课程目录。"],
  ja:["利用開始前です。開始時刻に利用状況を再確認します。","利用資格が取り消されました。サポートにお問い合わせください。","このアカウントの学習は停止中です。","アカウントの連携状況を確認する必要があります。サポートにお問い合わせください。","現在有効な利用資格がありません。ログインしたメールアドレスをご確認ください。","このコースは現在利用できません。コース一覧を開き直してください。"],
  en:["Access begins later. We’ll check again when it starts.","Access was revoked. Contact support.","Learning is paused for this account.","Contact support to check your account connection.","No active access. Check your sign-in email.","This course is unavailable. Reopen the course list."],
  vi:["Quyền học chưa có hiệu lực. Ứng dụng sẽ kiểm tra lại khi đến hạn.","Quyền học đã bị thu hồi. Hãy liên hệ hỗ trợ.","Tài khoản này đang bị tạm dừng học.","Hãy liên hệ hỗ trợ để kiểm tra liên kết tài khoản.","Bạn chưa có quyền học hợp lệ. Hãy kiểm tra email đăng nhập.","Khóa học này hiện không khả dụng. Hãy mở lại danh sách khóa học."],
  ko:["아직 이용 시작 전입니다. 시작 시 다시 확인합니다.","이용 권한이 취소되었습니다. 고객 지원에 문의하세요.","이 계정의 학습이 일시 중지되었습니다.","계정 연결 확인을 위해 고객 지원에 문의하세요.","현재 학습 권한이 없습니다. 로그인한 이메일을 확인하세요.","이 강좌를 이용할 수 없습니다. 강좌 목록을 다시 열어 주세요."],
  bn:["শেখার সময় এখনও শুরু হয়নি। শুরু হলে আবার যাচাই করা হবে।","প্রবেশাধিকার প্রত্যাহার করা হয়েছে। সহায়তা নিন।","এই অ্যাকাউন্টে শেখা সাময়িকভাবে বন্ধ আছে।","অ্যাকাউন্ট সংযোগ যাচাই করতে সহায়তা নিন।","বর্তমানে শেখার অনুমতি নেই। লগইনের ইমেল দেখুন।","এই কোর্সটি এখন পাওয়া যাচ্ছে না। কোর্স তালিকা আবার খুলুন।"],
  th:["ยังไม่ถึงเวลาเริ่มใช้งาน ระบบจะตรวจสอบอีกครั้งเมื่อถึงเวลา","สิทธิ์ถูกยกเลิกแล้ว โปรดติดต่อฝ่ายช่วยเหลือ","บัญชีนี้ถูกระงับการเรียนชั่วคราว","โปรดติดต่อฝ่ายช่วยเหลือเพื่อตรวจสอบการเชื่อมโยงบัญชี","ยังไม่มีสิทธิ์เรียน โปรดตรวจสอบอีเมลที่ใช้เข้าสู่ระบบ","คอร์สนี้ไม่พร้อมใช้งาน โปรดเปิดรายการคอร์สอีกครั้ง"],
  es:["Tu acceso aún no ha comenzado. Se comprobará al comenzar.","Se ha revocado tu acceso. Contacta con soporte.","El acceso de esta cuenta está suspendido.","Contacta con soporte para revisar la vinculación de tu cuenta.","No tienes acceso activo. Comprueba el correo con el que iniciaste sesión.","Este curso no está disponible. Vuelve a abrir la lista de cursos."],
  de:["Dein Zugang beginnt später. Er wird zum Start erneut geprüft.","Dein Zugang wurde widerrufen. Bitte kontaktiere den Support.","Der Zugang für dieses Konto wurde gesperrt.","Bitte lass die Kontoverknüpfung vom Support prüfen.","Kein aktiver Zugang. Prüfe deine Anmeldeadresse.","Dieser Kurs ist nicht verfügbar. Öffne die Kursliste erneut."]
};
