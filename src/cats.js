// Categories → subcategories (PLAN_1.0.2.md). A venue has one category and any number of subcategories.
// The admin can add subcategories from owners' suggestions (table subcats); those keys are "x<id>".
// A filter (category or subcategory) with no visible venue is not shown anywhere.

export const CATS = ["beauty", "spa", "health", "food", "auto", "sport", "edu", "fun", "home", "pets"];
export const CAT_ICON = { beauty: "💇‍♀️", spa: "💆", health: "🩺", food: "🍽", auto: "🚗", sport: "🏋️", edu: "📚", fun: "🎳", home: "🛠", pets: "🐾" };
export const CAT_NAMES = {
  ru: { beauty: "Красота", spa: "Массаж и SPA", health: "Здоровье", food: "Еда", auto: "Авто", sport: "Спорт", edu: "Обучение", fun: "Досуг", home: "Дом и техника", pets: "Питомцы и прочее" },
  uz: { beauty: "Go'zallik", spa: "Massaj va SPA", health: "Salomatlik", food: "Ovqatlanish", auto: "Avto", sport: "Sport", edu: "Ta'lim", fun: "Dam olish", home: "Uy va texnika", pets: "Uy hayvonlari va boshqa" },
};

// [key, ru, uz, keywords (ru/uz/en, lower-case stems)]
const S = (k, ru, uz, kw) => ({ k, ru, uz, kw });
export const SUBS = {
  beauty: [
    S("barber", "Барбершоп", "Barbershop", /барбер|барбершоп|муж\S* стрижк|бород|sartarosh|barber/),
    S("hair", "Стрижка и окрашивание", "Soch turmagi va bo'yash", /парикмах|стрижк|подстри|окраш|колорист|укладк|soch|hair/),
    S("nails", "Маникюр и педикюр", "Manikyur va pedikyur", /маникюр|педикюр|ногт|nail|manikyur|pedikyur|tirnoq/),
    S("brows", "Брови и ресницы", "Qosh va kipriklar", /бров|ресниц|ламинир|qosh|kiprik|brow|lash/),
    S("cosmo", "Косметолог", "Kosmetolog", /косметол|чистк\S* лиц|пилинг|kosmetolog|cosmetolog/),
    S("epil", "Эпиляция", "Epilyatsiya", /эпиляц|депиляц|шугаринг|epilyats|depilyats|shugaring|laser hair/),
    S("makeup", "Визажист", "Vizajist", /визаж|макияж|vizaj|makiyaj|makeup/),
    S("tattoo", "Тату и пирсинг", "Tatu va pirsing", /тату|пирсинг|tatu|pirsing|tattoo|piercing/),
  ],
  spa: [
    S("massage", "Массаж", "Massaj", /массаж|massaj|massage/),
    S("spa", "SPA", "SPA", /(?<!\p{L})спа(?!\p{L})|\bspa\b/u),
    S("sauna", "Баня и сауна", "Hammom va sauna", /бан[яи]|саун|хаммам|hammom|sauna/),
  ],
  health: [
    S("dent", "Стоматология", "Stomatologiya", /стомат|зуб|дантист|stomatolog|tish|dentist/),
    S("therapist", "Врач-терапевт", "Terapevt", /терапевт|врач|доктор|клиник|terapevt|shifokor|doktor|klinika/),
    S("kids_doc", "Детский врач", "Bolalar shifokori", /педиатр|детск\S* врач|pediatr|bolalar shifokor/),
    S("gyn", "Гинеколог", "Ginekolog", /гинеколог|ginekolog/),
    S("psy", "Психолог", "Psixolog", /психолог|психотерап|psixolog|psycholog/),
    S("lab", "Анализы", "Tahlillar", /анализ|лаборатор|tahlil|laborator/),
    S("physio", "Физиотерапия", "Fizioterapiya", /физиотерап|реабилит|fizioterap/),
  ],
  food: [
    S("cafe", "Кафе", "Kafe", /кафе|kafe|cafe/),
    S("restaurant", "Ресторан", "Restoran", /ресторан|restoran|restaurant/),
    S("chaikhana", "Чайхана", "Choyxona", /чайхан|ошхон|choyxona|oshxona/),
    S("coffee", "Кофейня", "Qahvaxona", /кофейн|кофе|qahva|coffee/),
    S("banquet", "Банкетный зал", "To'yxona", /банкет|тойхон|свадеб|to'yxona|banket/),
  ],
  auto: [
    S("wash", "Автомойка", "Avtomoyka", /мойк|moyka|car wash/),
    S("tires", "Шиномонтаж", "Shinomontaj", /шиномон|шин[аы]|shinomontaj|vulkaniz/),
    S("service", "СТО", "Avtoservis", /(?<!\p{L})сто(?!\p{L})|автосервис|ремонт\S* (авто|машин)|avtoservis|usta/u),
    S("detailing", "Детейлинг", "Deteyling", /детейл|полировк|химчистк\S* салон|deteyling|detailing/),
    S("electric", "Автоэлектрик", "Avtoelektrik", /автоэлектр|avtoelektr/),
  ],
  sport: [
    S("fitness", "Фитнес", "Fitnes", /фитнес|трениров|тренажер|(?<!\p{L})зал(?!\p{L})|fitnes|fitness|gym/u),
    S("pool", "Бассейн", "Basseyn", /бассейн|basseyn|pool/),
    S("yoga", "Йога", "Yoga", /йог|yoga|пилатес|pilates/),
    S("fight", "Единоборства", "Yakkakurash", /бокс|карате|борьб|единоборств|дзюдо|тхэквондо|boks|karate|kurash/),
    S("football", "Футбольное поле", "Futbol maydoni", /футбол|мини-поле|futbol|football/),
    S("tennis", "Теннис и падел", "Tennis va padel", /теннис|падел|tennis|padel/),
  ],
  edu: [
    S("tutor", "Репетитор", "Repetitor", /репетит|repetitor|tutor/),
    S("lang", "Языки", "Tillar", /английск|язык|ielts|toefl|ingliz|til kurs|language/),
    S("driving", "Автошкола", "Avtomaktab", /автошкол|вождени|avtomaktab|haydovchi/),
    S("music", "Музыка", "Musiqa", /музык|гитар|фортепиан|вокал|musiqa|gitara|vokal/),
    S("it", "IT-курсы", "IT-kurslar", /програм|(?<!\p{L})it(?!\p{L})|айти|дизайн курс|dasturlash/u),
    S("kids", "Детские кружки", "Bolalar to'garaklari", /кружок|кружк|детск\S* (центр|студ)|to'garak/),
  ],
  fun: [
    S("pc_club", "Компьютерный клуб", "Kompyuter klubi", /компьютерн|киберклуб|playstation|плейстейшн|kompyuter klub/),
    S("billiards", "Бильярд", "Bilyard", /бильярд|bilyard|billiard/),
    S("bowling", "Боулинг", "Bouling", /боулинг|bouling|bowling/),
    S("quest", "Квест", "Kvest", /квест|kvest|quest/),
    S("karaoke", "Караоке", "Karaoke", /караоке|karaoke/),
    S("photo_studio", "Фотостудия", "Fotostudiya", /фотостуд|fotostud/),
  ],
  home: [
    S("phones", "Ремонт телефонов", "Telefon ta'miri", /ремонт\S* телефон|смартфон|iphone|telefon ta'mir|smartfon/),
    S("appliances", "Ремонт техники", "Texnika ta'miri", /ремонт\S* (техник|ноутбук|компьютер|холодил|стирал)|texnika ta'mir/),
    S("plumber", "Сантехник", "Santexnik", /сантехн|santexnik/),
    S("electrician", "Электрик", "Elektrik", /(?<!авто)электрик|elektrik/),
    S("cleaning", "Клининг", "Tozalash", /клининг|уборк|tozalash|cleaning/),
    S("dry_clean", "Химчистка", "Kimyoviy tozalash", /химчистк|прачечн|kimyoviy tozalash/),
  ],
  pets: [
    S("vet", "Ветклиника", "Veterinar", /ветеринар|ветклиник|veterinar/),
    S("grooming", "Груминг", "Gruming", /груминг|gruming|grooming/),
    S("tailor", "Ателье", "Atelye", /ателье|портн|пошив|atelye|tikuvchi/),
    S("shoes", "Ремонт обуви", "Poyabzal ta'miri", /обув|сапожн|poyabzal/),
    S("photographer", "Фотограф", "Fotograf", /фотограф|fotograf/),
    S("lawyer", "Юрист", "Yurist", /юрист|нотариус|адвокат|yurist|notarius/),
  ],
};

// category keywords (for the search text and free registration): its own words + all of its subcategories
const CAT_KW = {
  beauty: /салон|красот|beauty|go'?zallik/, spa: /(?<!\p{L})спа(?!\p{L})|(?<!\p{L})spa(?!\p{L})/u, health: /здоров|медиц|salomat/, food: /еда|покушать|поесть|столик|стол на|бронь стол|ovqat|stol/,
  auto: /авто|машин|avto|mashina|car/, sport: /спорт|sport/, edu: /курс|обучен|урок|kurs|dars|ta'lim/, fun: /досуг|развлеч|отдых|dam olish/,
  home: /ремонт|мастер на дом|ta'mir/, pets: /питом|собак|кошк|hayvon/,
};

export const isCat = c => CATS.includes(c);
export const subKeys = cat => (SUBS[cat] || []).map(s => s.k);

// "barber,nails" ↔ ["barber", "nails"]
export const parseSubs = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
export const joinSubs = a => [...new Set(a)].slice(0, 30).join(",");

// old categories (≤ 1.0.1) → new {category, subs}
export const OLD = { barber: ["beauty", "barber"], nails: ["beauty", "nails"], beauty: ["beauty", null], food: ["food", null], auto: ["auto", null],
  health: ["health", null], edu: ["edu", null], sport: ["sport", null], other: [null, null] };

// free text → {category, subs[]} by keywords (no AI). Subcategories win: "маникюр" → beauty/nails.
export function guessCat(text) {
  const s = String(text || "").toLowerCase();
  const subs = [];
  let cat = null;
  for (const c of CATS) for (const x of SUBS[c]) if (x.kw.test(s)) { if (!cat) cat = c; if (c === cat) subs.push(x.k); }
  if (!cat) for (const c of CATS) if (CAT_KW[c].test(s)) { cat = c; break; }
  return { category: cat, subs };
}

// extra subcategories added by the admin: [{key, cat, ru, uz}]
export async function extraSubs(env) {
  try { return (await env.DB.prepare("SELECT key, cat, ru, uz FROM subcats ORDER BY created").all()).results || []; }
  catch { return []; }   // table not migrated yet
}
// every subcategory of a category, built-in first: [{k, ru, uz}]
export function subsOf(cat, extra = []) {
  return [...(SUBS[cat] || []).map(({ k, ru, uz }) => ({ k, ru, uz })), ...extra.filter(x => x.cat === cat).map(x => ({ k: x.key, ru: x.ru, uz: x.uz }))];
}
export const subName = (lang, cat, k, extra = []) => subsOf(cat, extra).find(x => x.k === k)?.[lang === "uz" ? "uz" : "ru"] || null;
export const catName = (lang, c) => CAT_NAMES[lang === "uz" ? "uz" : "ru"][c] || (lang === "uz" ? "Toifa tanlanmagan" : "Без категории");

// the filter tree for clients: only categories / subcategories that have visible venues.
// venues = [{category, subs}] of open venues. → [{k, icon, ru, uz, n, subs: [{k, ru, uz, n}]}]
export function catTree(venues, extra = []) {
  const nc = {}, ns = {};
  for (const v of venues) {
    if (!isCat(v.category)) continue;
    nc[v.category] = (nc[v.category] || 0) + 1;
    for (const k of parseSubs(v.subs)) ns[v.category + ":" + k] = (ns[v.category + ":" + k] || 0) + 1;
  }
  return CATS.filter(c => nc[c]).map(c => ({ k: c, icon: CAT_ICON[c], ru: CAT_NAMES.ru[c], uz: CAT_NAMES.uz[c], n: nc[c],
    subs: subsOf(c, extra).filter(x => ns[c + ":" + x.k]).map(x => ({ ...x, n: ns[c + ":" + x.k] })) }));
}
// the full list for owners (registration / settings): every category and subcategory
export const fullTree = (extra = []) => CATS.map(c => ({ k: c, icon: CAT_ICON[c], ru: CAT_NAMES.ru[c], uz: CAT_NAMES.uz[c], subs: subsOf(c, extra) }));
