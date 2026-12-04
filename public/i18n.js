const STRINGS = {
  de: {
    search: 'Haltestelle suchen, z. B. Kronenplatz',
    searchLabel: 'Haltestelle',
    searching: 'Suche …',
    noResults: 'Keine Haltestelle für „{q}“ gefunden.',
    saved: 'Gespeichert',
    recent: 'Zuletzt angesehen',
    emptySaved: 'Such eine Haltestelle und tipp auf den Stern – sie erscheint dann hier mit den nächsten Abfahrten.',
    back: 'Zurück',
    save: 'Speichern',
    unsave: 'Gespeichert',
    allLines: 'Alle Linien',
    allDirections: 'Alle Richtungen',
    now: 'jetzt',
    min: 'min',
    inMin: 'in {n} min',
    inHours: 'in {h} h {m} min',
    cancelled: 'Fällt aus',
    platform: 'Gleis {p}',
    noDepartures: 'In nächster Zeit keine Abfahrten für diese Auswahl.',
    loading: 'Abfahrten werden geladen …',
    errorStale: 'KVV gerade nicht erreichbar – du siehst die letzten Daten.',
    errorEmpty: 'KVV gerade nicht erreichbar. Prüf deine Verbindung und versuch es erneut.',
    retry: 'Erneut versuchen',
    updated: 'Aktualisiert vor {s} s',
    updatedNow: 'Gerade aktualisiert',
    refresh: 'Aktualisieren',
    scheduledOnly: 'Fahrplanzeit, keine Echtzeit',
    removeSaved: 'Entfernen',
  },
  en: {
    search: 'Search a stop, e.g. Kronenplatz',
    searchLabel: 'Stop',
    searching: 'Searching …',
    noResults: 'No stop found for “{q}”.',
    saved: 'Saved',
    recent: 'Recently viewed',
    emptySaved: 'Search a stop and tap the star – it will show up here with its next departures.',
    back: 'Back',
    save: 'Save',
    unsave: 'Saved',
    allLines: 'All lines',
    allDirections: 'All directions',
    now: 'now',
    min: 'min',
    inMin: 'in {n} min',
    inHours: 'in {h} h {m} min',
    cancelled: 'Cancelled',
    platform: 'Platform {p}',
    noDepartures: 'No departures coming up for this selection.',
    loading: 'Loading departures …',
    errorStale: 'Can’t reach KVV right now – showing the last data.',
    errorEmpty: 'Can’t reach KVV right now. Check your connection and try again.',
    retry: 'Try again',
    updated: 'Updated {s}s ago',
    updatedNow: 'Just updated',
    refresh: 'Refresh',
    scheduledOnly: 'Timetable time, no live data',
    removeSaved: 'Remove',
  },
  tr: {
    search: 'Durak ara, örn. Kronenplatz',
    searchLabel: 'Durak',
    searching: 'Aranıyor …',
    noResults: '“{q}” için durak bulunamadı.',
    saved: 'Kayıtlı',
    recent: 'Son baktıkların',
    emptySaved: 'Bir durak arayıp yıldıza dokun – burada sıradaki kalkışlarıyla birlikte görünecek.',
    back: 'Geri',
    save: 'Kaydet',
    unsave: 'Kayıtlı',
    allLines: 'Tüm hatlar',
    allDirections: 'Tüm yönler',
    now: 'şimdi',
    min: 'dk',
    inMin: '{n} dk sonra',
    inHours: '{h} sa {m} dk sonra',
    cancelled: 'İptal',
    platform: 'Peron {p}',
    noDepartures: 'Bu seçim için yakın zamanda kalkış yok.',
    loading: 'Kalkışlar yükleniyor …',
    errorStale: 'KVV’ye şu an ulaşılamıyor – son veriler gösteriliyor.',
    errorEmpty: 'KVV’ye şu an ulaşılamıyor. Bağlantını kontrol edip tekrar dene.',
    retry: 'Tekrar dene',
    updated: '{s} sn önce güncellendi',
    updatedNow: 'Az önce güncellendi',
    refresh: 'Yenile',
    scheduledOnly: 'Tarife saati, canlı veri yok',
    removeSaved: 'Kaldır',
  },
};

const LANG_KEY = 'kvv.lang';
const supported = Object.keys(STRINGS);

function detect() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (supported.includes(saved)) return saved;
  } catch { /* storage unavailable */ }
  const nav = (navigator.language || 'de').slice(0, 2).toLowerCase();
  return supported.includes(nav) ? nav : 'de';
}

let current = detect();

export const getLang = () => current;

export function setLang(lang) {
  if (!supported.includes(lang)) return;
  current = lang;
  document.documentElement.lang = lang;
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* ignore */ }
}

export function t(key, vars = {}) {
  const s = STRINGS[current][key] ?? STRINGS.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}
