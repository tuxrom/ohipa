// Lecture des flux et des pages : texte, liens, dates.
// Le contenu reçu n'est pas fiable : tout est ramené à du texte brut ici.

export const FUSEAU = 'Pacific/Tahiti';

const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
  agrave: 'à', acirc: 'â', ccedil: 'ç', icirc: 'î', iuml: 'ï', ocirc: 'ô', ouml: 'ö', ugrave: 'ù', ucirc: 'û', uuml: 'ü',
  Eacute: 'É', Egrave: 'È', Ecirc: 'Ê', Agrave: 'À', Acirc: 'Â', Ccedil: 'Ç', Icirc: 'Î', Ocirc: 'Ô', oelig: 'œ', OElig: 'Œ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…', euro: '€', deg: '°', middot: '·', bull: '•' };

export function decoder(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (tout, code) => {
    if (code[0] !== '#') return ENTITES[code] ?? tout;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

/** Retire la couche XML : CDATA tel quel, le reste décodé une fois. */
function valeurXml(s) {
  return s.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map(p => p.startsWith('<![CDATA[') ? p.slice(9, -3) : decoder(p)).join('');
}

/** HTML -> texte simple sur une ligne. */
export function texte(html) {
  return decoder(html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, ' '))
    .replace(/\s+/g, ' ').trim();
}

export function abreger(s, max = 260) {
  if (s.length <= max) return s;
  return s.slice(0, max).replace(/\s+\S*$/, '').replace(/[\s,;:.–-]+$/, '') + '…';
}

function balise(bloc, ...noms) {
  for (const nom of noms) {
    const m = new RegExp(`<${nom}(?:\\s[^>]*)?>([\\s\\S]*?)</${nom}>`, 'i').exec(bloc);
    if (m && m[1].trim()) return valeurXml(m[1]).trim();
  }
  return '';
}

export function lienAbsolu(href, base) {
  try {
    const u = new URL(decoder(href.trim()), base);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch { return null; }
}

/** Identité d'un article : son adresse sans ancre ni paramètres de suivi. */
export function cleLien(lien) {
  const u = new URL(lien);
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|xtor|at_|fbclid)/i.test(k)) u.searchParams.delete(k);
  return (u.host.replace(/^www\./, '') + u.pathname.replace(/\/$/, '') + u.search).toLowerCase();
}

// ---------------------------------------------------------------- dates

const MOIS = { jan: 1, fev: 2, mar: 3, avr: 4, mai: 5, juin: 6, juil: 7, aou: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export const sansAccent = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const p2 = n => String(n).padStart(2, '0');

const formats = new Map();
/** Date et heure murales d'un instant dans un fuseau. */
function mural(ts, fuseau) {
  if (!formats.has(fuseau)) formats.set(fuseau, new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const o = Object.fromEntries(formats.get(fuseau).formatToParts(ts).map(p => [p.type, p.value]));
  return { jour: `${o.year}-${o.month}-${o.day}`, heure: `${o.hour}:${o.minute}:${o.second}` };
}

export const jourLocal = ts => mural(ts, FUSEAU).jour;

function instant(jour, heure, fuseau) {
  const utc = Date.parse(`${jour}T${heure}Z`);
  let ts = utc;
  for (let i = 0; i < 2; i++) { // deux passes pour les changements d'heure
    const m = mural(ts, fuseau);
    ts += utc - Date.parse(`${m.jour}T${m.heure}Z`);
  }
  return ts;
}

/**
 * Renvoie { ts, jourSeul } ou null. Quand la source ne donne que le jour,
 * l'article est placé au début de ce jour à Tahiti, pour garder la bonne date à l'écran.
 */
export function lireDate(brut, { fuseau = 'Europe/Paris', jourSeul = false } = {}) {
  const s = brut.trim();
  const unJour = j => { const ts = instant(j, '00:00:00', FUSEAU); return Number.isNaN(ts) ? null : { ts, jourSeul: true }; };
  let m;
  if ((m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) return unJour(`${m[3]}-${p2(m[2])}-${p2(m[1])}`);
  if ((m = /(\d{1,2})(?:er)?[\s-]+([a-z]+)\.?[\s-]+(\d{4})$/.exec(sansAccent(s)))) {
    const cle = Object.keys(MOIS).find(k => m[2].startsWith(k));
    if (cle) return unJour(`${m[3]}-${p2(MOIS[cle])}-${p2(m[1])}`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return unJour(s);
  if ((m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/.exec(s))) {
    const ts = instant(m[1], m[2] + (m[3] ?? ':00'), fuseau);
    return Number.isNaN(ts) ? null : { ts, jourSeul: false };
  }
  const ts = Date.parse(s);
  if (Number.isNaN(ts)) return null;
  if (/00:00:00 (\+0000|GMT|Z)$/.test(s)) return unJour(mural(ts, 'UTC').jour);
  const chezEux = mural(ts, fuseau);
  if (jourSeul || chezEux.heure === '00:00:00') return unJour(chezEux.jour);
  return { ts, jourSeul: false };
}

/** Un jour écrit en français ou en chiffres -> « 2027-01-15 », sinon null. */
export function lireJour(brut) {
  const d = brut && lireDate(String(brut).trim().replace(/^(?:le|au|du)\s+/i, '').replace(/^(\d{1,2})-(\d{1,2})-(\d{4})$/, '$1/$2/$3'));
  return d ? jourLocal(d.ts) : null;
}

// ---------------------------------------------------------------- flux

export function lireFlux(xml, base) {
  const res = [];
  for (const [, , bloc] of xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
    const href = balise(bloc, 'link') || /<link\b[^>]*href=["']([^"']+)/i.exec(bloc)?.[1] || '';
    res.push({
      titre: texte(balise(bloc, 'title')),
      lien: href && lienAbsolu(href, base),
      resume: texte(balise(bloc, 'description', 'summary')),
      contenu: texte(balise(bloc, 'content:encoded', 'content', 'description')),
      date: balise(bloc, 'pubDate', 'published', 'dc:date', 'updated'),
    });
  }
  return res;
}
