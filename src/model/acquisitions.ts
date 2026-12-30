// Le catalogue, plus ce que le foyer a déclaré — « On l'a », « On sait faire ».
//
// L'EXPORT RESTE LA VÉRITÉ, LE RECALCUL S'Y AJOUTE. `export_json.py` résout
// chaque capacité sur l'équipement du foyer une fois pour toutes
// (`foyer.outils`) et marque les nœuds qu'il possède (`Noeud.acquis`). Rien de
// ce qu'il a résolu n'est défait ici : on ne fait que reprendre les chaînes de
// repli qu'il exporte (`chaines`) avec les nœuds déclarés en plus, et seule une
// étape qui tombe sur un outil DÉCLARÉ change de main.
//
// UN SEUL CATALOGUE POUR TOUTE L'APP. `useCatalogue` passe par ici, si bien
// que le guide, le répertoire, la proposition de 15 h et le stock lisent le
// même foyer : un gaufrier déclaré ne peut pas ouvrir une recette d'un côté et
// la laisser fermée de l'autre.

import { effectifs, savoirFaire } from "./noeuds";
import type { Catalogue, Etape, Noeud, Outil, Plat } from "./types";

/** Ce que la base garde d'une déclaration (`db/schema.ts` › `Acquisition`). */
export interface Declaration {
  noeud: string;
  le: string;
}

const minuscule = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1);
const resolu = (o: Outil | undefined): boolean => !!o && (o.label !== null || o.reecrit !== null);

/**
 * Le catalogue tel que le foyer le vit, déclarations comprises.
 *
 * Une déclaration sur un nœud inconnu, ou déjà acquis d'après le catalogue, ne
 * change rien. Un savoir-faire déclaré sans son outil reste non acquis : c'est
 * la règle de `effectifs`, la même que pour `ceQuOuvre`.
 */
export function avecDeclarations(catalogue: Catalogue, declarations: readonly Declaration[]): Catalogue {
  const par = new Map(catalogue.noeuds.map((n) => [n.id, n]));
  const declares = new Map<string, string>();
  for (const d of declarations) {
    const n = par.get(d.noeud);
    if (n && !n.acquis) declares.set(d.noeud, d.le);
  }
  if (!declares.size) return catalogue;

  const tous = new Set([...catalogue.noeuds.filter((n) => n.acquis).map((n) => n.id), ...declares.keys()]);
  const eff = new Set(effectifs(catalogue.noeuds, tous).map((n) => n.id));
  const nouveau = (id: string): boolean => declares.has(id) && eff.has(id);

  const noeuds: Noeud[] = catalogue.noeuds.map((n) =>
    declares.has(n.id) ? { ...n, acquis: eff.has(n.id), declareLe: declares.get(n.id)! } : n,
  );

  // LES CHAÎNES, REJOUÉES. Le premier maillon praticable gagne, comme dans
  // `compile.py` ; s'il n'est pas un outil déclaré, l'export avait déjà la
  // bonne réponse et on la garde telle quelle (libellé du foyer compris).
  const outils: Record<string, Outil> = { ...catalogue.foyer.outils };
  for (const cap of Object.keys(outils)) {
    const chaine = catalogue.chaines[cap];
    if (chaine) {
      const m = chaine.find((x) => x.outil === "none" || (par.has(x.outil) ? eff.has(x.outil) : x.possede));
      if (m && nouveau(m.outil))
        outils[cap] = { id: m.outil, label: minuscule(par.get(m.outil)!.titre), reecrit: m.reecrit, deltaMin: m.deltaMin };
    } else if (!resolu(outils[cap])) {
      const n = noeuds.find((x) => x.genre === "outil" && nouveau(x.id) && x.capacites.includes(cap));
      if (n) outils[cap] = { id: n.id, label: minuscule(n.titre), reecrit: null, deltaMin: 0 };
    }
  }

  // LA CONSERVATION SUIT : une méthode dont la capacité est maintenant portée
  // passe de « verrouillée » à « possible », au stock comme au garde-manger.
  const { methode } = savoirFaire(catalogue, eff);
  const ouvertes = new Set(catalogue.conservation.filter((c) => !c.acquis && methode(c.besoin)).map((c) => c.id));
  const conservation = catalogue.conservation.map((c) => (ouvertes.has(c.id) ? { ...c, acquis: true } : c));
  const gardeManger = ouvertes.size
    ? {
        ...catalogue.gardeManger,
        denrees: catalogue.gardeManger.denrees.map((d) =>
          d.conservations.some((c) => ouvertes.has(c.id))
            ? { ...d, conservations: d.conservations.map((c) => (ouvertes.has(c.id) ? { ...c, acquis: true } : c)) }
            : d,
        ),
      }
    : catalogue.gardeManger;

  return { ...catalogue, noeuds, foyer: { ...catalogue.foyer, outils }, conservation, gardeManger };
}

interface Juge {
  etape: (e: Etape) => string[];
  plat: (p: Plat) => string[];
}
const memo = new WeakMap<Catalogue, Juge>();

/**
 * Ce qui manque, étape par étape et plat par plat, avec CE catalogue.
 *
 * UNE ÉTAPE A SON OUTIL si l'export l'a résolue (`foyer.outils`, recalculé
 * par `avecDeclarations`), ou si les chaînes et les nœuds acquis la portent
 * (`savoirFaire`, la définition de `ceQuOuvre`). Une capacité que l'export ne
 * connaît pas n'est pas jugée : se taire vaut mieux qu'un verrou inventé.
 *
 * UN PLAT SANS ÉTAPES N'A RIEN QUI MANQUE : il se prévoit sans se cuisiner
 * (`cuisinable`), et c'est `sansRecette` qui le dit, pas ici.
 */
function juge(catalogue: Catalogue): Juge {
  const connu = memo.get(catalogue);
  if (connu) return connu;
  // PARESSEUX : presque toutes les étapes sont résolues par l'export, et les
  // chaînes ne se rejouent que pour celles qui ne le sont pas.
  let capacite: ((cap: string) => boolean) | null = null;
  const porte = (cap: string): boolean => {
    capacite ??= savoirFaire(catalogue, new Set(catalogue.noeuds.filter((n) => n.acquis).map((n) => n.id))).capacite;
    return capacite(cap);
  };
  const nom = (cap: string): string => {
    // Un savoir-faire n'est dans aucune chaîne : c'est sa capacité qui le nomme.
    const noeud =
      catalogue.chaines[cap]?.map((m) => catalogue.noeuds.find((n) => n.id === m.outil)).find((n) => n) ??
      catalogue.noeuds.find((n) => n.capacites.includes(cap));
    return noeud ? noeud.titre : cap.replace(/-/g, " ");
  };
  const etape = (e: Etape): string[] =>
    e.needs
      .filter((cap) => {
        const o = catalogue.foyer?.outils?.[cap];
        return o !== undefined && !resolu(o) && !porte(cap);
      })
      .map(nom);
  const plat = (p: Plat): string[] => (p.cuisinable ? [...new Set(p.steps.flatMap(etape))] : []);
  const j = { etape, plat };
  memo.set(catalogue, j);
  return j;
}

/** Les outils qui manquent à un plat pour se faire, nommés — `[]` s'il se fait. */
export const outilsQuiManquent = (catalogue: Catalogue): ((p: Plat) => string[]) => juge(catalogue).plat;

/** Les outils qui manquent à une étape — le guide dit alors qu'aucun ne la porte. */
export const outilsQuiManquentALEtape = (catalogue: Catalogue): ((e: Etape) => string[]) => juge(catalogue).etape;

/** L'outil de cette étape vient-il d'un « On l'a » ? Il se nomme alors même
 *  s'il répète la chauffe : c'est la réponse à « aucune solution ». */
export function outilDeclare(catalogue: Catalogue, e: Etape): boolean {
  return e.needs.some((cap) => {
    const id = catalogue.foyer.outils[cap]?.id;
    return !!id && !!catalogue.noeuds.find((n) => n.id === id)?.declareLe;
  });
}
