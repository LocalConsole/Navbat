// All texts, Russian and Uzbek.
const ru = {
  appName: "Navbat",
  // onboarding
  obHi: "Запись онлайн\nбез звонков", obSub: "Барбершопы, салоны, мастера и врачи рядом с вами. Запишитесь за минуту — или примите записи в своё заведение.",
  obLang: "Язык", obAge: "Мне есть 16 лет", obTerms: "Принимаю условия использования и политику конфиденциальности",
  obTermsLink: "Условия", obPrivacyLink: "Политика", obGo: "Начать", obHave: "Уже пользуюсь Navbat", obRecover: "Ввести код восстановления",
  obTg: "Войти через Telegram-бота", obNet: "Нужен интернет для первого входа", obPoints: ["Запись за минуту, без звонков", "Напоминание за час до визита", "Своё заведение — бесплатно"],
  recTitle: "Код восстановления", recSub: "Код из 12 символов показывало приложение на старом телефоне («Ещё» → «Код восстановления»).", recBad: "Код не найден",
  // tabs
  tFind: "Найти", tMy: "Мои записи", tOwn: "Заведение", tMore: "Ещё",
  // find
  hello: "Куда запишемся?", search: "Барбершоп, салон, адрес…", all: "Все", near: "Рядом", list: "Список", map: "Карта",
  none: "Ничего не нашлось", noneSub: "Попробуйте другую категорию или слово", from: n => `от ${n}`, km: k => k < 1 ? `${Math.round(k * 100) * 10} м` : `${k.toFixed(1)} км`,
  locDenied: "Разрешите доступ к местоположению, чтобы видеть места рядом", locOff: "Местоположение используется только на телефоне и никуда не отправляется",
  offline: "Нет интернета — показываю сохранённое", syncing: "Обновляю…", noPoint: "Без точки на карте", mapFail: "Карта не загрузилась",
  // venue
  services: "Услуги", hours: "Часы работы", about: "О заведении", call: "Позвонить", route: "Маршрут", reviews: "Отзывы", noReviews: "Отзывов пока нет",
  paused: "Заведение сейчас не принимает записи", onCheck: "Заведение на проверке — запись временно закрыта", off: "выходной", ownerReply: "Ответ заведения",
  complain: "Пожаловаться", complainQ: "Что не так?", complained: "Жалоба отправлена. Мы проверим заведение.", reviewsN: n => `${n} ${pl(n, "отзыв", "отзыва", "отзывов")}`,
  reasons: { nosuch: "Такого места нет", fraud: "Обман / мошенничество", rude: "Грубость", wrong: "Неверные данные", other: "Другое" },
  share: "Поделиться",
  // booking
  pickDay: "День", pickTime: "Время", noSlots: "На этот день свободного времени нет", noDays: "Нет свободных дней", bookAt: t => `Записаться на ${t}`, chooseTime: "Выберите время",
  confirm: "Подтвердите запись", yourName: "Ваше имя", yourPhone: "Телефон", phoneHint: "Заведение позвонит по этому номеру, если что-то изменится",
  book: "Записаться", booked: "Вы записаны!", bookedSub: "Напомним за час до визита.", queued: "Запись отправится, когда появится интернет",
  when: "Когда", where: "Где", what: "Услуга", done: "Готово", today: "Сегодня", tomorrow: "Завтра", offlineSlots: "Без интернета время может быть уже занято — проверим при отправке.",
  eTaken: "Это время только что заняли — выберите другое", eMine: "У вас уже есть запись на это время", eLimit: "Слишком много активных записей", ePhone: "Проверьте номер телефона", eName: "Укажите имя",
  // my
  myNone: "Записей пока нет", myNoneSub: "Выберите место и удобное время — это займёт минуту", findBtn: "Найти место", upcoming: "Ближайшие", history: "Прошедшие и отменённые",
  cancel: "Отменить", cancelQ: "Отменить запись?", cancelled: "Запись отменена", stCancC: "вы отменили", stCancV: "отменило заведение", stDone: "прошла", stNoShow: "не пришли", stPending: "ожидает отправки",
  rate: "Оценить", rateQ: "Как всё прошло?", rateText: "Пара слов (по желанию)", send: "Отправить", rated: "Спасибо за оценку!", reviewed: "оценено",
  // owner
  ownPitch: "Клиенты записываются сами — без звонков и переписок", ownL1: "Бесплатно, настройка за 2 минуты", ownL2: "Уведомление о каждой записи", ownL3: "Клиенту — напоминание за час",
  addVenue: "Добавить заведение", myVenues: "Мои заведения", addMore: "Ещё заведение", todayN: n => `${n} сегодня`,
  segBook: "Записи", segSvc: "Услуги", segRev: "Отзывы", segSet: "Настройки", dayEmpty: "На этот день записей нет", dayOff: "Выходной день",
  noShow: "Не пришёл", noShowQ: "Отметить, что клиент не пришёл?", fromApp: "из приложения", client: "Клиент", write: "Написать",
  accepting: "Принимает записи", pausedS: "На паузе", link: "Ссылка для клиентов", copy: "Скопировать", copied: "Скопировано", qr: "QR-код", printCard: "Карточка для печати",
  svcName: "Название", svcDur: "Длительность, мин", svcPrice: "Цена, сум", addSvc: "Добавить услугу", save: "Сохранить", saved: "Сохранено", del: "Удалить", delSvcQ: "Удалить услугу?", lastSvc: "Нужна хотя бы одна услуга",
  info: "Информация", name: "Название", cat: "Категория", city: "Город", address: "Адрес", phone: "Телефон", desc: "Описание для клиентов", logo: "Логотип", logoUp: "Выбрать фото", logoDel: "Убрать",
  week: "График", dayOn: "Рабочий день", brk: "Перерыв", noBrk: "Без перерыва", rules: "Правила записи", step: "Шаг сетки, мин", cap: "Клиентов одновременно", lead: "Записываться не позже чем за", horizon: "Запись вперёд на",
  leadM: m => m === 0 ? "сразу" : m < 60 ? `${m} мин` : m < 1440 ? `${m / 60} ч` : `${m / 1440} дн.`, days: n => `${n} дн.`,
  point: "Точка на карте", pointSet: "Поставить точку", pointChange: "Изменить точку", pointHint: "Нажмите на карту, где находится вход. Клиенты увидят вас в «Рядом».", myLoc: "Где я", pointSaved: "Точка сохранена",
  delVenue: "Удалить заведение", delVenueQ: "Удалить заведение? Будущие записи отменятся, клиенты получат уведомление.", deletedV: "Заведение удалено",
  pause: "Поставить на паузу", resume: "Снова принимать записи",
  regTitle: "Новое заведение", regSvcHint: "Хотя бы одна услуга: название, длительность, цена", create: "Создать заведение", created: "Заведение готово!", createdSub: "Отправьте ссылку клиентам или распечатайте QR-код.",
  need: "Заполните название, телефон и хотя бы одну услугу", reply: "Ответить", replyQ: "Ответ на отзыв", replied: "Ответ сохранён", ownerOnline: "Управление заведением работает только с интернетом",
  // more
  inbox: "Уведомления", inboxNone: "Пока пусто", lang: "Язык", theme: "Тема", themeSys: "Как в системе", themeLight: "Светлая", themeDark: "Тёмная",
  profile: "Профиль", recCode: "Код восстановления", recCodeSub: "Запишите код: с ним можно войти в свой аккаунт на новом телефоне. Старый код перестаёт работать.", recShow: "Показать новый код",
  tg: "Telegram", tgLinked: "Связано с Telegram", tgLink: "Связать с Telegram", tgLinkSub: "Записи и уведомления будут и в боте, и в приложении.", tgOpen: "Открыть бота", tgCode: "У меня есть код из бота", tgCodeSub: "Отправьте боту /app и введите 6 цифр.", tgDone: "Аккаунт связан с Telegram",
  privacy: "Политика конфиденциальности", terms: "Условия использования", support: "Поддержка", delAll: "Удалить все данные", delAllQ: "Удалить все ваши данные навсегда? Аккаунт, записи, отзывы, заведения — всё. Отменить нельзя.", delAllYes: "Удалить навсегда", delAllDone: "Все данные удалены",
  version: v => `Версия ${v}`, logout: "Выйти", logoutQ: "Выйти? Без кода восстановления в этот аккаунт будет не вернуться.",
  // common
  err: "Что-то пошло не так. Попробуйте ещё раз", net: "Нет интернета", retry: "Повторить", back: "Назад", ok: "Хорошо", no: "Нет", yes: "Да", close: "Закрыть", min: "мин", h: "ч", sum: "сум", free: "бесплатно",
  notifTitle: "Напоминание", notifBody: (v, s, t) => `Через час: ${s} в «${v}», ${t}`,
};
const uz = {
  appName: "Navbat",
  obHi: "Onlayn yozilish\nqo'ng'iroqsiz", obSub: "Yaqin atrofdagi sartaroshxonalar, salonlar, ustalar va shifokorlar. Bir daqiqada yoziling — yoki o'z muassasangizga yozuvlarni qabul qiling.",
  obLang: "Til", obAge: "Yoshim 16 dan katta", obTerms: "Foydalanish shartlari va maxfiylik siyosatiga roziman",
  obTermsLink: "Shartlar", obPrivacyLink: "Siyosat", obGo: "Boshlash", obHave: "Navbat'dan foydalanaman", obRecover: "Tiklash kodini kiritish",
  obTg: "Telegram-bot orqali kirish", obNet: "Birinchi kirish uchun internet kerak", obPoints: ["Bir daqiqada, qo'ng'iroqsiz", "Tashrifdan bir soat oldin eslatma", "O'z muassasangiz — bepul"],
  recTitle: "Tiklash kodi", recSub: "12 belgili kodni eski telefondagi ilova ko'rsatgan («Yana» → «Tiklash kodi»).", recBad: "Kod topilmadi",
  tFind: "Topish", tMy: "Yozuvlarim", tOwn: "Muassasa", tMore: "Yana",
  hello: "Qayerga yozilamiz?", search: "Sartarosh, salon, manzil…", all: "Hammasi", near: "Yaqinda", list: "Ro'yxat", map: "Xarita",
  none: "Hech narsa topilmadi", noneSub: "Boshqa toifa yoki so'zni sinab ko'ring", from: n => `${n} dan`, km: k => k < 1 ? `${Math.round(k * 100) * 10} m` : `${k.toFixed(1)} km`,
  locDenied: "Yaqin joylarni ko'rish uchun joylashuvga ruxsat bering", locOff: "Joylashuv faqat telefonda ishlatiladi va hech qayerga yuborilmaydi",
  offline: "Internet yo'q — saqlanganini ko'rsatyapman", syncing: "Yangilanmoqda…", noPoint: "Xaritada nuqtasi yo'q", mapFail: "Xarita yuklanmadi",
  services: "Xizmatlar", hours: "Ish vaqti", about: "Muassasa haqida", call: "Qo'ng'iroq", route: "Yo'nalish", reviews: "Fikrlar", noReviews: "Hozircha fikr yo'q",
  paused: "Muassasa hozir yozuv qabul qilmayapti", onCheck: "Muassasa tekshiruvda — yozilish vaqtincha yopiq", off: "dam olish", ownerReply: "Muassasa javobi",
  complain: "Shikoyat qilish", complainQ: "Nima noto'g'ri?", complained: "Shikoyat yuborildi. Muassasani tekshiramiz.", reviewsN: n => `${n} ta fikr`,
  reasons: { nosuch: "Bunday joy yo'q", fraud: "Aldov / firibgarlik", rude: "Qo'pollik", wrong: "Noto'g'ri ma'lumot", other: "Boshqa" },
  share: "Ulashish",
  pickDay: "Kun", pickTime: "Vaqt", noSlots: "Bu kunga bo'sh vaqt yo'q", noDays: "Bo'sh kunlar yo'q", bookAt: t => `${t} ga yozilish`, chooseTime: "Vaqtni tanlang",
  confirm: "Yozuvni tasdiqlang", yourName: "Ismingiz", yourPhone: "Telefon", phoneHint: "Biror narsa o'zgarsa, muassasa shu raqamga qo'ng'iroq qiladi",
  book: "Yozilish", booked: "Siz yozildingiz!", bookedSub: "Tashrifdan bir soat oldin eslatamiz.", queued: "Yozuv internet paydo bo'lganda yuboriladi",
  when: "Qachon", where: "Qayerda", what: "Xizmat", done: "Tayyor", today: "Bugun", tomorrow: "Ertaga", offlineSlots: "Internetsiz vaqt band bo'lishi mumkin — yuborishda tekshiramiz.",
  eTaken: "Bu vaqt hozirgina band bo'ldi — boshqasini tanlang", eMine: "Bu vaqtga allaqachon yozilgansiz", eLimit: "Faol yozuvlar juda ko'p", ePhone: "Telefon raqamini tekshiring", eName: "Ismingizni kiriting",
  myNone: "Hozircha yozuv yo'q", myNoneSub: "Joy va qulay vaqtni tanlang — bir daqiqa", findBtn: "Joy topish", upcoming: "Yaqin", history: "O'tgan va bekor qilinganlar",
  cancel: "Bekor qilish", cancelQ: "Yozuv bekor qilinsinmi?", cancelled: "Yozuv bekor qilindi", stCancC: "siz bekor qildingiz", stCancV: "muassasa bekor qildi", stDone: "o'tdi", stNoShow: "kelmadingiz", stPending: "yuborilishini kutmoqda",
  rate: "Baholash", rateQ: "Hammasi qanday o'tdi?", rateText: "Bir-ikki so'z (ixtiyoriy)", send: "Yuborish", rated: "Baho uchun rahmat!", reviewed: "baholangan",
  ownPitch: "Mijozlar o'zlari yoziladi — qo'ng'iroq va yozishmalarsiz", ownL1: "Bepul, 2 daqiqada sozlanadi", ownL2: "Har bir yozuv haqida xabar", ownL3: "Mijozga bir soat oldin eslatma",
  addVenue: "Muassasa qo'shish", myVenues: "Muassasalarim", addMore: "Yana muassasa", todayN: n => `bugun ${n}`,
  segBook: "Yozuvlar", segSvc: "Xizmatlar", segRev: "Fikrlar", segSet: "Sozlamalar", dayEmpty: "Bu kunga yozuv yo'q", dayOff: "Dam olish kuni",
  noShow: "Kelmadi", noShowQ: "Mijoz kelmaganini belgilaysizmi?", fromApp: "ilovadan", client: "Mijoz", write: "Yozish",
  accepting: "Yozuv qabul qilinmoqda", pausedS: "Pauzada", link: "Mijozlar uchun havola", copy: "Nusxalash", copied: "Nusxalandi", qr: "QR-kod", printCard: "Chop etish uchun kartochka",
  svcName: "Nomi", svcDur: "Davomiyligi, daq", svcPrice: "Narxi, so'm", addSvc: "Xizmat qo'shish", save: "Saqlash", saved: "Saqlandi", del: "O'chirish", delSvcQ: "Xizmat o'chirilsinmi?", lastSvc: "Kamida bitta xizmat kerak",
  info: "Ma'lumot", name: "Nomi", cat: "Toifa", city: "Shahar", address: "Manzil", phone: "Telefon", desc: "Mijozlar uchun tavsif", logo: "Logotip", logoUp: "Rasm tanlash", logoDel: "Olib tashlash",
  week: "Jadval", dayOn: "Ish kuni", brk: "Tanaffus", noBrk: "Tanaffussiz", rules: "Yozilish qoidalari", step: "To'r qadami, daq", cap: "Bir vaqtda mijozlar", lead: "Kamida qancha oldin yozilish", horizon: "Oldindan yozilish",
  leadM: m => m === 0 ? "darhol" : m < 60 ? `${m} daq` : m < 1440 ? `${m / 60} soat` : `${m / 1440} kun`, days: n => `${n} kun`,
  point: "Xaritadagi nuqta", pointSet: "Nuqta qo'yish", pointChange: "Nuqtani o'zgartirish", pointHint: "Kirish joyini xaritada bosing. Mijozlar sizni «Yaqinda» bo'limida ko'radi.", myLoc: "Men qayerda", pointSaved: "Nuqta saqlandi",
  delVenue: "Muassasani o'chirish", delVenueQ: "Muassasa o'chirilsinmi? Kelgusi yozuvlar bekor qilinadi, mijozlarga xabar boradi.", deletedV: "Muassasa o'chirildi",
  pause: "Pauzaga qo'yish", resume: "Yana yozuv qabul qilish",
  regTitle: "Yangi muassasa", regSvcHint: "Kamida bitta xizmat: nomi, davomiyligi, narxi", create: "Muassasa yaratish", created: "Muassasa tayyor!", createdSub: "Havolani mijozlarga yuboring yoki QR-kodni chop eting.",
  need: "Nomi, telefon va kamida bitta xizmatni kiriting", reply: "Javob berish", replyQ: "Fikrga javob", replied: "Javob saqlandi", ownerOnline: "Muassasani boshqarish faqat internet bilan ishlaydi",
  inbox: "Xabarlar", inboxNone: "Hozircha bo'sh", lang: "Til", theme: "Mavzu", themeSys: "Tizimdagidek", themeLight: "Yorug'", themeDark: "Qorong'i",
  profile: "Profil", recCode: "Tiklash kodi", recCodeSub: "Kodni yozib qo'ying: u bilan yangi telefonda akkauntingizga kirish mumkin. Eski kod ishlamay qoladi.", recShow: "Yangi kodni ko'rsatish",
  tg: "Telegram", tgLinked: "Telegram bilan bog'langan", tgLink: "Telegram bilan bog'lash", tgLinkSub: "Yozuvlar va xabarlar botda ham, ilovada ham bo'ladi.", tgOpen: "Botni ochish", tgCode: "Botdan kodim bor", tgCodeSub: "Botga /app yuboring va 6 ta raqamni kiriting.", tgDone: "Akkaunt Telegram bilan bog'landi",
  privacy: "Maxfiylik siyosati", terms: "Foydalanish shartlari", support: "Yordam", delAll: "Barcha ma'lumotlarni o'chirish", delAllQ: "Barcha ma'lumotlaringiz butunlay o'chirilsinmi? Akkaunt, yozuvlar, fikrlar, muassasalar — hammasi. Qaytarib bo'lmaydi.", delAllYes: "Butunlay o'chirish", delAllDone: "Barcha ma'lumotlar o'chirildi",
  version: v => `Versiya ${v}`, logout: "Chiqish", logoutQ: "Chiqasizmi? Tiklash kodisiz bu akkauntga qaytib bo'lmaydi.",
  err: "Nimadir xato ketdi. Qaytadan urinib ko'ring", net: "Internet yo'q", retry: "Qayta urinish", back: "Orqaga", ok: "Yaxshi", no: "Yo'q", yes: "Ha", close: "Yopish", min: "daq", h: "soat", sum: "so'm", free: "bepul",
  notifTitle: "Eslatma", notifBody: (v, s, t) => `Bir soatdan keyin: «${v}», ${s}, ${t}`,
};
function pl(n, a, b, c) { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; }

export const CATS = ["barber", "beauty", "nails", "auto", "health", "edu", "sport", "other"];
export const CAT_NAMES = {
  ru: { barber: "Барбершоп", beauty: "Салон красоты", nails: "Маникюр", auto: "Авто", health: "Здоровье", edu: "Обучение", sport: "Спорт", other: "Другое" },
  uz: { barber: "Sartaroshxona", beauty: "Go'zallik saloni", nails: "Manikyur", auto: "Avto", health: "Salomatlik", edu: "Ta'lim", sport: "Sport", other: "Boshqa" },
};
export const CAT_ICON = { barber: "scissors", beauty: "star", nails: "feather", auto: "truck", health: "heart", edu: "book-open", sport: "activity", other: "grid" };
export const WD = { ru: ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"], uz: ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"] };
export const MONTHS = { ru: ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"], uz: ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"] };
export const TX = { ru, uz };
