// Notifications de cet appareil : accord du navigateur, puis critères déposés sur le serveur ʻOhipa, qui prévient même page fermée.

const json = async (chemin, method, corps) => {
  const r = await fetch(chemin, { method, body: corps && JSON.stringify(corps) }), rep = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(rep.erreur ?? `réponse ${r.status}`), { code: r.status });
  return rep;
};
const enregistrement = () => navigator.serviceWorker.getRegistration();

/** Pourquoi cet appareil ne peut pas recevoir de notifications ; vide s'il le peut. */
export function empechement() {
  if (!isSecureContext) return 'Les notifications demandent une adresse en https://.';
  if ('PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator)
    return Notification.permission === 'denied' ? 'Ce navigateur bloque les notifications de ʻOhipa. Autorisez-les dans les réglages du site, puis revenez ici.' : '';
  return /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
    ? 'Sur iPhone et iPad, installez d’abord ʻOhipa : Partager, puis « Sur l’écran d’accueil ». Ouvrez-le ensuite depuis son icône.'
    : 'Ce navigateur ne sait pas recevoir de notifications.';
}

async function deposer(abonnement, criteres) {
  const { endpoint, keys } = abonnement.toJSON();
  await json('/api/abonnement', 'PUT', { endpoint, ...keys, ...criteres });
}

const memeCle = (abonnement, cle) => {
  const k = abonnement.options.applicationServerKey;
  return !k || btoa(String.fromCharCode(...new Uint8Array(k))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === cle;
};

/** Abonne l'appareil, ou met à jour ses critères. À appeler depuis un clic la première fois : le navigateur demande l'accord. */
export async function activer(criteres) {
  if (await Notification.requestPermission() !== 'granted') throw new Error('le navigateur n’a pas donné son accord');
  await navigator.serviceWorker.ready;
  const { pushManager } = await enregistrement(), { cle } = await json('/api/cle-push', 'GET');
  let a = await pushManager.getSubscription();
  if (a && !memeCle(a, cle)) { await a.unsubscribe(); a = null; }   // le serveur a été réinstallé avec de nouvelles clés
  a ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
  await deposer(a, criteres);
}

/** Efface l'abonnement sur le serveur, puis dans le navigateur. */
export async function desactiver() {
  const a = await (await enregistrement())?.pushManager.getSubscription();
  if (!a) return;
  await json('/api/abonnement', 'DELETE', { endpoint: a.endpoint });
  await a.unsubscribe();
}

export async function essayer() {
  const a = await (await enregistrement())?.pushManager.getSubscription();
  if (!a) throw new Error('cet appareil n’est plus abonné');
  await json('/api/essai', 'POST', { endpoint: a.endpoint });
}
