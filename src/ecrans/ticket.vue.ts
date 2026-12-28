// L'écran de revue d'un ticket — T138.
//
// PROPOSÉ, JAMAIS CRU. Ce que l'OCR a lu et ce que la table apprise reconnaît
// arrivent ici comme une proposition : une rangée par ligne, qu'on corrige ou
// qu'on ignore, et un seul « Tout rentrer ». Le chiffre qui prouve la lecture
// — la somme des lignes contre le total du papier — est dit en clair.

import type { ArticleAttendu, LigneDuTicket } from "../db/tickets";
import type { LigneAAcheter } from "../model/aAcheter";
import type { AchatsDuProduit } from "../model/rythmeMaison";
import type { TicketLu } from "../model/ticket";
import {
  proposer,
  quantiteDe,
  sorteDuLibelle,
  type Appris,
  type Candidat,
} from "../model/ticketCorrespondance";
import type { Catalogue, Quantite } from "../model/types";

export interface Rangee {
  rang: number;
  cle: string;
  libelle: string;
  vendeur: string;
  net: number;
  douteux: boolean;
  opaque: boolean;
  reconnu: boolean;
  /** id, `null` = pas pour la cuisine, `undefined` = pas encore choisi. */
  ingredient: string | null | undefined;
  /** Avec `ingredient: null` : l'id de la ligne à la main que la rangée raye —
   *  la lessive de la liste. Elle ne rentre pas au stock. */
  maison?: string;
  suggestions: Candidat[];
  unites: number;
  parUnite: Quantite | null;
  /** T226 — « pot », « tranche » : `unites` les compte un par un. */
  mot?: string;
  /** T226 — la sorte, `""` quand le libellé n'en dit pas. */
  variete: string;
  /** Combien d'articles sur le papier : ce qu'il faut pour apprendre un pack. */
  articles: number;
  ignoree: boolean;
}

/** Les sortes connues d'un ingrédient : celles du catalogue, et du journal. */
export type Sortes = (ingredient: string) => readonly string[];

/** Un article de la maison que le ticket peut rayer : un id d'achat et son nom. */
export interface ProduitMaison {
  id: string;
  nom: string;
}

/** Les lignes mises à la main, pas encore satisfaites, qui ne sont pas des
 *  ingrédients du catalogue : la lessive, le papier toilette. Une par id. Puis
 *  les produits dont on a déjà retenu un achat, même absents de la liste : le
 *  nom de la liste passe en premier. */
export function produitsDeLaMaison(
  ouvertes: readonly Pick<LigneAAcheter, "ingredient" | "nom">[],
  candidats: readonly Candidat[],
  catalogue: Catalogue,
  connus: readonly Pick<AchatsDuProduit, "ingredient" | "nom">[] = [],
): ProduitMaison[] {
  const cuisine = new Set(candidats.map((c) => c.id));
  const vus = new Map<string, ProduitMaison>();
  for (const l of [...ouvertes, ...connus]) {
    const id = catalogue.rayons.aliases[l.ingredient] ?? l.ingredient;
    if (cuisine.has(l.ingredient) || cuisine.has(id) || vus.has(l.ingredient)) continue;
    vus.set(l.ingredient, { id: l.ingredient, nom: l.nom });
  }
  return [...vus.values()];
}

export function rangeesDu(
  lu: TicketLu,
  appris: ReadonlyMap<string, Appris>,
  candidats: readonly Candidat[],
  catalogue: Catalogue,
  sortes: Sortes = () => [],
): Rangee[] {
  return lu.lignes.map((l) => {
    const p = proposer(lu.enseigne, l, appris, candidats, catalogue);
    const a = p.reconnu ? appris.get(p.cle) : undefined;
    // Un premier nettement devant est PRÉSÉLECTIONNÉ — toujours modifiable, et
    // il n'est appris qu'au « Tout rentrer », donc vu par le doigt.
    // T160 — un rayon qui ne mange pas (DROGUERIE) propose « pas pour la
    // cuisine », de la même façon : vu, modifiable, appris au « Tout rentrer ».
    const ingredient = p.reconnu ? p.ingredient : l.horsCuisine ? null : (p.evidente?.id ?? undefined);
    const q = ingredient ? quantiteDe(l, ingredient, catalogue, a?.pieces) : { unites: Math.max(1, l.quantite), parUnite: null };
    return {
      rang: l.rang,
      cle: p.cle,
      libelle: l.libelle,
      vendeur: l.vendeur,
      net: l.net,
      douteux: l.douteux,
      opaque: l.opaque,
      reconnu: p.reconnu,
      ingredient,
      ...(a?.maison && ingredient === null ? { maison: a.maison } : {}),
      suggestions: p.suggestions,
      ...q,
      variete: a?.variete ?? (ingredient ? sorteDuLibelle(l.libelle, sortes(ingredient)) : ""),
      articles: Math.max(1, l.quantite),
      // Une ligne de comptoir n'a pas d'article : on ne la rentre pas à
      // l'aveugle. « pas pour la cuisine » appris : ignorée d'office.
      ignoree: l.opaque || (ingredient === null && !a?.maison),
    };
  });
}

/** Le doigt a choisi : la quantité se recalcule pour CET ingrédient (format
 *  du fond), et la rangée n'est plus « reconnue » mais choisie. */
export function choisir(
  r: Rangee,
  ingredient: string | null,
  lu: TicketLu,
  catalogue: Catalogue,
  sortes: Sortes = () => [],
): Rangee {
  const ligne = lu.lignes[r.rang]!;
  const q = ingredient ? quantiteDe(ligne, ingredient, catalogue) : { unites: r.unites, parUnite: r.parUnite };
  const { mot: _, maison: __, ...reste } = r;
  const variete = ingredient ? sorteDuLibelle(ligne.libelle, sortes(ingredient)) : "";
  return { ...reste, ingredient, reconnu: false, ...q, variete, ignoree: ingredient === null };
}

/** Le doigt dit « c'est la lessive de la liste » : la rangée rayera cette ligne
 *  et ne rentrera rien au stock. */
export function choisirMaison(r: Rangee, maison: string): Rangee {
  const { mot: _, ...reste } = r;
  return { ...reste, ingredient: null, maison, reconnu: false, parUnite: null, variete: "", ignoree: false };
}

/** Ce qui part en base : les rangées décidées. Une rangée ignorée sans choix
 *  n'apprend rien — l'ignorer une fois n'est pas dire « jamais ». */
export function aRentrer(rangees: readonly Rangee[]): LigneDuTicket[] {
  return rangees
    .filter((r) => r.ingredient !== undefined && (r.ingredient === null || !r.ignoree))
    .map((r) => ({
      cle: r.cle,
      ingredient: r.ingredient ?? null,
      ...(r.maison && r.ingredient === null && !r.ignoree ? { maison: r.maison } : {}),
      unites: r.unites,
      parUnite: r.parUnite,
      prixTTC: r.net,
      variete: r.variete.trim(),
      // Un compte qui ne tombe pas juste (une pesée) n'apprend rien du pack.
      ...(r.mot ? { mot: r.mot, ...(r.unites % r.articles ? {} : { pieces: r.unites / r.articles }) } : {}),
    }));
}

/** Ce que le ticket a coûté : le total imprimé, sinon la somme des nets de TOUTES
 *  les lignes — celles qui ne vont pas à la cuisine comprises. */
export function achatDuTicket(lu: Pick<TicketLu, "totalImprime">, rangees: readonly Pick<Rangee, "net">[]): { montant: number; lignes: number } {
  const somme = Math.round(rangees.reduce((s, r) => s + r.net, 0) * 100) / 100;
  return { montant: lu.totalImprime ?? somme, lignes: rangees.length };
}

export const nbAuStock = (rangees: readonly Rangee[]): number =>
  rangees.filter((r) => typeof r.ingredient === "string" && !r.ignoree).length;

/** Les rangées qui rayent un produit de la maison. */
export const nbDeLaMaison = (rangees: readonly Rangee[]): number =>
  rangees.filter((r) => r.ingredient === null && r.maison !== undefined && !r.ignoree).length;

export const nbSansChoix = (rangees: readonly Rangee[]): number =>
  rangees.filter((r) => r.ingredient === undefined && !r.ignoree).length;

export const euros = (x: number): string => `${x.toFixed(2).replace(".", ",")} €`;

/** « 1 060 g », « 2 × 500 g », « 1 » — ce qui rentrera. */
export function quantiteLisible(r: Pick<Rangee, "unites" | "parUnite">): string {
  if (!r.parUnite) return `${r.unites}`;
  const p = `${r.parUnite.amount.toLocaleString("fr-FR")} ${r.parUnite.unit}`;
  return r.unites === 1 ? p : `${r.unites} × ${p}`;
}

/** La phrase qui dit si la lecture tient : somme des lignes contre le papier. */
export function phraseDuTotal(lu: TicketLu): { texte: string; ok: boolean } {
  if (lu.totalImprime === null)
    return { texte: `Les lignes font ${euros(lu.sommeNets)} — le total n’a pas été lu.`, ok: false };
  // T160 — une facture drive se dit « la facture ».
  const papier = lu.enseigne === "carrefour-drive" ? "la facture" : "le ticket";
  if (lu.concorde) return { texte: `Les lignes font ${euros(lu.sommeNets)}, comme ${papier}.`, ok: true };
  return {
    texte: `Les lignes font ${euros(lu.sommeNets)}, ${papier} dit ${euros(lu.totalImprime)} : une ligne a été mal lue ou manque.`,
    ok: false,
  };
}

/** Les articles de la liste en cours, par ingrédient — pour les cocher. */
export function listeParIngredient(
  articles: readonly { cle: string; ligne: { id: string; variete?: string } }[],
): Map<string, ArticleAttendu[]> {
  const m = new Map<string, ArticleAttendu[]>();
  for (const { cle, ligne } of articles)
    m.set(ligne.id, [...(m.get(ligne.id) ?? []), { cle, ...(ligne.variete ? { variete: ligne.variete } : {}) }]);
  return m;
}
