// Notifications push, sans dépendance : chiffrement (RFC 8291), signature du serveur (RFC 8292) et choix de ce qui mérite d'être annoncé.
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';
import { affinite, motifsDe, nettoyerProfil, profilVide, texteCherche } from './public/affinite.js';

const JOUR = 86_400_000;
const ECART = 3 * 3600_000;       // au plus une annonce de nouvelles offres toutes les trois heures
const ANCIENNETE = 15 * JOUR;     // une offre repérée aujourd'hui mais publiée depuis longtemps n'est pas une nouvelle
const RAPPELS = [1, 3];           // jours restants auxquels rappeler une date limite
const b64 = b => Buffer.from(b).toString('base64url');

// ---------------------------------------------------------------- protocole

/** Paire de clés qui identifie ce serveur auprès des services de notification. */
export function creerCles() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y, d } = privateKey.export({ format: 'jwk' });
  return { x, y, d };
}
export const clePublique = ({ x, y }) => b64(Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]));

export function chiffrer(texte, { p256dh, auth }, { ephemere, sel = randomBytes(16) } = {}) {
  const ecdh = createECDH('prime256v1'), navigateur = Buffer.from(p256dh, 'base64url');
  if (ephemere) ecdh.setPrivateKey(ephemere); else ecdh.generateKeys();
  const ici = ecdh.getPublicKey(), hkdf = (cle, sel, info, n) => Buffer.from(hkdfSync('sha256', cle, sel, info, n));
  const base = hkdf(ecdh.computeSecret(navigateur), Buffer.from(auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), navigateur, ici]), 32);
  const c = createCipheriv('aes-128-gcm', hkdf(base, sel, 'Content-Encoding: aes128gcm\0', 16), hkdf(base, sel, 'Content-Encoding: nonce\0', 12));
  const entete = Buffer.alloc(5);
  entete.writeUInt32BE(4096);
  entete[4] = ici.length;
  return Buffer.concat([sel, entete, ici, c.update(texte, 'utf8'), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
}

export function signer(endpoint, cles, contact, maintenant = Date.now()) {
  const partie = o => b64(JSON.stringify(o));
  const corps = `${partie({ typ: 'JWT', alg: 'ES256' })}.${partie({ aud: new URL(endpoint).origin, exp: Math.floor(maintenant / 1000) + 12 * 3600, sub: contact })}`;
  const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', ...cles }, format: 'jwk' });
  return `vapid t=${corps}.${b64(sign('sha256', Buffer.from(corps), { key, dsaEncoding: 'ieee-p1363' }))}, k=${clePublique(cles)}`;
}

/** Envoie une notification. Renvoie false quand l'abonnement n'existe plus : il est à oublier. */
export async function pousser(abonne, message, cles, contact) {
  const r = await fetch(abonne.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000), body: chiffrer(JSON.stringify(message), abonne),
    headers: { TTL: '86400', Urgency: 'normal', 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'aes128gcm', Authorization: signer(abonne.endpoint, cles, contact) },
  });
  await r.body?.cancel();
  if (r.status === 404 || r.status === 410) return false;
  if (!r.ok) throw new Error(`le service de notification a répondu ${r.status}`);
  return true;
}

// ---------------------------------------------------------------- abonnements

// Les services de Chrome, Edge, Firefox et Safari. Une autre adresse ferait de ce serveur un relais vers n'importe où.
const SERVICES = /^(fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com|([\w-]+\.)*push\.apple\.com)$/;
export function serviceConnu(endpoint) {
  try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && !u.username && SERVICES.test(u.hostname) && endpoint.length < 1500; } catch { return false; }
}
const octets = (s, n) => typeof s === 'string' && s.length < 200 && Buffer.from(s, 'base64url').length === n;
const cles = (v, max, long) => Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.length <= long).slice(0, max) : [];

/** Demande du navigateur -> abonné, ou null si elle est irrecevable. L'ancien garde la trace de ce qui a déjà été annoncé. */
export function lireAbonne(d, ancien, maintenant = Date.now()) {
  if (!serviceConnu(d?.endpoint) || !octets(d.p256dh, 65) || Buffer.from(d.p256dh, 'base64url')[0] !== 4 || !octets(d.auth, 16)) return null;
  return {
    endpoint: d.endpoint, p256dh: d.p256dh, auth: d.auth, nouvelles: d.nouvelles !== false, limites: d.limites !== false,
    mots: cles(d.mots, 50, 60), profil: nettoyerProfil(d.profil), masquees: cles(d.masquees, 60, 60), gardees: cles(d.gardees, 200, 600),
    depuis: ancien?.depuis ?? maintenant, annonce: ancien?.annonce ?? 0, rappels: ancien?.rappels ?? {}, essai: ancien?.essai ?? 0,
  };
}

// ---------------------------------------------------------------- quoi annoncer

const lieu = o => (o.communes.length ? o.communes : o.iles.length ? o.iles : o.archipels).join(', ');
const pluriel = n => n > 1 ? 's' : '';

/**
 * Ce qu’il faut annoncer à un abonné : liste de { message, suite }. suite est à noter une fois l’envoi réussi.
 * offres : telles que la page les montre. contexte : { jour, contrats, sources, maintenant }.
 */
export function aAnnoncer(a, offres, { jour, contrats, sources, maintenant = Date.now() }) {
  const messages = [];
  const reste = o => Math.round((Date.parse(o.limite) - Date.parse(jour)) / JOUR);
  const ouverte = o => !o.retiree && !o.termine && !(o.limite && reste(o) < 0);

  if (a.nouvelles && maintenant - a.annonce >= ECART && (a.mots.length || !profilVide(a.profil))) {
    const motifs = motifsDe(a.mots);
    const neuves = offres.filter(o => o.vu > a.depuis && o.ts > maintenant - ANCIENNETE && ouverte(o) && !a.masquees.includes(o.source)
      && (!profilVide(a.profil) && affinite(o, a.profil) === 2 || motifs.length && motifs.some(m => m.re.test(texteCherche(o, contrats, sources)))));
    if (neuves.length) {
      const [o] = neuves;
      messages.push({
        message: neuves.length === 1 ? { titre: o.titre, texte: ['Nouvelle offre', o.employeur, lieu(o)].filter(Boolean).join(' · '), cle: o.cle, sujet: 'nouvelles' }
          : { titre: `${neuves.length} nouvelles offres pour vous`, texte: neuves.slice(0, 3).map(x => x.titre).join('\n') + (neuves.length > 3 ? `\net ${neuves.length - 3} autre${pluriel(neuves.length - 3)}` : ''), sujet: 'nouvelles' },
        suite: { depuis: Math.max(...neuves.map(x => x.vu)), annonce: maintenant },
      });
    }
  }
  if (a.limites) {
    const gardees = new Set(a.gardees);
    for (const o of offres) {
      if (!gardees.has(o.cle) || !o.limite || !ouverte(o)) continue;
      const n = reste(o), palier = RAPPELS.find(p => n <= p), fait = a.rappels[o.cle];
      // Une date limite repoussée par l'employeur relance les rappels.
      if (palier == null || fait?.limite === o.limite && fait.palier <= palier) continue;
      const quand = n === 0 ? 'aujourd’hui, dernier jour' : n === 1 ? 'demain' : `dans ${n} jours`;
      messages.push({ message: { titre: `Candidature à envoyer ${quand}`, texte: [o.titre, o.employeur].filter(Boolean).join(' · '), cle: o.cle, sujet: `limite-${o.cle}` }, suite: { rappel: [o.cle, { limite: o.limite, palier }] } });
    }
  }
  return messages;
}

/** Note ce qui vient d'être annoncé, et oublie les rappels d'offres qui ne sont plus enregistrées. */
export function noterAnnonce(a, { rappel, ...champs }) {
  Object.assign(a, champs);
  if (rappel) a.rappels[rappel[0]] = rappel[1];
  a.rappels = Object.fromEntries(Object.entries(a.rappels).filter(([cle]) => a.gardees.includes(cle)));
}
