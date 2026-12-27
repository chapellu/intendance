// LA CUISINE — ce que l'app envoie en plus de la liste : le stock, ce qui est
// déjà cuisiné, le menu de la semaine, et les plats que ce stock permet.
//
// L'APP CALCULE, LE SERVEUR RÉPÈTE. « Il reste 3 œufs » est le résultat d'un
// journal rejoué ; « les lasagnes sont faisables » aussi, passé par les filtres
// de l'app. Refaire l'un ou l'autre ici donnerait deux réponses à la même
// question. L'instantané arrive donc en phrases courtes, prêtes à lire, et sert
// à répondre — jamais à écrire : une proposition repart vers l'app, qui la
// rejuge sur son stock à elle (T228).
//
// EN LIGNES, PAS EN JSON. Un stock entier fait cent lignes ; le modèle les lit
// aussi bien et deux fois moins cher.

import * as z from "zod";
import type { Catalogue, Fiche } from "./catalogue.js";
import { mots } from "./catalogue.js";
import { decaler, enLettres } from "./jours.js";

const court = (max: number) => z.string().min(1).max(max);
const jourIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const Cuisine = z.object({
  version: court(64),
  /** Le jour du foyer au moment du calcul : la semaine part de là. */
  jour: jourIso,
  stock: z
    .array(z.object({ id: court(80), nom: court(120), reste: court(80), ou: court(40).optional(), vu: jourIso.optional() }))
    .max(400),
  /** Les restes et les fournées. `ref` désigne la ligne, le temps d'un instantané. */
  prets: z
    .array(z.object({ ref: court(80), nom: court(120), reste: court(80), ou: court(40), depuis: jourIso.optional() }))
    .max(100),
  menu: z
    .array(
      z.object({
        jour: jourIso,
        repas: z.enum(["dejeuner", "diner"]),
        etat: z.enum(["libre", "a-cuisiner", "cuisine", "reste", "dehors"]),
        recette: court(80).optional(),
        titre: court(160).optional(),
        parts: z.number().positive().max(100).optional(),
      }),
    )
    .max(60),
  plats: z
    .array(
      z.object({ id: court(80), titre: court(160), minutes: z.number().nonnegative().max(10_000).optional(), manque: z.array(court(80)).max(5) }),
    )
    .max(250),
});

export type InstantaneCuisine = z.infer<typeof Cuisine>;
export type CuisineRecue = InstantaneCuisine & { envoyeeLe: number };

/** Chaque mot demandé se retrouve dans le nom ou l'id : « œufs », « courgettes surgelées ». */
const parle = (demande: string, ...noms: string[]): boolean => {
  const d = mots(demande);
  const m = new Set(noms.flatMap((n) => mots(n.replace(/-/g, " "))));
  return d.length > 0 && d.every((x) => m.has(x));
};

export const LIEUX = ["frigo", "congelo", "placard"] as const;
export type Lieu = (typeof LIEUX)[number];
const LIEU_EN_LETTRES: Record<Lieu, string> = { frigo: "au frigo", congelo: "au congélo", placard: "au placard" };

export function direLeStock(c: InstantaneCuisine, filtre: { cherche?: string | undefined; ou?: Lieu | undefined }): string {
  const ici = (x: { nom: string; id?: string; ou?: string | undefined }) =>
    (!filtre.cherche || parle(filtre.cherche, x.nom, x.id ?? "")) && (!filtre.ou || x.ou === LIEU_EN_LETTRES[filtre.ou]);
  const stock = c.stock.filter(ici);
  const prets = c.prets.filter(ici);
  if (!stock.length && !prets.length) {
    return filtre.cherche
      ? `L'app ne compte rien qui s'appelle « ${filtre.cherche} »${filtre.ou ? ` ${LIEU_EN_LETTRES[filtre.ou]}` : ""} : il n'y en a plus, ou elle ne le suit pas.`
      : "L'app ne compte rien là.";
  }
  const lignes: string[] = [];
  if (prets.length) {
    lignes.push("Déjà cuisiné (entre crochets, la ref pour proposer_reste_fini) :");
    for (const p of prets) lignes.push(`- ${p.nom} [${p.ref}] : ${p.reste}, ${p.ou}${p.depuis ? `, du ${enLettres(p.depuis)}` : ""}`);
  }
  if (stock.length) {
    lignes.push("Ingrédients (entre crochets, l'id) :");
    for (const s of stock) lignes.push(`- ${s.nom} [${s.id}] : ${s.reste}${s.ou ? `, ${s.ou}` : ""}${s.vu ? `, compté le ${enLettres(s.vu)}` : ""}`);
  }
  return lignes.join("\n");
}

const nombre = (q: number): string => String(Math.round(q * 100) / 100).replace(".", ",");
const REPAS = { dejeuner: "midi", diner: "soir" } as const;

export function direLeMenu(c: InstantaneCuisine): string {
  if (!c.menu.length) return "Rien au menu.";
  return c.menu
    .map((m) => {
      const plat = m.recette ? `${m.titre ?? m.recette} [${m.recette}]${m.parts ? `, ${nombre(m.parts)} parts` : ""}` : (m.titre ?? "");
      const quoi = {
        libre: "libre",
        dehors: "personne ne mange à la maison",
        reste: `${m.titre ?? "les restes de la veille"}${m.parts ? `, ${nombre(m.parts)} parts` : ""}`,
        "a-cuisiner": `${plat} — à cuisiner`,
        cuisine: `${plat} — déjà cuisiné`,
      }[m.etat];
      return `- ${m.jour} (${enLettres(m.jour)}) ${REPAS[m.repas]} : ${quoi}`;
    })
    .join("\n");
}

export const PLATS_MAX = 20;

/** Les plats que le stock permet, dans l'ordre de l'app : ce qui ne manque de rien d'abord. */
export function direQueCuisiner(c: InstantaneCuisine, catalogue: Catalogue, avec: string | undefined): string {
  const garde = avec
    ? c.plats.filter((p) => catalogue.fiches.get(p.id)?.ingredients.some((i) => parle(avec, i.nom, i.id)) || parle(avec, p.titre))
    : c.plats;
  if (!garde.length) {
    return avec ? `Aucun plat faisable avec « ${avec} » et ce qu'il y a au stock.` : "L'app ne trouve aucun plat faisable avec ce stock.";
  }
  const lignes = garde
    .slice(0, PLATS_MAX)
    .map((p) => `- ${p.titre} [${p.id}]${p.minutes ? `, ${p.minutes} min` : ""} : ${p.manque.length ? `il manque ${p.manque.join(", ")}` : "tout est là"}`);
  if (garde.length > PLATS_MAX) lignes.push(`… et ${garde.length - PLATS_MAX} autres : précise « avec » pour les voir.`);
  return lignes.join("\n");
}

export function direLaRecette(f: Fiche): string {
  const ingredients = f.ingredients.map(
    (i) => `- ${i.nom} [${i.id}]${i.qty ? ` : ${nombre(i.qty)}${i.unit ? ` ${i.unit}` : ""}` : ""}${i.facultatif ? " (facultatif)" : ""}`,
  );
  const etapes = f.etapes.map((e, n) => `${n + 1}. ${e.action}${e.minutes ? ` (${e.minutes} min)` : ""}`);
  return [
    `${f.titre} [${f.id}] — quantités pour ${f.parts} parts${f.minutes ? `, ${f.minutes} min` : ""}.`,
    "Ingrédients :",
    ...ingredients,
    "Étapes :",
    ...etapes,
    ...(f.source ? [`Source : ${f.source}`] : []),
  ].join("\n");
}

/** Le jour d'une case du menu : l'app n'en montre que sept, à partir du sien. */
export const dansLaSemaine = (jour: string, aujourdhui: string): boolean => jour >= aujourdhui && jour <= decaler(aujourdhui, 6);
