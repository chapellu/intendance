// La boîte aux lettres, côté app — T216. Le serveur est dans `serveur/`
// (T214) ; sa conception, dans `serveur/CONCEPTION.md`.
//
// CE QUE CLAUDE DÉPOSE N'EST JAMAIS UN FAIT. La boîte garde des propositions ;
// l'app les relève, les montre en clair, et c'est un doigt qui les accepte.
// Tout ce fichier est donc défensif : une proposition qui ne se lit pas est
// ignorée, jamais devinée — elle vient d'un modèle de langue, par un serveur
// qu'un autre que nous pourrait un jour faire mentir.

export type Repas = "petit-dejeuner" | "dejeuner" | "gouter" | "diner";

export interface ArticlePropose {
  nom: string;
  quantite?: number;
  unite?: string;
  /** L'id du catalogue, quand Claude l'a trouvé (`chercher_ingredient`). */
  ingredient?: string;
}

export type ContenuPropose =
  | { type: "a-la-liste"; articles: ArticlePropose[] }
  | {
      type: "cuisson";
      plat: string;
      recette?: string;
      parts?: number;
      repas?: Repas;
      jour: string;
      remplacements?: { de: string; par: string }[];
      note?: string;
    }
  | { type: "pas-ce-midi"; jour: string }
  | { type: "plus-de"; ingredients: { nom: string; ingredient?: string }[] }
  | { type: "achats"; articles: ArticlePropose[]; ou?: string };

export type Proposition = ContenuPropose & {
  id: string;
  creeeLe: number;
  /** Le nom de la conversation qui l'a déposée. */
  par: string;
  /** La phrase entendue. */
  dit?: string;
};

/* ───────────────────────────────────────────────────────── la lecture */

const txt = (v: unknown, max = 200): string | undefined =>
  typeof v === "string" && v.trim() && v.length <= max ? v.trim() : undefined;
const JOUR = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Une vraie date du calendrier : « 2026-99-99 » a la forme, pas le sens. */
const jourValide = (v: unknown): string | undefined => {
  const m = typeof v === "string" ? JOUR.exec(v) : null;
  if (!m) return undefined;
  const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!);
  return d.getFullYear() === +m[1]! && d.getMonth() === +m[2]! - 1 && d.getDate() === +m[3]! ? (v as string) : undefined;
};
/** Les ids du serveur : un préfixe et du base64url (`nouvelId`). */
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const REPAS: readonly string[] = ["petit-dejeuner", "dejeuner", "gouter", "diner"];

/** `{ a: undefined }` n'est pas `{}` pour `exactOptionalPropertyTypes` : les
 *  champs qui peuvent manquer manquent vraiment. */
type Sans<T> = { [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};
function sans<T extends object>(o: T): Sans<T> {
  for (const k of Object.keys(o)) if ((o as Record<string, unknown>)[k] === undefined) delete (o as Record<string, unknown>)[k];
  return o as Sans<T>;
}

function lireArticle(v: unknown): ArticlePropose | null {
  const a = v as Record<string, unknown> | null;
  const nom = txt(a?.["nom"], 120);
  if (!a || !nom) return null;
  const q = a["quantite"];
  return sans({
    nom,
    quantite: typeof q === "number" && Number.isFinite(q) && q > 0 && q <= 10_000 ? q : undefined,
    unite: txt(a["unite"], 40),
    ingredient: txt(a["ingredient"], 80),
  });
}

function lireArticles(v: unknown): ArticlePropose[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 20) return null;
  const l = v.map(lireArticle);
  return l.every((x): x is ArticlePropose => !!x) ? l : null;
}

/** Une proposition telle que la boîte l'a rendue, ou `null`. */
export function lireProposition(v: unknown): Proposition | null {
  const p = v as Record<string, unknown> | null;
  if (!p || typeof p !== "object") return null;
  const id = typeof p["id"] === "string" && ID.test(p["id"]) ? p["id"] : undefined;
  const creeeLe = p["creeeLe"];
  if (!id || typeof creeeLe !== "number" || p["statut"] !== "en-attente") return null;
  const tete = sans({ id, creeeLe, par: txt(p["par"], 120) ?? "Claude", dit: txt(p["dit"], 200) });
  switch (p["type"]) {
    case "a-la-liste": {
      const articles = lireArticles(p["articles"]);
      return articles ? { ...tete, type: "a-la-liste", articles } : null;
    }
    case "achats": {
      const articles = lireArticles(p["articles"]);
      return articles ? { ...tete, ...sans({ type: "achats" as const, articles, ou: txt(p["ou"], 120) }) } : null;
    }
    case "pas-ce-midi": {
      const jour = jourValide(p["jour"]);
      return jour ? { ...tete, type: "pas-ce-midi", jour } : null;
    }
    case "plus-de": {
      const l = Array.isArray(p["ingredients"]) && p["ingredients"].length <= 20 ? p["ingredients"].map(lireArticle) : null;
      if (!l?.length || !l.every((x): x is ArticlePropose => !!x)) return null;
      return { ...tete, type: "plus-de", ingredients: l.map((a) => sans({ nom: a.nom, ingredient: a.ingredient })) };
    }
    case "cuisson": {
      const plat = txt(p["plat"], 120);
      const jour = jourValide(p["jour"]);
      if (!plat || !jour) return null;
      const parts = p["parts"];
      const repas = typeof p["repas"] === "string" && REPAS.includes(p["repas"]) ? (p["repas"] as Repas) : undefined;
      const remp = Array.isArray(p["remplacements"])
        ? p["remplacements"]
            .map((r) => {
              const x = r as Record<string, unknown> | null;
              const de = txt(x?.["de"], 120);
              const par = txt(x?.["par"], 120);
              return de && par ? { de, par } : null;
            })
            .filter((r): r is { de: string; par: string } => !!r)
            .slice(0, 20)
        : undefined;
      return {
        ...tete,
        ...sans({
          type: "cuisson" as const,
          plat,
          jour,
          recette: txt(p["recette"], 80),
          parts: typeof parts === "number" && Number.isInteger(parts) && parts > 0 && parts <= 50 ? parts : undefined,
          repas,
          remplacements: remp?.length ? remp : undefined,
          note: txt(p["note"], 200),
        }),
      };
    }
    default:
      return null;
  }
}

/** La réponse de `GET /api/boite/propositions`, propositions illisibles écartées. */
export function lirePropositions(v: unknown): { propositions: Proposition[]; ecartees: number } {
  const brutes = (v as { propositions?: unknown } | null)?.propositions;
  if (!Array.isArray(brutes)) throw new Error("réponse sans « propositions »");
  // UN ID, UNE PROPOSITION. Deux fois le même id, c'est une boîte qui ment ou
  // qui bégaie : la seconde est écartée — sinon accepter l'une rangerait l'autre.
  const vus = new Set<string>();
  const propositions = brutes
    .slice(0, 100)
    .map(lireProposition)
    .filter((p): p is Proposition => !!p && !vus.has(p.id) && !!vus.add(p.id));
  return { propositions, ecartees: brutes.length - propositions.length };
}

/* ─────────────────────────────────────────────────── l'envoi de la liste */

export interface LigneEnvoyee {
  id?: string;
  nom: string;
  quantite?: string;
  rayon?: string;
}

export interface ListeEnvoyee {
  /** L'empreinte du contenu : deux envois égaux n'en font qu'un. */
  version: string;
  jour?: string;
  texte: string;
  lignes: LigneEnvoyee[];
}

/** cyrb53 — une empreinte rapide et synchrone, pas un secret : elle ne sert
 *  qu'à ne pas renvoyer deux fois la même liste. */
export function empreinte(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * La liste telle que Claude la lit : ce qui reste à acheter, rayon par rayon,
 * et le texte « Copier pour Carrefour » tel quel.
 *
 * LA VERSION NE DÉPEND QUE DU CONTENU, et pas de l'heure : rouvrir l'app sans
 * que rien n'ait changé ne réécrit rien sur le serveur.
 */
export function listePourLaBoite(lignes: readonly LigneEnvoyee[], texte: string, jour?: string): ListeEnvoyee {
  const l = lignes.slice(0, 300).map((x) =>
    sans({
      id: x.id?.slice(0, 80),
      nom: x.nom.slice(0, 120) || "?",
      quantite: x.quantite?.slice(0, 40),
      rayon: x.rayon?.slice(0, 40),
    }),
  );
  const t = texte.slice(0, 20_000);
  return sans({ version: empreinte(JSON.stringify([jour ?? "", t, l])), jour, texte: t, lignes: l });
}

/* ──────────────────────────────────────────── d'un nom à un ingrédient */

/**
 * Ce qu'un article proposé devient dans l'app.
 *
 * L'ID DE CLAUDE N'EST CRU QUE S'IL EXISTE ICI. Le serveur refuse déjà les ids
 * inconnus de SON catalogue ; l'app revérifie contre le sien — les deux
 * peuvent avoir une version d'écart. Sinon le nom se cherche (la recherche de
 * « + Ajouter », T181) ; et sans rien de proche, il devient un produit nouveau,
 * comme dans le panneau.
 */
export function resoudre(
  a: { nom: string; ingredient?: string },
  connus: readonly { id: string; nom: string }[],
  chercher: (cherche: string) => { exacts: readonly { id: string }[] },
  aliases: Readonly<Record<string, string>>,
  idDuNom: (nom: string) => string,
): { ingredient: string; nouveau: boolean } {
  const canon = (id: string): string => aliases[id] ?? id;
  if (a.ingredient) {
    const id = canon(a.ingredient);
    if (connus.some((c) => c.id === id)) return { ingredient: id, nouveau: false };
  }
  const trouve = chercher(a.nom).exacts[0];
  if (trouve) return { ingredient: canon(trouve.id), nouveau: false };
  return { ingredient: idDuNom(a.nom) || "article", nouveau: true };
}

/** Au-delà, un nombre de paquets est un malentendu (« 500 » pour 500 g). */
export const UNITES_MAX = 50;

/** Combien d'unités d'achat : une quantité sans unité, ou en pièces, compte
 *  des paquets ; « 500 g » se range comme un paquet. La carte montre ce
 *  nombre-là, pas un autre : c'est lui que le doigt accepte. */
const enPieces = (unite?: string): boolean =>
  !unite || /^(pi[eè]ces?|paquets?|bo[iî]tes?|sachets?|bouteilles?|unit[ée]s?|pots?|briques?)$/i.test(unite);

export function unitesDe(a: ArticlePropose): number {
  if (!a.quantite) return 1;
  if (enPieces(a.unite)) return Math.max(1, Math.min(UNITES_MAX, Math.round(a.quantite)));
  return 1;
}

/** Ce qui sera écrit n'est pas ce qui a été dit : « 500 g » devient un
 *  paquet, « 1 g » aussi, « 1000 » est plafonné. La carte le dit alors. */
export const compteAutrement = (a: ArticlePropose): boolean =>
  a.quantite !== undefined && (!enPieces(a.unite) || unitesDe(a) !== a.quantite);

/** « 2 paquets », « 500 g », « » — ce qu'on lit sur la carte. */
export const quantiteDite = (a: ArticlePropose): string =>
  a.quantite ? `${String(a.quantite).replace(".", ",")}${a.unite ? ` ${a.unite}` : ""}` : "";

/* ─────────────────────────────────────────────────── ce que dit la carte */

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const REPAS_DIT: Record<Repas, string> = {
  "petit-dejeuner": "au petit déjeuner",
  dejeuner: "à midi",
  gouter: "au goûter",
  diner: "au dîner",
};

/** « aujourd'hui », « hier », « demain », sinon « mardi 22/12 ». */
export function jourDit(jour: string, aujourdhui: string): string {
  const [a, m, j] = jour.split("-").map(Number);
  const [a0, m0, j0] = aujourdhui.split("-").map(Number);
  const d = new Date(a!, m! - 1, j!);
  const ecart = Math.round((d.getTime() - new Date(a0!, m0! - 1, j0!).getTime()) / 86_400_000);
  if (ecart === 0) return "aujourd’hui";
  if (ecart === -1) return "hier";
  if (ecart === 1) return "demain";
  return `${JOURS[d.getDay()]} ${String(j).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** « 18 h 02 » — l'heure d'une relève ou d'un envoi. */
export const heureDe = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Le titre d'une carte, en une ligne. `nomDuPlat` traduit un id de recette. */
export function titreDe(p: Proposition, aujourdhui: string, nomDuPlat: (id: string) => string | null = () => null): string {
  switch (p.type) {
    case "a-la-liste":
      return `À la liste : ${p.articles.map((a) => a.nom).join(", ")}`;
    case "achats":
      return `Acheté${p.ou ? ` (${p.ou})` : ""} : ${p.articles.map((a) => a.nom).join(", ")}`;
    case "plus-de":
      return `Plus de ${p.ingredients.map((a) => a.nom).join(", ")}`;
    case "pas-ce-midi":
      return `Pas de déjeuner à la maison ${jourDit(p.jour, aujourdhui)}`;
    case "cuisson": {
      const plat = (p.recette ? nomDuPlat(p.recette) : null) ?? p.plat;
      const quand = jourDit(p.jour, aujourdhui);
      return `Cuisiné : ${plat}, ${quand}${p.repas ? ` ${REPAS_DIT[p.repas]}` : ""}`;
    }
  }
}
