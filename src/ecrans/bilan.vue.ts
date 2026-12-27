// Ce que « Le mois » DIT — des phrases, jamais un tableau ni un score.
// `Bilan.tsx` les pose ; il ne calcule rien.

import { bilan, type Bilan, type Statistique, type Suggestion } from "../model/bilan";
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

export function phraseDeSuggestion(s: Suggestion): string {
  if (s.sorte === "jete")
    return `${majuscule(nomLisibleDe(s.ingredient))}, jeté ${fois(s.fois)} : en prendre moins la prochaine fois.`;
  return `Il reste ${s.auDepot === 1 ? "1 reste ou boîte" : `${s.auDepot} restes ou boîtes`} au dépôt : en mettre un au menu.`;
}

export function vueDuBilan(
  evenements: readonly Evenement[],
  catalogue: Catalogue,
  aujourdhui: string,
  restesAuDepot: number,
): VueBilan {
  const b = bilan(evenements, catalogue, aujourdhui, restesAuDepot);
  if (b.vide) return { vide: true, phraseVide: PHRASE_VIDE, jete: null, restes: null, suggestions: [] };
  return {
    vide: false,
    phraseVide: null,
    jete: phraseDuJete(b),
    restes: phraseDesRestes(b),
    suggestions: b.suggestions.map(phraseDeSuggestion),
  };
}

