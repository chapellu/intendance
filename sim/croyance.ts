// Ce que l'app croit, face à ce qui est — semaine après semaine.
//
// usage : npx vite-node sim/croyance.ts <OUT d'une année> [--json] [--sous journal-retour]
//
// `annee.mjs` exporte chaque dimanche le journal de l'app et la cuisine réelle
// (`OUT/journal/<jour>.json`). On rejoue ici le journal AVEC LE CODE DE L'APP
// (`rejouer`), puis on compare, denrée du fond par denrée du fond, en unités
// d'achat : l'app tient-elle ce que le placard tient ?
//
// Deux écarts comptent, parce qu'ils se voient à l'écran :
//   — « croit à tort » : l'app tient la denrée au-dessus de son plancher, la
//     cuisine n'en a plus — la liste ne la redemande pas, « Ce soir » dit
//     « rien à acheter » ;
//   — « oublie » : l'app la croit sous son plancher (ou absente), la cuisine en
//     a encore une unité au moins — la liste rachète ce qui est là.
//
// Et deux mesures graduées, pour le chaos (19/12) : l'écart moyen en unités
// d'achat (borné à 3 par denrée) et la part des denrées fausses d'une unité au
// moins. Les seuils disent ce qui se voit ; l'écart dit de combien on dérive.
//
// LES RESTES, ENFIN : les lots de l'app (frigo, congélateur) face aux boîtes de
// la cuisine réelle, par type et par endroit, en présence — « fantôme » (l'app
// tient un reste que la cuisine n'a pas) et « invisible » (la cuisine a un
// reste que l'app ignore). Les exports d'avant le 19/12 n'en portent pas : la
// mesure est vide.
import { readdirSync, readFileSync } from "node:fs";
import { lireCatalogue } from "../src/model/catalogue";
import { contexte, rejouer } from "../src/model/journal";
import { unitesReelles } from "../src/model/plancherGardeManger";
import { contenuDUnite } from "../src/model/paquet";

const OUT = process.argv[2];
const JSON_OUT = process.argv.includes("--json");
const SOUS = process.argv.includes("--sous") ? process.argv[process.argv.indexOf("--sous") + 1]! : "journal";
const cat = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")));
const brut = JSON.parse(readFileSync("public/cuisine-data.json", "utf8"));
const alias = (id: string) => cat.rayons.aliases[id] ?? id;

// Une unité d'achat en unités de recette — la même règle que `annee.mjs:parUniteDuFond`.
const uniteRecette = new Map<string, string>(), qteRecette = new Map<string, number>();
for (const p of brut.plats) for (const i of p.ingredients) {
  if (i.base || i.assaisonnement) continue;
  const id = alias(i.id);
  if (!uniteRecette.has(id)) uniteRecette.set(id, i.unit);
  qteRecette.set(id, Math.max(qteRecette.get(id) ?? 0, i.qty ?? 0));
}
function parUnite(id: string, u: string): number {
  const typ = qteRecette.get(id) || 1;
  const enMasse = /^(g|ml)$/.test(uniteRecette.get(id) ?? "");
  const g = /(\d+(?:[.,]\d+)?)\s*(kg|g)\b/.exec(u);
  if (g) { const gr = parseFloat(g[1]!.replace(",", ".")) * (g[2] === "kg" ? 1000 : 1); return enMasse ? gr : Math.max(1, Math.round(gr / 150)); }
  const n = /de (\d+)\b/.exec(u); if (n) return +n[1]!;
  return /bo[iî]te|brique|bocal|tube/.test(u) ? typ : 2 * typ;
}

type LotApp = { type: string; band?: string; location?: string; kind?: string };
type ResteReel = { types: string[]; ou: string; portions: number };
const lieu = (x: string | undefined) => (x ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().slice(0, 5);
const plein = (b: string | undefined) => +(/^([\d.]+)/.exec(b ?? "")?.[1] ?? 1) > 0;
/** Par PRÉSENCE, (type, endroit) : ce que l'écran dit — « 1 repas de tourte au
 *  congélo ». L'app range trois lots d'un repas là où la cuisine a une boîte de
 *  trois parts : compter lot contre boîte inventait deux fantômes (revue du
 *  19/12). Fantôme : l'app tient ce type à cet endroit, la cuisine non ;
 *  invisible : l'inverse. Une boîte réelle sans type (un plat hors catalogue)
 *  ne s'apparie à rien : comptée à part, `sansNom`. */
function restes(lots: LotApp[] | undefined, reels: ResteReel[] | undefined) {
  if (!lots || !reels) return null;
  const app = lots.filter((l) => plein(l.band) && /^(frigo|conge)/.test(lieu(l.location)));
  const libres = reels.filter((r) => /^(frigo|conge)/.test(lieu(r.ou)));
  const cotéApp = new Set(app.map((l) => `${l.type}|${lieu(l.location)}`));
  const cotéCuisine = new Set(libres.flatMap((r) => r.types.map((t) => `${t}|${lieu(r.ou)}`)));
  const fantomes = [...cotéApp].filter((k) => !cotéCuisine.has(k));
  const invisibles = [...cotéCuisine].filter((k) => !cotéApp.has(k));
  return { app: cotéApp.size, reels: cotéCuisine.size, fantomes: fantomes.length, invisibles: invisibles.length, sansNom: libres.filter((r) => !r.types.length).length, quoi: { fantomes, invisibles } };
}

const fond = cat.fond?.denrees ?? [];
const fichiers = readdirSync(`${OUT}/${SOUS}`).filter((f) => f.endsWith(".json")).sort();
const parId = new Map<string, { croitATort: number; oublie: number; semaines: number; exemple?: string }>();
const semaines: { jour: string; croitATort: string[]; oublie: string[]; ecart: number; fauxDUn: number; restes: ReturnType<typeof restes> }[] = [];
for (const f of fichiers) {
  const { jour, evts, reel, reelFond, lotsApp, restesReels } = JSON.parse(readFileSync(`${OUT}/${SOUS}/${f}`, "utf8"));
  const r = rejouer(cat, evts, contexte(cat), jour);
  const s = { jour, croitATort: [] as string[], oublie: [] as string[], ecart: 0, fauxDUn: 0, restes: restes(lotsApp, restesReels) };
  for (const d of fond) {
    const id = alias(d.ingredient);
    const e = r.parIngredient.get(id) ?? r.vus.get(id) ?? null;
    // Vingt-quatre pots valent six packs, pas vingt-quatre (T224) : l'app les
    // convertit de même pour son plancher.
    const app = unitesReelles(e, contenuDUnite(d.unite ?? ""), cat.rayons.pieces?.[id]?.grammes);
    const vrai = reelFond?.[id] ?? (reel[id] ?? 0) / parUnite(id, d.unite ?? "");
    const x = parId.get(id) ?? { croitATort: 0, oublie: 0, semaines: 0 };
    x.semaines++;
    if (app >= d.minimum - 1e-9 && vrai < 0.05) { x.croitATort++; s.croitATort.push(id); x.exemple ??= `${jour} : app ${app.toFixed(1)}, cuisine ${vrai.toFixed(1)}`; }
    if (app < d.minimum - 1e-9 && vrai >= d.minimum) { x.oublie++; s.oublie.push(id); }
    s.ecart += Math.min(3, Math.abs(app - vrai));
    if (Math.abs(app - vrai) >= 1) s.fauxDUn++;
    parId.set(id, x);
  }
  s.ecart = fond.length ? Math.round((s.ecart / fond.length) * 100) / 100 : 0;
  s.fauxDUn = fond.length ? Math.round((s.fauxDUn / fond.length) * 100) / 100 : 0;
  semaines.push(s);
}
const lignes = [...parId].filter(([, x]) => x.croitATort || x.oublie).sort((a, b) => b[1].croitATort - a[1].croitATort || b[1].oublie - a[1].oublie);
const moy = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);
const avecRestes = semaines.filter((s) => s.restes);
const resume = {
  ecart: moy(semaines.map((s) => s.ecart)),
  fauxDUn: moy(semaines.map((s) => s.fauxDUn)),
  fantomes: moy(avecRestes.map((s) => s.restes!.fantomes)),
  invisibles: moy(avecRestes.map((s) => s.restes!.invisibles)),
};
if (JSON_OUT) {
  console.log(JSON.stringify({ semaines: fichiers.length, resume, parId: Object.fromEntries(lignes), parSemaine: semaines }, null, 1));
} else {
  const tot = (k: "croitATort" | "oublie") => lignes.reduce((n, [, x]) => n + x[k], 0);
  console.log(`${fichiers.length} semaines · ${fond.length} denrées du fond · croit à tort ${tot("croitATort")} · oublie ${tot("oublie")} (denrée × semaine)`);
  console.log(`écart moyen ${resume.ecart} unité · ${Math.round((resume.fauxDUn ?? 0) * 100)} % des denrées fausses d'une unité ou plus${resume.fantomes != null ? ` · restes : ${resume.fantomes} fantômes, ${resume.invisibles} invisibles par semaine` : ""}`);
  for (const [id, x] of lignes) console.log(`  ${id.padEnd(26)} croit à tort ${String(x.croitATort).padStart(3)}  oublie ${String(x.oublie).padStart(3)}  ${x.exemple ?? ""}`);
}
