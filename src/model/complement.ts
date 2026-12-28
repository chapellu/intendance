// Ce qu'on pose à côté d'un plat trop léger — T232.
//
// « ÇA NE RESSEMBLE PAS VRAIMENT À UN DÉJEUNER » (28/12). L'app annonçait
// « Prévu : le reste au frigo — velouté de potimarron. Rien à lancer ». Un
// velouté de légumes n'a ni féculent, ni de quoi tenir jusqu'au soir : il se
// mange avec du pain et des œufs, et l'app sait s'il y en a.
//
// COMME LE DÉPANNAGE (T229), ON RAPPROCHE, ON NE RÉDIGE PAS : des denrées déjà
// là, sans quantité ni étape. Rien n'est décompté du stock.

import type { Prise } from "./depannage";
import type { Catalogue, Plat } from "./types";

const TIENT: readonly Prise[] = [
  { id: "oeufs", nom: "des œufs" },
  { id: "comte", nom: "du comté" },
  { id: "jambon", nom: "du jambon" },
  { id: "sardines-boite", nom: "des sardines" },
  { id: "maquereaux-boite", nom: "des maquereaux" },
  { id: "thon-boite", nom: "du thon" },
];
const PAIN: readonly Prise[] = [
  { id: "pain-levain", nom: "du pain" },
  { id: "pain-levain-congele", nom: "du pain (au congélo)" },
];

/** Un plat sans rien qui tienne au corps : ni viande, ni poisson, ni œuf, ni
 *  légumineuse, ni fromage. Le « reste réchauffé » ne dit rien de lui-même. */
export const estLeger = (p: Pick<Plat, "role" | "accepts" | "apports">): boolean =>
  p.role === "plat" && !p.accepts.some((a) => a.kind === "reste-plat") && p.apports.proteine === "aucune";

/** Ce qui compléterait ce plat, parmi ce qui est là. Vide : il se suffit, ou
 *  rien n'est là. */
export function complement(catalogue: Catalogue, p: Plat, ici: ReadonlySet<string>): Prise[] {
  if (!estLeger(p)) return [];
  const la = (liste: readonly Prise[]) => liste.find((x) => ici.has(catalogue.rayons.aliases[x.id] ?? x.id));
  return [la(TIENT), p.apports.feculent === "aucun" ? la(PAIN) : undefined].filter((x): x is Prise => !!x);
}

/** Le plat dont un reste porte ce type. */
export const platDuReste = (catalogue: Catalogue, type: string): Plat | undefined =>
  catalogue.plats.find((p) => p.id === type) ?? catalogue.plats.find((p) => p.emits.some((e) => e.type === type && e.kind === "reste-plat"));
