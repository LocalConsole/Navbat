// Terms and privacy, shown inside the app (also offline). Same text as the pages /terms and /privacy of the server.
// [heading, ...paragraphs]; a paragraph starting with "• " is a list item.
export const LEGAL = {
  ru: {
    terms: { title: "Условия использования", date: "Редакция от 09.12.2026", parts: [
      ["Коротко", "• Сервис бесплатный. Пользоваться можно с 16 лет.", "• Заведения сами добавляют и обновляют свои данные и отвечают за них. Navbat не оказывает услуги заведений."],
      ["Запрещено", "• Выдуманные заведения, обман клиентов, оскорбительные отзывы, массовые ложные жалобы. Такие заведения и отзывы скрываются или удаляются.",
        "• Заведение, на которое пожаловались несколько клиентов, временно скрывается до проверки администратором."],
      ["Записи и брони", "• Оценку можно поставить только после визита, одну на запись.", "• Бронь стола держится в пределах времени, которое указало заведение. Если планы изменились — отмените бронь в «Мои записи», чтобы стол достался другим."],
    ] },
    privacy: { title: "Политика конфиденциальности", date: "Редакция от 09.12.2026", parts: [
      ["Какие данные мы храним", "• В приложении — случайный номер аккаунта (без Telegram), в боте — Telegram ID, имя и username.",
        "• Имя и номер телефона — для записи (заведение звонит по нему).", "• Ваши записи и брони: заведение, услуга или стол, число гостей, дата и время; оценки, отзывы и жалобы.",
        "• Для владельцев — данные заведения, в том числе точку на карте, логотип, столы.", "• Токен push-уведомлений телефона."],
      ["Местоположение", "Используется только на телефоне, чтобы показать места рядом, и на сервер не отправляется."],
      ["Кто видит данные", "Ваше имя и телефон видит только заведение, в которое вы записались. Оценки и отзывы видят все. Мы не продаём и не передаём данные третьим лицам. Данные хранятся у Cloudflare, push-уведомления доставляет Google Firebase. Связь зашифрована (HTTPS)."],
      ["Возраст", "Сервис для пользователей от 16 лет."],
      ["Удаление", "«Ещё» → «Удалить все данные». В боте — команда /delete_my_data. Удаляется всё: аккаунт, имя, телефон, записи, отзывы, жалобы, заведения. Из базы — сразу, из резервных копий — в течение 30 дней."],
    ] },
  },
  uz: {
    terms: { title: "Foydalanish shartlari", date: "09.12.2026 tahriri", parts: [
      ["Qisqacha", "• Xizmat bepul, 16 yoshdan.", "• Muassasalar o'z ma'lumotlarini o'zlari qo'shadi va ular uchun o'zlari javob beradi."],
      ["Taqiqlanadi", "• Soxta muassasalar, aldov, haqoratli fikrlar, ommaviy yolg'on shikoyatlar.", "• Bir nechta mijoz shikoyat qilgan muassasa administrator tekshiruvigacha yashiriladi."],
      ["Yozuv va bronlar", "• Baho faqat tashrifdan keyin, har bir yozuvga bitta.", "• Stol broni muassasa ko'rsatgan vaqt ichida saqlanadi. Rejalar o'zgarsa — «Yozuvlarim»da bekor qiling."],
    ] },
    privacy: { title: "Maxfiylik siyosati", date: "09.12.2026 tahriri", parts: [
      ["Nimalarni saqlaymiz", "• Ilova akkaunti raqami yoki Telegram ID, ism, telefon (yozilish uchun).", "• Yozuv va bronlaringiz: muassasa, xizmat yoki stol, mehmonlar soni, sana va vaqt; baho, fikr va shikoyatlar.",
        "• Muassasa egalari uchun — muassasa ma'lumotlari, xaritadagi nuqta, logotip, stollar.", "• Push-xabarlar tokeni."],
      ["Joylashuv", "Faqat telefonda ishlatiladi va serverga yuborilmaydi."],
      ["Kim ko'radi", "Ism va telefoningizni faqat siz yozilgan muassasa ko'radi; baho va fikrlarni hamma ko'radi. Ma'lumotlar uchinchi shaxslarga berilmaydi."],
      ["Yosh", "Xizmat 16 yoshdan katta foydalanuvchilar uchun."],
      ["O'chirish", "«Yana» → «Barcha ma'lumotlarni o'chirish» yoki botda /delete_my_data. Hammasi o'chiriladi: bazadan darhol, zaxira nusxalardan — 30 kun ichida."],
    ] },
  },
};
