// LES JOURS — ceux du foyer, à Paris, et en toutes lettres pour la réponse.
//
// Un modèle dit « hier », « ce soir », « lundi » ; l'app compte en jours ISO.
// Le serveur accepte les mots simples, refuse le reste, et répond toujours le
// jour en toutes lettres : c'est ce qui permet au foyer de voir l'erreur avant
// de valider.

const ISO = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });
const LONG = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });

export const JOUR_MS = 86_400_000;
export const FENETRE_JOURS = 14;

export const aujourdhui = (maintenant: number): string => ISO.format(new Date(maintenant));

export const decaler = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + n * JOUR_MS).toISOString().slice(0, 10);

const ecart = (a: string, b: string): number => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / JOUR_MS);

export function enLettres(iso: string): string {
  return LONG.format(new Date(`${iso}T12:00:00Z`));
}

const MOTS: Record<string, number> = { "avant-hier": -2, hier: -1, "aujourd'hui": 0, aujourdhui: 0, "ce soir": 0, "ce midi": 0, demain: 1 };

/** Un jour ISO à quinze jours au plus d'aujourd'hui, ou une erreur dite. */
export function lireJour(texte: string | undefined, maintenant: number): { jour: string } | { erreur: string } {
  const auj = aujourdhui(maintenant);
  if (texte === undefined || texte.trim() === "") return { jour: auj };
  const t = texte.trim().toLowerCase().replace(/’/g, "'");
  if (t in MOTS) return { jour: decaler(auj, MOTS[t]!) };
  // `Date.parse` fait du 31 février un 3 mars : un jour lisible se relit pareil.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(Date.parse(`${t}T12:00:00Z`)) || decaler(t, 0) !== t) {
    return { erreur: `jour « ${texte} » illisible : donne AAAA-MM-JJ (aujourd'hui : ${auj}), ou omets-le pour aujourd'hui` };
  }
  if (Math.abs(ecart(t, auj)) > FENETRE_JOURS) {
    return { erreur: `jour ${t} trop loin d'aujourd'hui (${auj}) : quinze jours au plus` };
  }
  return { jour: t };
}

export function ilYa(depuis: number, maintenant: number): string {
  const min = Math.round((maintenant - depuis) / 60_000);
  if (min < 2) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 36) return `il y a ${h} h`;
  return `il y a ${Math.round(h / 24)} jours`;
}
