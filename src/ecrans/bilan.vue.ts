// Ce que « Le mois » DIT — des phrases, jamais un tableau ni un score.
// `Bilan.tsx` les pose ; il ne calcule rien.

import { bilan, type Bilan, type Periode, type Statistique, type Suggestion } from "../model/bilan";
import { auDixiemeDEuro, type ContexteCout } from "../model/cout";
import { prixLisible } from "../model/references";
import type { Evenement } from "../model/journal";
import type { Catalogue } from "../model/types";
import { majuscule } from "../ui/format";
import { nomLisibleDe } from "../ui/noms";

export interface VueBilan {
  /** Le journal n'a encore rien à dire. */
  vide: boolean;
  /** Une phrase quand `vide`, sinon `null`. */
  phraseVide: string | null;
  jete: PhraseDeStat | null;
  restes: PhraseDeStat | null;
  legumes: PhraseDeStat | null;
  saison: PhraseDeStat | null;
  /** `null` : pas de prix, ou pas assez de repas chiffrés pour en parler. */
  cout: PhraseDeStat | null;
  suggestions: string[];
}

export interface PhraseDeStat {
  titre: string;
  /** Ce qu'on a vu sur les 30 derniers jours. */
  constat: string;
  /** La comparaison, ou la raison de son absence. */
  comparaison: string;
}

export const PHRASE_VIDE = "Cette page se remplira à mesure que des repas seront notés.";
export const PAS_ASSEZ = "Pas encore assez de repas notés pour comparer.";

const fois = (n: number): string => (n === 1 ? "1 fois" : `${n} fois`);

function compare(s: Statistique, mieux: string, pareil: string, moins: string, avant: number): string {
  switch (s.tendance) {
    case "pas-assez": return PAS_ASSEZ;
    case "mieux": return `${mieux} (${avant} les 30 jours d’avant).`;
    case "pareil": return `${pareil} (${avant} les 30 jours d’avant).`;
    case "moins-bien": return `${moins} (${avant} les 30 jours d’avant).`;
  }
}

export function phraseDuJete(b: Bilan): PhraseDeStat {
  const n = b.jete.courante;
  const noms = b.courante.ingredientsJetes.slice(0, 3).map((i) => nomLisibleDe(i.ingredient));
  return {
    titre: "Ce qui a été jeté",
    constat: n === 0 ? "Rien n’a été jeté ces 30 derniers jours." : `Jeté ${fois(n)} ces 30 derniers jours : ${noms.join(", ")}.`,
    comparaison: compare(b.jete, "C’est mieux", "C’est pareil", "C’est moins bien", b.jete.precedente),
  };
}

export function phraseDesRestes(b: Bilan): PhraseDeStat {
  const n = b.restes.courante;
  return {
    titre: "Les repas servis par un reste",
    constat:
      n === 0
        ? "Aucun repas n’a été servi par un reste ou une boîte ces 30 derniers jours."
        : n === 1
          ? "1 repas a été servi par un reste ou une boîte ces 30 derniers jours, sans cuisiner."
          : `${n} repas ont été servis par un reste ou une boîte ces 30 derniers jours, sans cuisiner.`,
    comparaison: compare(b.restes, "C’est mieux", "C’est pareil", "C’est moins bien", b.restes.precedente),
  };
}

/** « 2 repas sur 3 » — la part en phrase, jamais en pourcentage. */
const repasSur = (n: number, sur: number): string => `${n} repas sur ${sur}`;

function compareLaPart(s: Statistique, b: Periode, sur: "repasNotes" | "repasConcernes"): string {
  const avant = `${repasSur(s.precedente, b[sur])} les 30 jours d’avant`;
  switch (s.tendance) {
    case "pas-assez": return PAS_ASSEZ;
    case "mieux": return `C’est mieux (${avant}).`;
    case "pareil": return `C’est pareil (${avant}).`;
    case "moins-bien": return `C’est moins bien (${avant}).`;
  }
}

export function phraseDesLegumes(b: Bilan): PhraseDeStat {
  const n = b.courante.repasNotes;
  return {
    titre: "Les légumes",
    constat:
      n === 0
        ? "Aucun repas n’a été noté ces 30 derniers jours."
        : `${repasSur(b.legumes.courante, n)} avec des légumes ces 30 derniers jours.`,
    comparaison: compareLaPart(b.legumes, b.precedente, "repasNotes"),
  };
}

export function phraseDeLaSaison(b: Bilan): PhraseDeStat {
  const n = b.courante.repasConcernes;
  const ecartes = b.courante.repasNotes - n;
  // Un plat sans ingrédient à vraie saison n'est compté d'aucun côté : on le dit.
  const autres = ecartes > 0 ? ` (${ecartes} sans ingrédient à saison, non comptés)` : "";
  return {
    titre: "La saison",
    constat:
      n === 0
        ? "Aucun repas ne dépendait de la saison ces 30 derniers jours."
        : `${b.saison.courante} repas de saison sur ${n} ${n > 1 ? "repas concernés" : "repas concerné"} ces 30 derniers jours${autres}.`,
    comparaison: compareLaPart(b.saison, b.precedente, "repasConcernes"),
  };
}

/** « 2,40 € » — arrondi à 10 centimes, jamais plus fin que ce que les prix permettent. */
const euros = (x: number): string => prixLisible(auDixiemeDEuro(x));

/** Rien (`null`) tant qu'une des deux périodes a moins de `REPAS_MINIMUM` repas chiffrés. */
export function phraseDuCout(b: Bilan): PhraseDeStat | null {
  const c = b.cout;
  if (!c || c.tendance === "pas-assez" || c.courante == null || c.precedente == null) return null;
  const { courante: a, precedente: p } = b;
  const sur = (q: Periode) => `${q.repasChiffres} repas chiffrés sur ${q.repasNotes}`;
  const verdict = { mieux: "C’est mieux", pareil: "C’est pareil", "moins-bien": "C’est moins bien" }[c.tendance];
  return {
    titre: "Le coût",
    constat: `Coût moyen sur ${sur(a)} : ${euros(c.courante)} la part, ces 30 derniers jours.`,
    comparaison: `${verdict} (${euros(c.precedente)} la part, sur ${sur(p)}, les 30 jours d’avant).`,
  };
}

export function phraseDeSuggestion(s: Suggestion): string {
  if (s.sorte === "cout") {
    const tete = `Le coût par part monte : ${s.titre} a le plus pesé (${euros(s.parPart)} la part).`;
    return s.moinsCher
      ? `${tete} ${s.moinsCher.titre} coûte moins (${euros(s.moinsCher.parPart)} la part) et se fait avec le stock.`
      : `${tete} En faire moins souvent.`;
  }
  if (s.sorte === "saison") {
    const quoi = s.legumes && s.saison ? "des légumes et de la saison" : s.legumes ? "des légumes" : "la saison";
    return `Pour remettre ${quoi} au menu : ${s.titre}, de saison ce mois-ci.`;
  }
  if (s.sorte === "jete")
    return `${majuscule(nomLisibleDe(s.ingredient))}, jeté ${fois(s.fois)} : en prendre moins la prochaine fois.`;
  return `Il reste ${s.auDepot === 1 ? "1 reste ou boîte" : `${s.auDepot} restes ou boîtes`} au dépôt : en mettre un au menu.`;
}

export function vueDuBilan(
  evenements: readonly Evenement[],
  catalogue: Catalogue,
  aujourdhui: string,
  restesAuDepot: number,
  cout: ContexteCout | null = null,
): VueBilan {
  const b = bilan(evenements, catalogue, aujourdhui, restesAuDepot, cout);
  if (b.vide) return { vide: true, phraseVide: PHRASE_VIDE, jete: null, restes: null, legumes: null, saison: null, cout: null, suggestions: [] };
  return {
    vide: false,
    phraseVide: null,
    jete: phraseDuJete(b),
    restes: phraseDesRestes(b),
    legumes: phraseDesLegumes(b),
    saison: phraseDeLaSaison(b),
    cout: phraseDuCout(b),
    suggestions: b.suggestions.map(phraseDeSuggestion),
  };
}

