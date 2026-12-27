// LE CATALOGUE — la même `cuisine-data.json` que l'app, embarquée dans l'image.
//
// Le serveur n'en lit que ce qu'il faut pour aider Claude à nommer juste (les
// recettes et les ingrédients, par leur nom) et à lire une fiche à voix haute. C'est un catalogue
// PUBLIC — le site le sert à qui le demande — et la boîte ne s'en sert que pour
// refuser un id inventé : l'app revalide tout contre le sien.

import { readFileSync } from "node:fs";

export type Recette = { id: string; titre: string; parts: number; role?: string };
export type Ingredient = { id: string; nom: string };

/** Une recette entière, pour qui cuisine en écoutant. */
export type Fiche = {
  id: string;
  titre: string;
  parts: number;
  minutes?: number;
  source?: string;
  ingredients: { id: string; nom: string; qty?: number; unit?: string; facultatif?: boolean }[];
  etapes: { action: string; minutes?: number }[];
};

type PlatBrut = {
  id: string;
  titre: string;
  portions?: number;
  minutes?: number;
  role?: string;
  source?: { auteur?: string | null; url?: string | null } | null;
  ingredients?: { id: string; nom: string; qty?: number; unit?: string; facultatif?: boolean; remplacants?: { id: string; nom: string }[] }[];
  steps?: { action: string; minutes?: number }[];
};

/** Minuscules, sans accents ni ligatures, un espace entre les mots. */
export const normaliser = (s: string): string =>
  s
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Le singulier grossier : « courgettes » cherche « courgette », « poireaux » « poireau ». */
const racine = (mot: string): string => (mot.length > 3 ? mot.replace(/(s|x)$/, "") : mot);
const MOTS_VIDES = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "a", "au", "aux", "en", "et", "un", "une"]);
export const mots = (s: string): string[] =>
  normaliser(s)
    .split(" ")
    .filter((m) => m && !MOTS_VIDES.has(m))
    .map(racine);

type Entree<T> = {
  valeur: T;
  mots: string[];
  exacts: string[];
  longueur: number;
  /** Les mots dont un au moins doit être dit pour que la fiche sorte. */
  exige?: string[];
};

/**
 * Les fiches qui ressemblent le plus : chaque mot demandé trouvé vaut 2 (1 en
 * préfixe), le texte entier égal au nom ou à l'id vaut 3 de plus (« pâtes »
 * trouve `pates` avant « pâte brisée ») ; à égalité, la fiche qui porte le
 * moins de mots en trop, puis la plus courte.
 */
function chercher<T>(fiches: Entree<T>[], texte: string, n: number): T[] {
  const demandes = mots(texte);
  if (demandes.length === 0) return [];
  const entier = normaliser(texte);
  const notees: { f: Entree<T>; note: number; enTrop: number }[] = [];
  for (const f of fiches) {
    let note = 0;
    const pris = new Set<string>();
    for (const d of demandes) {
      if (f.mots.includes(d)) {
        note += 2;
        pris.add(d);
      } else {
        const m = f.mots.find((m) => m.startsWith(d) || (m.length >= 4 && d.startsWith(m)));
        if (m) {
          note += 1;
          pris.add(m);
        }
      }
    }
    // Il faut au moins la moitié des mots demandés.
    if (note === 0 || note < demandes.length) continue;
    if (f.exige && !f.exige.some((m) => pris.has(m))) continue;
    if (f.exacts.includes(entier)) note += 3;
    notees.push({ f, note, enTrop: f.mots.filter((m) => !pris.has(m)).length });
  }
  notees.sort((a, b) => b.note - a.note || a.enTrop - b.enTrop || a.f.longueur - b.f.longueur);
  return notees.slice(0, n).map((x) => x.f.valeur);
}

export class Catalogue {
  readonly recettes = new Map<string, Recette>();
  readonly ingredients = new Map<string, Ingredient>();
  readonly fiches = new Map<string, Fiche>();
  private fichesRecettes: Entree<Recette>[] = [];
  private fichesIngredients: Entree<Ingredient>[] = [];

  constructor(donnees: unknown) {
    const d = donnees as {
      plats?: PlatBrut[];
      rayons?: { noms?: Record<string, string>; aliases?: Record<string, string>; sortes?: Record<string, string[]> };
    };
    for (const p of d.plats ?? []) {
      this.recettes.set(p.id, { id: p.id, titre: p.titre, parts: p.portions ?? 4, ...(p.role && p.role !== "plat" ? { role: p.role } : {}) });
      const source = [p.source?.auteur, p.source?.url].filter(Boolean).join(", ");
      this.fiches.set(p.id, {
        id: p.id,
        titre: p.titre,
        parts: p.portions ?? 4,
        ...(p.minutes ? { minutes: p.minutes } : {}),
        ...(source ? { source } : {}),
        ingredients: (p.ingredients ?? []).map(({ id, nom, qty, unit, facultatif }) => ({
          id,
          nom,
          ...(qty ? { qty } : {}),
          ...(unit ? { unit } : {}),
          ...(facultatif ? { facultatif } : {}),
        })),
        etapes: (p.steps ?? []).map(({ action, minutes }) => ({ action, ...(minutes ? { minutes } : {}) })),
      });
      for (const i of p.ingredients ?? []) {
        if (!this.ingredients.has(i.id)) this.ingredients.set(i.id, { id: i.id, nom: i.nom });
        for (const r of i.remplacants ?? []) if (!this.ingredients.has(r.id)) this.ingredients.set(r.id, { id: r.id, nom: r.nom });
      }
    }
    // Les noms du rayon l'emportent : ce sont ceux de la liste de courses.
    for (const [id, nom] of Object.entries(d.rayons?.noms ?? {})) this.ingredients.set(id, { id, nom });
    for (const [alias, id] of Object.entries(d.rayons?.aliases ?? {})) {
      const i = this.ingredients.get(id);
      if (i && !this.ingredients.has(alias)) this.ingredients.set(alias, i);
    }
    this.fichesRecettes = [...this.recettes.values()].map((r) => ({
      valeur: r,
      mots: [...new Set([...mots(r.titre), ...mots(r.id.replace(/-/g, " "))])],
      exacts: [normaliser(r.titre), normaliser(r.id)],
      longueur: r.titre.length,
    }));
    const vus = new Set<string>();
    this.fichesIngredients = [];
    for (const i of this.ingredients.values()) {
      if (vus.has(i.id)) continue;
      vus.add(i.id);
      this.fichesIngredients.push({
        valeur: i,
        mots: [...new Set([...mots(i.nom), ...mots(i.id.replace(/-/g, " "))])],
        exacts: [normaliser(i.nom), normaliser(i.id)],
        longueur: i.nom.length,
      });
    }
    // UNE SORTE N'EST PAS UN INGRÉDIENT, MAIS C'EST ELLE QU'ON DIT : « des
    // spaghettis » doit trouver `pates`. Elle ne sort que si son mot est dit —
    // sinon « pâtes » rendrait huit sortes de pâtes et rien d'autre.
    for (const [id, sortes] of Object.entries(d.rayons?.sortes ?? {})) {
      const base = this.ingredients.get(id);
      if (!base) continue;
      for (const sorte of sortes) {
        const nom = `${base.nom} (${sorte})`;
        this.fichesIngredients.push({
          valeur: { id: base.id, nom },
          mots: [...new Set([...mots(nom), ...mots(base.id.replace(/-/g, " "))])],
          exacts: [normaliser(nom)],
          longueur: nom.length,
          exige: mots(sorte),
        });
      }
    }
  }

  static charger(fichier: string): Catalogue {
    return new Catalogue(JSON.parse(readFileSync(fichier, "utf8")));
  }

  chercherRecettes(texte: string, n = 5): Recette[] {
    const exacte = this.recettes.get(texte.trim());
    return exacte ? [exacte] : chercher(this.fichesRecettes, texte, n);
  }

  chercherIngredients(texte: string, n = 5): Ingredient[] {
    const exact = this.ingredients.get(texte.trim());
    return exact ? [exact] : chercher(this.fichesIngredients, texte, n);
  }
}
