// Les trois autres repas, en phrases — T142.
//
// UNE LIGNE CHACUN, ET CALME. Le petit-déjeuner et le goûter sont des
// routines : on ne les choisit pas, on dit ce qu'ils prennent aujourd'hui
// (« Goûter : banana bread, congélo, 3 restants »). Le midi dit le reste
// d'hier quand il y en a un, et le déjeuner de Chioca sinon. Aucune de ces
// lignes n'est une tâche : elles ne comptent pas dans « N choses vous
// attendent », et elles n'ont pas de bouton.

import { jourISO } from "../db/schema";
import { complement, platDuReste } from "../model/complement";
import { bandRepas } from "../model/depot";
import { joue, lotsReserves, lotVise, SAUTE, type Jeu } from "../model/jeu";
import type { CarteDuSoir, PropositionDuSoir } from "../model/pause";
import { nomDuType } from "../model/plancher";
import { partsDuMidi, RESTE_DE_LA_VEILLE, resteDuFrigoAuMidi, typesDuGouter, type Fournee, type MidiDeDemain } from "../model/repas";
import type { Plat } from "../model/types";
import type { Route } from "../nav/routes";

/** « + le déjeuner de demain, 3 boîtes » — la ligne de la carte du soir. */
export function phraseDuMidi(m: MidiDeDemain): string | null {
  // T155 — le frigo complète : la ligne le dit, pour qu'on n'oublie pas sa boîte.
  if (m.etat === "oui")
    return `+ le déjeuner de demain, ${m.boites} boîte${m.boites > 1 ? "s" : ""}${m.auFrigo ? ", avec le reste du frigo" : ""}`;
  if (m.etat === "boites-pleines")
    return m.libres
      ? `Boîtes pleines (${m.libres} libre${m.libres > 1 ? "s" : ""}) : ce soir seulement`
      : "Boîtes pleines : ce soir seulement";
  return null;
}

export const ligneMidi = (c: CarteDuSoir): string | null => phraseDuMidi(c.midi);

/** Les parts que « Je lance ça » met de côté pour demain midi, ou rien. */
export const partsPourDemain = (c: CarteDuSoir | undefined): number | undefined =>
  c?.midi.etat === "oui" ? c.midi.parts : undefined;

export interface LigneDuJour {
  cle: "petit-dejeuner" | "dejeuner" | "demain" | "gouter" | "fournee";
  texte: string;
  route?: Route;
  /** T206 — le geste de la ligne du midi : « pas ce midi », ou le remettre. */
  geste?: { libelle: string; faire: "pas-ce-midi" | "remettre" };
  /** T206 — ce qui suit le lien, hors du lien : « sinon, omelette et tartines ». */
  suite?: string;
}

/** T206 — ce que la base sait du midi sans reste d'aujourd'hui (`useMidiCompte`). */
export interface MidiDuJour {
  /** Les parts comptées en omelette, ou `null` si rien n'est écrit. */
  parts: number | null;
  pasCeMidi: boolean;
  /** Le midi d'aujourd'hui est déjà compté (`CLE_MIDIS`) : un reste pris ne
   *  revient plus, la ligne n'offre donc plus « pas ce midi » sur un reste. */
  traite?: boolean;
  /** T228 — les types des restes que le midi compté a pris au frigo. */
  pris?: string[];
}

/** « 4 œufs » : la première ligne de la ration, aux parts du midi. */
function ceQuElleCompte(ration: Plat, parts: number): string {
  const l = ration.ingredients[0];
  if (!l) return ration.titre.toLowerCase();
  const n = Math.ceil((l.qty * parts) / Math.max(ration.portions, 1e-9) - 1e-9);
  return `${n} ${l.nom}`;
}

const plurielGouter = (n: number): string => `${fmt(n)} goûter${n >= 2 ? "s" : ""}`;
const fmt = (n: number): string => String(Math.round(n * 10) / 10).replace(".", ",");

/** Le nom d'un type de la fournée, sans tirets — « banana bread ». */
const nomDuLot = (type: string): string => nomDuType(type);

/**
 * Les lignes calmes du cockpit : petit-déjeuner, midi, goûter, et la fournée
 * quand la pause en propose une.
 */
export function lignesDuJour(jeu: Jeu, soir: PropositionDuSoir | null, midiDuJour?: MidiDuJour): LigneDuJour[] {
  const out: LigneDuJour[] = [];
  const cat = jeu.catalogue;
  const routines = cat.creneaux.routines?.liste ?? [];
  const jour0 = jeu.jours[0];
  const iso = jour0 ? jourISO(jour0.date) : "";
  // T232 — un velouté seul n'est pas un déjeuner : la ligne dit avec quoi.
  const complete = (type: string): string => {
    const p = soir?.ici && platDuReste(cat, type);
    const avec = p ? complement(cat, p, soir!.ici!) : [];
    return avec.length ? `, avec ${avec.map((x) => x.nom).join(" et ")}` : "";
  };

  // ── le petit-déjeuner
  const pdj = routines.find((r) => r.repas === "petit-dejeuner");
  if (pdj) {
    const pain = jeu.stock.filter((l) => pdj.duDepot?.types.includes(l.type));
    const n = pain.reduce((s, l) => s + bandRepas(l.qty_band), 0);
    out.push({
      cle: "petit-dejeuner",
      texte: n
        ? `Petit-déj : porridge, pain maison (${pain.some((l) => l.location === "congelo") ? "congélo, " : ""}${fmt(n)} matin${n >= 2 ? "s" : ""})`
        : "Petit-déj : porridge, yaourt, fruit — plus de pain maison",
    });
  }

  // ── le midi
  const midi = jeu.creneaux.findIndex((c) => c.jour === 0 && c.repas === "dejeuner");
  if (midi >= 0) {
    const pose = jeu.choix[midi] ?? null;
    const de = jeu.deLaVeille?.[midi] ?? null;
    // T146 — le reste que le midi prendra vraiment (`resteDuFrigoAuMidi`), pas le
    // premier de la liste « à finir » : c'est lui que l'app retire après.
    // Un lot nommé pour un autre repas n'en est pas (`couvertureDesMidis`).
    const reserves = lotsReserves(jeu, jeu.choix, midi);
    const reste = iso ? resteDuFrigoAuMidi(cat, jeu.stock.filter((l) => !l.ref || !reserves.has(l.ref)), iso) : null;
    // Le reste nommé pour ce midi ; parti, la ligne dit ce que le midi prendra.
    const vise = lotVise(jeu, midi, pose);
    const viseLa = !!vise && jeu.stock.some((l) => l.ref === vise.ref && l.type === vise.type);
    const creneau = jour0 ? { jour: iso, repas: "dejeuner" } : null;
    // T206 — LE MIDI SANS RESTE, dit avant d'être compté : la ration que l'app
    // retirera après le déjeuner, et le geste qui l'en empêche.
    const msr = cat.creneaux.midiSansReste;
    // Comme `consommerLesRoutines` : un midi sauté, ou un plat posé, ne compte
    // rien ; le reste de la veille, si — l'omelette complète ce qu'il ne
    // couvre pas. La ligne ne promet que ce qui se comptera (revue Codex).
    const peutCompter = pose !== SAUTE && (!joue(pose) || pose === RESTE_DE_LA_VEILLE);
    const ration = msr && iso >= msr.depuis && peutCompter ? jeu.plats[msr.recette] : undefined;
    const pas = { libelle: "pas ce midi", faire: "pas-ce-midi" } as const;
    // « Pas ce midi » vaut pour tout le midi — le reste du frigo compris —
    // tant qu'il est dit avant d'être compté (`pasCeMidi`).
    const pasReste = !midiDuJour?.traite && peutCompter ? { geste: pas } : {};
    if (midiDuJour?.pasCeMidi && peutCompter)
      out.push({
        cle: "dejeuner",
        texte: "Midi : pas à la maison — rien de compté",
        geste: { libelle: "remettre", faire: "remettre" },
      });
    else if (peutCompter && midiDuJour?.traite && midiDuJour.pris?.length)
      // T228 — ce que le midi a réellement pris, pas le reste qui vient après.
      out.push({
        cle: "dejeuner",
        texte: `Midi : le reste de ${midiDuJour.pris.map((t) => jeu.plats[t]?.titre ?? nomDuType(t)).join(" et de ")}, compté${
          ration && midiDuJour.parts != null ? ` — et ${ration.titre.toLowerCase()}, comptée : ${ceQuElleCompte(ration, midiDuJour.parts)}` : ""
        }`,
        geste: pas,
      });
    else if (ration && midiDuJour?.parts != null)
      out.push({
        cle: "dejeuner",
        // Le reste de la veille ne couvrait pas tout : il se dit d'abord.
        texte: `Midi : ${pose === RESTE_DE_LA_VEILLE && de ? `le reste de ${jeu.plats[de]?.titre ?? nomDuType(de)}, et ` : ""}${ration.titre.toLowerCase()}, comptée — ${ceQuElleCompte(ration, midiDuJour.parts)}`,
        geste: pas,
      });
    else if (pose === RESTE_DE_LA_VEILLE && de)
      out.push({ cle: "dejeuner", texte: `Midi : le reste de ${jeu.plats[de]?.titre ?? nomDuType(de)}${complete(de)}`, ...pasReste });
    else if (joue(pose) && jeu.plats[pose] && !(pose === RESTE_DE_LA_VEILLE && vise && !viseLa))
      out.push({
        cle: "dejeuner",
        texte: vise && pose === RESTE_DE_LA_VEILLE ? `Midi : le reste prévu — ${nomDuType(vise.type)}` : `Midi : ${jeu.plats[pose]!.titre}`,
        ...(creneau ? { route: { ecran: "cuisiner", creneau } as Route } : {}),
      });
    else if (reste) out.push({ cle: "dejeuner", texte: `Midi : le reste au frigo — ${nomDuType(reste.type)}${complete(reste.type)}`, ...pasReste });
    else if (ration && !soir?.dejeuner?.plat)
      out.push({
        cle: "dejeuner",
        texte: `Midi : ${ration.titre.toLowerCase()} — ${ceQuElleCompte(ration, partsDuMidi(cat.foyer))}, comptés après le déjeuner`,
        geste: pas,
      });
    else if (soir?.dejeuner && !soir.dejeuner.plat)
      out.push({ cle: "dejeuner", texte: "Midi : rien ne se fait avec le stock — un reste, ou des tartines" });
    else if (soir?.dejeuner?.plat) {
      const d = soir.dejeuner;
      out.push({
        cle: "dejeuner",
        texte: `Midi : ${d.titre}${d.chioca ? " (Chioca)" : ""} — ${d.manque ? `${d.manque} article${d.manque > 1 ? "s" : ""} à acheter` : "rien à acheter"}`,
        ...(creneau ? { route: { ecran: "cuisiner", creneau, plat: d.plat.id } as Route } : {}),
        // T206 — PAS CUISINÉ, C'EST L'OMELETTE QUI SE COMPTE : la ligne le
        // dit le matin, pas seulement après coup.
        ...(ration ? { suite: `sinon, ${ration.titre.toLowerCase()}`, geste: pas } : {}),
      });
    }
  }

  // ── demain midi, quand « Je lance ça » l'a pris au dîner de ce soir
  const demain = jeu.creneaux.findIndex((c) => c.jour === 1 && c.repas === "dejeuner");
  const deDemain = demain >= 0 && jeu.choix[demain] === RESTE_DE_LA_VEILLE ? (jeu.deLaVeille?.[demain] ?? null) : null;
  if (deDemain) {
    const soir = jeu.creneaux.findIndex((c) => c.jour === 0 && c.repas === "diner");
    const parts = soir >= 0 ? (jeu.midi?.[soir] ?? null) : null;
    out.push({
      cle: "demain",
      texte: `Demain midi : le reste de ${jeu.plats[deDemain]?.titre ?? nomDuType(deDemain)}${parts ? `, mis de côté ce soir (${fmt(parts)} parts)` : ""}`,
    });
  }

  // ── le goûter
  const gouter = routines.find((r) => r.repas === "gouter");
  if (gouter) {
    const types = typesDuGouter(cat);
    const lots = jeu.stock.filter((l) => types.has(l.type)).sort((a, b) => a.born.localeCompare(b.born));
    const premier = lots[0];
    if (premier) {
      const memes = lots.filter((l) => l.type === premier.type);
      const n = memes.reduce((s, l) => s + bandRepas(l.qty_band), 0);
      out.push({
        cle: "gouter",
        texte: `Goûter : ${nomDuLot(premier.type)} (${premier.location === "congelo" ? "congélo, " : ""}${fmt(n)} restant${n >= 2 ? "s" : ""}), yaourt, fruit`,
      });
    } else out.push({ cle: "gouter", texte: "Goûter : yaourt et fruit — plus rien de la fournée" });
  }

  // ── la fournée, quand la pause en propose une
  if (soir?.fournee) out.push(ligneDeFournee(soir.fournee, iso));
  return out;
}

const FRUITS: Record<string, string> = { banane: "les bananes", poires: "les poires", pommes: "les pommes" };

/** « Fournée : Banana bread à l'avoine — les bananes sont mûres ». */
export function phraseDeFournee(f: Fournee): string {
  const pourquoi =
    f.raison === "pain-bas"
      ? f.restants
        ? `plus que ${fmt(f.restants)} matin${f.restants >= 2 ? "s" : ""} de pain`
        : "plus de pain maison"
      : f.raison === "fruits-murs"
      ? `${f.fruits.map((x) => FRUITS[x] ?? x).join(" et ")} sont mûres`
      : f.restants
        ? `plus que ${plurielGouter(f.restants)} au congélo`
        : "plus de goûter au congélo";
  const achat = f.manque.length ? ` · il manque : ${f.manque.join(", ")}` : "";
  return `Fournée : ${f.plat.titre} — ${pourquoi}${achat}`;
}

export const ligneDeFournee = (f: Fournee, jour: string): LigneDuJour => ({
  cle: "fournee",
  texte: phraseDeFournee(f),
  ...(jour ? { route: { ecran: "cuisiner", creneau: { jour, repas: "gouter" }, plat: f.plat.id } as Route } : {}),
});
