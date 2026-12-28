// Une année de cuisine menée par l'app, au doigt, dans un vrai navigateur.
//
// usage : PROFILE=<dossier> OUT=<dossier> node sim/annee.mjs [jours]
//
// Le monde réel (ce qu'il y a VRAIMENT dans le frigo) est tenu ici, à côté de
// l'app, pour pouvoir comparer ce qu'elle croit à ce qui est. Tout ce qui
// touche l'app passe par un geste d'écran — aucune écriture en base.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";

let graine = +(process.env.SEED ?? 20261016);
const hasard = () => ((graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648);
// PERSONA=moi : le foyer tel qu'il se décrit le 2026-10-16 — pas de semaine
// planifiée, le dîner décidé ET lancé à 15 h (télétravail) pour 18 h, courses
// le mercredi et le samedi, les légumineuses d'abord, les plats aimés reviennent,
// et quand rien ne va : pâtes ou gnocchis, comme avant.
const MOI = process.env.PERSONA === "moi";
// FLUX=passe : la persona du deuxième passage (le fil, une passe d'un repas).
// Par défaut, la pause de 15 h passe par le cockpit et « Ce soir » (T127–T129).
const PASSE = process.env.FLUX === "passe";
const URL = process.env.URL || "http://localhost:4193";
// COURSES=6 : un seul jour de courses (le samedi) — le fond seul tient la semaine.
const JOURS_COURSES = (process.env.COURSES ?? "3,6").split(",").map(Number);
// T198 — PLAN=courses : le matin d'un jour de courses, le foyer pose les dîners
// jusqu'aux courses suivantes (« Fil », N repas), et la liste achète leur frais.
const PLAN = process.env.PLAN === "courses";
/** Les dîners d'aujourd'hui jusqu'à la veille des prochaines courses. */
const soirsJusquAuxCourses = (dow) => { let n = 1; while (!JOURS_COURSES.includes((dow + n) % 7) && n < 7) n++; return n; };
// ALEA=2 : un foyer plus agité — invités, soirs dehors, plats ratés, desserts et
// apéros plus souvent (×ALEA sur les probabilités).
const ALEA = +(process.env.ALEA ?? 1);

// ───────────────────────────────────────────────────────────── le chaos
// CHAOS=1|2|3 (PERSONA=moi seulement) : le foyer cesse d'être parfait.
//
// SANS LUI, LA SIMULATION SE CONFIRME ELLE-MÊME. Le foyer simulé faisait
// chaque geste à l'heure, mangeait au gramme ce que dit la recette, achetait
// exactement la liste et répondait juste à chaque question : l'app ne pouvait
// pas dériver, faute de quoi que ce soit qui la fasse dériver. Le chaos sépare
// enfin CE QUI SE PASSE (la cuisine réelle, `etat.reel` et `etat.restes`) de
// CE QU'ON DIT À L'APP (rien, trop tard, ou faux).
//
// Catalogue écrit le 19/12 avec un avis extérieur (Codex), AVANT de regarder
// ce que l'app en ferait : le chaos ne doit pas être réglé sur les seuils du
// modèle, sinon il ne mesure que ce qu'on sait déjà.
//
// Chaque tirage dépend de (CHAOS_SEED, jour, nature) et de rien d'autre : un
// chaos de plus ou de moins ne rebat pas les autres, et deux passages de même
// graine subissent les mêmes accidents.
const CHAOS = MOI ? +(process.env.CHAOS ?? 0) : 0;
const CHAOS_SEED = String(process.env.CHAOS_SEED ?? process.env.SEED ?? "1");
function tirage(...quoi) {
  let h = 2166136261;
  for (const c of [CHAOS_SEED, ...quoi].join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  let t = (h + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// Les taux, par niveau — des ordres de grandeur pour un foyer avec deux petits,
// à recaler sur l'usage réel (la sauvegarde, T203, en donnera la mesure).
//   1 « soigneux »  : un foyer appliqué, qui oublie de temps en temps ;
//   2 « réaliste »  : la vie avec deux enfants en bas âge ;
//   3 « rude »      : un mauvais trimestre (maladies, fatigue, l'app délaissée).
const NIVEAUX = {
  1: { trousParAn: 3, trouJours: [2, 4], oubliCuisson: 0.08, rangeTard: 0.1, reponseFausse: 0.1, conjointe: 0.1, changeAvis: 0.07, appetit: 0.15, drive: 0.05, impulsif: 0.15, garde: 0.2, resteTourne: 0.01, voitTourne: 0.6, maladesParAn: 3, maladeApp: 0.5, livraisonsRateesParAn: 2, midiDehors: 0.05, grignotage: 0.2 },
  2: { trousParAn: 6, trouJours: [3, 6], oubliCuisson: 0.15, rangeTard: 0.15, reponseFausse: 0.2, conjointe: 0.2, changeAvis: 0.14, appetit: 0.3, drive: 0.1, impulsif: 0.3, garde: 0.35, resteTourne: 0.02, voitTourne: 0.4, maladesParAn: 6, maladeApp: 0.35, livraisonsRateesParAn: 4, midiDehors: 0.1, grignotage: 0.35 },
  3: { trousParAn: 10, trouJours: [4, 8], oubliCuisson: 0.3, rangeTard: 0.25, reponseFausse: 0.3, conjointe: 0.35, changeAvis: 0.25, appetit: 0.45, drive: 0.2, impulsif: 0.5, garde: 0.5, resteTourne: 0.04, voitTourne: 0.25, maladesParAn: 9, maladeApp: 0.2, livraisonsRateesParAn: 6, midiDehors: 0.15, grignotage: 0.5 },
};
const CX = NIVEAUX[CHAOS] ?? null;
/** Vrai avec la probabilité `p`, tirée pour ce jour et cette nature. */
const arrive = (p, ...quoi) => !!CX && tirage(...quoi) < p;
/** Un facteur autour de 1 (±`s`, borné), pour ce jour et cette chose. */
const bruit = (s, ...quoi) => (CX ? Math.min(1.8, Math.max(0.5, 1 + (tirage(...quoi) * 2 - 1) * s * 1.7)) : 1);
/** Les épisodes d'une année (maladies, trous, livraisons ratées) : des débuts
 *  tirés sur 365 jours à partir de DEBUT — un passage de 90 jours en voit le quart. */
function episodes(nature, n, [min, max]) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const debut = Math.floor(tirage(nature, k, "debut") * 365);
    out.push({ debut, fin: debut + min + Math.floor(tirage(nature, k, "duree") * (max - min + 1)) - 1 });
  }
  return out;
}
const EPISODES = CX
  ? {
      trou: episodes("trou", CX.trousParAn, CX.trouJours),
      malade: episodes("malade", CX.maladesParAn, [1, 4]),
      livraison: episodes("livraison", CX.livraisonsRateesParAn, [1, 1]),
    }
  : { trou: [], malade: [], livraison: [] };
const dansEpisode = (nature, idx) => EPISODES[nature].some((e) => idx >= e.debut && idx <= e.fin);
const finDEpisode = (nature, idx) => EPISODES[nature].some((e) => idx === e.fin + 1);
// GESTES=1 (PERSONA=moi) : le foyer CORRIGE l'app, parfois. Sans lui, le
// chaos mesure une app que personne ne reprend : un manque découvert au
// placard n'est jamais dit, un midi dehors jamais signalé. Avec lui, il mesure
// si les gestes de correction (« il en manque ? » sur la carte du soir, T207 ;
// « pas ce midi », T206) suffisent à ramener l'app vers la cuisine.
// Le taux baisse avec le chaos : le foyer soigneux corrige plus souvent que
// celui d'un mauvais trimestre. Au niveau 0, toujours.
const GESTES = MOI && process.env.GESTES === "1";
const TAUX_GESTE = { 0: 1, 1: 0.6, 2: 0.4, 3: 0.2 };
/** Le foyer fait-il ce geste-là, ce jour-là ? Tiré comme le chaos : même
 *  graine, mêmes gestes. */
const corrige = (...quoi) => GESTES && tirage("geste", ...quoi) < (TAUX_GESTE[CHAOS] ?? 1);
const OUT = process.env.OUT;
const PROFILE = process.env.PROFILE;
mkdirSync(`${OUT}/captures`, { recursive: true });
const ETAT = `${OUT}/etat.json`;
const JOURNAL = `${OUT}/jours.jsonl`;
const NOTES = `${OUT}/notes.jsonl`;

const cat = JSON.parse(readFileSync("public/cuisine-data.json", "utf8"));
const platParTitre = new Map(cat.plats.map((p) => [p.titre.trim(), p]));
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[-_'’]/g, " ").replace(/\s+/g, " ").trim();
const idParNom = new Map();
for (const p of cat.plats) for (const i of p.ingredients) { idParNom.set(norm(i.id), i.id); idParNom.set(norm(i.nom), i.id); if (i.ref) idParNom.set(norm(i.ref), i.id); }
// T198 — LES NOMS DU STOCK AUSSI : les sacs, la viande du congélateur ne sont
// le nom d'aucune ligne de recette, et leur achat se perdait.
for (const [id, nom] of Object.entries(cat.rayons.noms ?? {})) { if (!idParNom.has(norm(nom))) idParNom.set(norm(nom), id); if (!idParNom.has(norm(id))) idParNom.set(norm(id), id); }
for (const d of cat.fond?.denrees ?? []) if (!idParNom.has(norm(d.ingredient))) idParNom.set(norm(d.ingredient), d.ingredient);
const toujours = new Set(cat.rayons.placard);
const rayonDe = new Map();
for (const [r, ids] of Object.entries(cat.rayons.rayons ?? {})) for (const id of ids) rayonDe.set(id, r);
// LE PRIMEUR POURRIT AUSSI (19/12). Le rayon s'appelle « primeur », pas
// « fruits et légumes » : l'expression ne le reconnaissait pas, et le monde
// simulé n'a jamais jeté une salade, une banane ni une pomme — quinze kilos de
// pommes au fond du bac en fin de trimestre. Le frais est ce qui sort de ces
// rayons, sauf la conserve, le bocal, le sec qui s'y rangent (champignons en
// conserve au primeur, sardines en boîte à la poissonnerie). Le fumé sous
// vide garde sa fenêtre (`conservation.yaml`).
const FRAIS = /primeur|frais|fruit|legume|boucher|poisson|cremerie|crèmerie|laitier|fromage/i;
const estFrais = (id) => FRAIS.test(rayonDe.get(id) ?? "") && !/conserve|boite|bocal|sech/.test(id ?? "");

// ───────────────────────────────────────────────────────────── le calendrier
const DEBUT = new Date(`${process.env.DEBUT ?? "2026-10-16"}T00:00:00`);
const N = +(process.argv[2] ?? 365);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const entre = (j, a, b) => j >= a && j <= b;

// Les événements. `prevu` = connu d'avance (on peut planifier autour) ; sinon il tombe.
function evenements(j) {
  const e = [];
  const absent = [
    ["2026-12-20", "2026-12-27", "Noël dans la famille"],
    ["2027-02-20", "2027-02-27", "vacances au ski"],
    ["2027-05-06", "2027-05-09", "pont de l'Ascension"],
    ["2027-08-01", "2027-08-21", "vacances d'été"],
  ];
  for (const [a, b, q] of absent) if (entre(j, a, b)) e.push({ type: "absent", prevu: true, quoi: q });
  const invites = {
    "2026-11-01": [8, "Toussaint : déjeuner de famille, 8 couverts", "dejeuner"],
    "2026-12-31": [6, "Réveillon avec 4 amis", "diner"],
    "2027-03-28": [6, "Pâques : 6 couverts", "dejeuner"],
    "2027-06-19": [10, "anniversaire du petit, 10 personnes", "dejeuner"],
    "2027-09-25": [6, "dîner avec les voisins", "diner"],
  };
  if (invites[j]) e.push({ type: "invites", prevu: true, parts: invites[j][0], quoi: invites[j][1], repas: invites[j][2] });
  if (j === "2027-02-14") e.push({ type: "deux", prevu: true, quoi: "Saint-Valentin, le petit chez ses grands-parents", parts: 2 });
  if (j === "2027-06-02") e.push({ type: "invites", prevu: false, parts: 5, quoi: "deux amis passent à l'improviste", repas: "diner" });
  // Les imprévus.
  if (entre(j, "2026-11-12", "2026-11-14")) e.push({ type: "malade", prevu: false, quoi: "le petit est malade, on mange des pâtes" });
  if (j === "2026-11-28" || j === "2027-04-24") e.push({ type: "rupture", prevu: false, quoi: "deux articles manquent en rayon" });
  if (j === "2027-01-08") e.push({ type: "panne-congelo", prevu: false, quoi: "coupure de courant de 14 h, le congélateur a décongelé" });
  if (entre(j, "2027-01-20", "2027-01-30")) e.push({ type: "four-en-panne", prevu: false, quoi: "le four est en panne" });
  if (j === "2027-03-05" || j === "2027-10-01") e.push({ type: "dehors", prevu: false, quoi: "invités au dernier moment chez des amis" });
  if (j === "2027-04-17") e.push({ type: "liste-oubliee", prevu: false, quoi: "liste oubliée, courses de mémoire" });
  if (j === "2027-05-21") e.push({ type: "jete", prevu: false, quoi: "un reste a tourné avant sa date" });
  if (entre(j, "2027-07-05", "2027-07-31") && new Date(j).getDay() === 3) e.push({ type: "don", prevu: false, quoi: "courgettes et tomates du jardin d'un voisin" });
  if (entre(j, "2027-07-12", "2027-07-18")) e.push({ type: "canicule", prevu: false, quoi: "canicule, pas de four" });
  if (j === "2027-09-10") e.push({ type: "rate", prevu: false, quoi: "plat brûlé, pizza commandée" });
  if (j === "2027-10-04") e.push({ type: "panne-frigo", prevu: false, quoi: "le frigo lâche dans la nuit" });
  if (j === "2027-03-15") e.push({ type: "batch", prevu: true, quoi: "dimanche de batch cooking" });
  // ALEA > 1 : des imprévus en plus, tirés par la date (le même jour donne le même tirage).
  if (ALEA > 1 && !e.some((x) => x.type === "absent")) {
    const h = ([...j].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261) % 100000) / 100000;
    const k = ALEA - 1;
    if (h < 0.03 * k) e.push({ type: "invites", prevu: false, parts: 5, quoi: "des amis à dîner, à l'improviste", repas: "diner" });
    else if (h < 0.06 * k) e.push({ type: "dehors", prevu: false, quoi: "dîner dehors, au dernier moment" });
    else if (h < 0.08 * k) e.push({ type: "rate", prevu: false, quoi: "plat raté" });
  }
  return e;
}

// ───────────────────────────────────────────────────────────── l'état
const etat = existsSync(ETAT)
  ? JSON.parse(readFileSync(ETAT, "utf8"))
  : { jour: 0, reel: {}, restes: [], recents: [], compte: { cuits: 0, restesManges: 0, jetes: 0, gaspilleG: 0 } };
const sauver = () => writeFileSync(ETAT, JSON.stringify(etat));
const note = (j, type, texte, extra = {}) => { appendFileSync(NOTES, JSON.stringify({ j, type, texte, ...extra }) + "\n"); console.log(`  ⚑ ${type} — ${texte}`); };
/** Le registre du chaos : chaque accident, compté et noté — y compris ceux qui
 *  n'ont rien changé, pour ne pas lire seulement ceux qui cassent. */
let statsDuJour = null;
const chaos = (j, nature, texte, extra = {}) => {
  etat.compte.chaos = { ...(etat.compte.chaos ?? {}), [nature]: ((etat.compte.chaos ?? {})[nature] ?? 0) + 1 };
  if (statsDuJour) statsDuJour.chaos = [...(statsDuJour.chaos ?? []), nature];
  note(j, "chaos", texte, { chaos: nature, ...extra });
};


// LE REPLI SE MANGE DANS LE VRAI PLACARD. Pâtes ou gnocchis, ~100 g par part :
// s'il n'y en a pas assez, il n'y a rien à manger ce soir — on le compte, on ne
// l'invente pas. L'app n'en sait rien (aucun geste « ce soir, des pâtes »).
function repliMange(j, stats, pourquoi = "repli") {
  const besoin = 250;
  for (const id of ["pates", "gnocchis"]) {
    const r = etat.reel[id];
    if (r && r.q >= besoin) {
      r.q -= besoin;
      stats.diner = `${pourquoi} : ${id === "pates" ? "pâtes" : "gnocchis"} (hors app)`;
      etat.compte.replis = (etat.compte.replis ?? 0) + 1;
      return true;
    }
  }
  stats.diner = `${pourquoi} : RIEN — ni pâtes ni gnocchis au placard`;
  etat.compte.rien = (etat.compte.rien ?? 0) + 1;
  note(j, "rien", `${pourquoi} sans pâtes ni gnocchis dans la cuisine réelle`);
  return false;
}
// ───────────────────────────────────────────────────────────── le navigateur
const ctx = await chromium.launchPersistentContext(PROFILE, {
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block",
});
const page = ctx.pages()[0] ?? (await ctx.newPage());
page.setDefaultTimeout(15_000);
let jourCourant = "";
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error") erreurs.push(m.text().slice(0, 300)); });

let taps = 0;
const tap = async (loc) => { taps += 1; await loc.dispatchEvent("click"); };
const texte = () => page.evaluate(() => document.body.innerText);
const aller = async (route) => { await page.goto(`${URL}/#/${route}`); await page.waitForTimeout(250); };
const attendre = async (sel, t = 15_000) => page.locator(sel).first().waitFor({ timeout: t });
const capture = async (nom) => { try { await page.screenshot({ path: `${OUT}/captures/${nom}.png`, fullPage: false }); } catch {} };

async function ouvrirJour(j, heure = "07:30") {
  await page.clock.setFixedTime(new Date(`${j}T${heure}:00`));
  // LE TÉLÉPHONE QU'ON RALLUME prévient l'app (`nav/reveil.ts`) ; l'horloge
  // simulée, non. Sans ce réveil, le cockpit gardait la veille et un midi sur
  // huit ouvrait « Ce repas n'est plus là ».
  await page.evaluate(() => window.dispatchEvent(new Event("focus"))).catch(() => {});
  await aller("cockpit");
  await attendre(".co-barre", 30_000);
}

// ───────────────────────────────────────────────────────────── le monde réel
// T134 — UNE LIGNE « POUR LE FOND » SE COMPTE EN UNITÉS D'ACHAT (« 2 unités »),
// et le grand livre en unités de recette. Sans conversion, deux sachets de
// lentilles valaient 2 g et le premier hachis les vidait. Une unité du fond =
// son poids quand `fond.yaml` le dit (« sachet de 500 g »), son compte (« boîte
// de 6 »), une recette pour une boîte, une brique ou un tube, deux sinon.
const UNITE_RECETTE = new Map(), QTE_RECETTE = new Map();
for (const p of cat.plats) for (const i of p.ingredients) {
  if (i.base || i.assaisonnement) continue;
  const id = cat.rayons.aliases?.[i.id] ?? i.id;
  if (!UNITE_RECETTE.has(id)) UNITE_RECETTE.set(id, i.unit);
  QTE_RECETTE.set(id, Math.max(QTE_RECETTE.get(id) ?? 0, i.qty ?? 0));
}
const UNITE_FOND = new Map((cat.fond?.denrees ?? []).map((d) => [d.ingredient, d.unite ?? ""]));
function parUniteDuFond(id) {
  const u = UNITE_FOND.get(id); if (u === undefined) return null;
  const typ = QTE_RECETTE.get(id) || 1;
  const enMasse = /^(g|ml)$/.test(UNITE_RECETTE.get(id) ?? "");
  const g = /(\d+(?:[.,]\d+)?)\s*(kg|g)\b/.exec(u);
  if (g) { const grammes = parseFloat(g[1].replace(",", ".")) * (g[2] === "kg" ? 1000 : 1); return enMasse ? grammes : Math.max(1, Math.round(grammes / 150)); }
  const n = /de (\d+)\b/.exec(u); if (n) return +n[1];
  return /bo[iî]te|brique|bocal|tube/.test(u) ? typ : 2 * typ;
}

// LES UNITÉS DU MONDE RÉEL. Le placard tient chaque denrée dans UNE unité (la
// première que le corpus emploie) ; une recette qui la dit autrement se
// convertit : « 300 g de poireau » ne vide pas un stock compté en pièces.
const POIDS_PIECE = { courge: 1000, concombre: 300, avocat: 200, "salade-verte": 300, pomelo: 400, anchois: 4, cornichons: 8, radis: 15, "radis-long": 250, ail: 6, "ail-noir": 40, "champignons-paris": 20, pruneaux: 10, "sardines-boite": 25, sardines: 60, saumon: 130, "saucisse-fumee": 250, saucisses: 100, dinde: 3500, "chevre-demi-sec": 60, "petits-suisses": 60, "pate-feuilletee": 230, "pate-brisee": 230, "feuilles-brick": 17, biscottes: 8, "pain-levain": 40, coppa: 15, seitan: 30, betterave: 20, "poudre-a-lever": 11, "levure-boulangere": 25, "bouillon-legumes": 10, "bouillon-volaille": 10, "sucre-vanille": 7.5, "gousse-vanille": 3, cebette: 20, "tomates-roma": 80, fenouil: 250, "chou-frise": 800, "chou-chinois": 800, "chou-romanesco": 600, "ail-des-ours": 2, oseille: 2, orties: 2, "navet-primeur": 80, "navets-roses": 80, topinambours: 60, "patate-douce": 300, patidou: 500, gingembre: 30, "piment-frais": 10, tortillas: 40, "pains-burger": 60, "galettes-sarrasin": 50, "galettes-riz": 10, crevettes: 15, "poisson-entier": 400, canette: 1800, poireau: 200, oignon: 120, "oignon-rouge": 120, carottes: 100, pommes: 150, poires: 150, peches: 150, abricots: 50, melon: 1000, fraises: 12, banane: 120, "pomme-de-terre": 150, potimarron: 1200, courgettes: 200, tomates: 120, citron: 100, oeufs: 55, echalote: 30, navets: 120, panais: 150, brocoli: 400, "chou-fleur": 800, "yaourt-nature": 125, basilic: 1, menthe: 1, persil: 1, "olives-noires": 4, jambon: 40, "jambon-cru": 17, poulet: 1500, "tomates-cerises": 15, champignons: 20, noix: 5 };
// LE SUBSTITUT A UNE UNITÉ (19/12). Le congélateur du fond (légumes surgelés,
// viande en portions, pain congelé…) n'est nommé par aucune ligne de recette :
// les recettes l'atteignent par leurs remplaçants (`equivalences.yaml`). Sans
// unité de recette, « un sachet de 1 kg » valait 1, et une recette qui en
// prenait 400 g le vidait d'un coup — ou, par `consommer`, n'y touchait jamais.
// Il se compte en grammes ; une pièce de recette (« 2 courgettes ») y pèse ce
// que pèse la pièce d'origine.
for (const p of cat.plats) for (const i of p.ingredients) for (const r of i.remplacants ?? []) {
  if (!UNITE_RECETTE.has(r.id)) UNITE_RECETTE.set(r.id, "g");
  if (POIDS_PIECE[r.id] == null && POIDS_PIECE[i.id] != null) POIDS_PIECE[r.id] = POIDS_PIECE[i.id];
}
// LE CONTENANT SANS TAILLE (19/12). « Un bocal » d'olives valait une olive,
// « une bouteille » de vinaigre une cuillère : la cuisine réelle partait vide
// de ces denrées, et l'app paraissait croire à tort. Ce qu'un contenant tient,
// en unité du placard réel.
const CONTENANT = { "olives-noires": 40, cornichons: 40, vinaigre: 50, "haricots-verts-surgeles": 750, "legumes-surgeles": 750 };
// Un contenant pesé qu'aucune recette ne nomme se compte en grammes : sans unité,
// un sachet acheté comptait 750 et son prix valait pour 1.
for (const id of Object.keys(CONTENANT)) if (!UNITE_RECETTE.has(id)) UNITE_RECETTE.set(id, "g");
function versBase(id, qty, unit) {
  const base = UNITE_RECETTE.get(id) ?? unit;
  if (!unit || unit === base) return qty;
  const masse = { g: 1, kg: 1000, ml: 1, cl: 10, l: 1000 };
  if (masse[unit] && masse[base]) return qty * masse[unit] / masse[base];
  const pp = POIDS_PIECE[id] ?? 150;
  const compte = /^(pièce|pot|unité|botte|tête|gousse)$/;
  if (unit === "gousse" && base === "tête") return qty / 10;
  if (unit === "tête" && base === "gousse") return qty * 10;
  if (masse[unit] && compte.test(base)) return qty * masse[unit] / pp;
  if (compte.test(unit) && masse[base]) return qty * pp / masse[base];
  return qty; // pot ↔ pièce, brin, c. à s. : à l'unité près
}
function enGrammes(id, q) {
  const base = UNITE_RECETTE.get(id) ?? "";
  const masse = { g: 1, kg: 1000, ml: 1, cl: 10, l: 1000 };
  if (masse[base]) return q * masse[base];
  if (base === "gousse") return q * 6;
  if (base === "tête") return q * 60;
  return q * (POIDS_PIECE[id] ?? 100);
}
/** Ce que dit une ligne d'achat (« 9 packs de 4 », « 1 filet de 1 kg », « 400 g »), en unité du placard réel. */
function quantiteAchat(id, txt) {
  const cond = /^\s*([\d.,]+)\s+[^\d]+?\s+de\s+([\d.,]+)\s*(kg|g|l|cl|ml)?\b/i.exec(txt);
  const m = /([\d.,]+)\s*(kg|g|l|cl|ml)?\b/i.exec(txt);
  const n0 = m ? parseFloat(m[1].replace(",", ".")) : 1;
  if (cond) {
    const n = parseFloat(cond[1].replace(",", ".")), x = parseFloat(cond[2].replace(",", "."));
    const uc = (cond[3] ?? "").toLowerCase();
    return uc ? versBase(id, n * x, uc) : n * x;
  }
  if (/unit[ée]/.test(txt) && parUniteDuFond(id) != null) return n0 * parUniteDuFond(id);
  if (/t[êe]te/.test(txt)) return versBase(id, n0, "tête");
  if (CONTENANT[id] && !m?.[2]) return n0 * CONTENANT[id];
  const u = (m?.[2] ?? "").toLowerCase();
  return u ? versBase(id, n0, u) : versBase(id, n0, "pièce");
}
/** Une unité d'achat du fond (« pack de 4 »), en unité du placard réel. */
const UNITE_ACHAT = new Map((cat.fond?.denrees ?? []).map((d) => [cat.rayons.aliases?.[d.ingredient] ?? d.ingredient, d.unite ?? "pièce"]));
// « 1 kg en vrac », « 500 g en vrac » : l'unité porte déjà sa quantité.
const unDuFond = (id) => { const u = UNITE_ACHAT.get(id) ?? "pièce"; return quantiteAchat(id, /^\d/.test(u) ? u : `1 ${u}`) || 1; };
// LE PRIX — un relevé de magasin, HORS DU DÉPÔT (`PRIX=…/references.json`) :
// les montants du foyer ne vivent pas dans git. Absent, rien ne se chiffre.
const PRIX = process.env.PRIX && existsSync(process.env.PRIX) ? JSON.parse(readFileSync(process.env.PRIX, "utf8")).articles ?? {} : {};
function prixUnitaire(id) {
  const a = PRIX[id] ?? PRIX[cat.rayons.aliases?.[id] ?? ""]; if (!a?.prix) return null;
  const c = (a.conditionnement ?? "").replace(",", ".");
  let base;
  const mul = /(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s*(kg|g|l|cl|ml)\b/i.exec(c);
  const m = /(\d+(?:\.\d+)?)\s*(kg|g|l|cl|ml)\b/i.exec(c);
  if (mul) base = versBase(id, +mul[1] * +mul[2], mul[3].toLowerCase());
  else if (m) base = versBase(id, +m[1], m[2].toLowerCase());
  else if (/^kg$/i.test(c.trim())) base = versBase(id, 1000, "g");
  else if (/botte/i.test(c)) base = versBase(id, /basilic|persil|ciboulette|menthe|coriandre|herbe/.test(id) ? 30 : 500, "g");
  else if (/(\d+)\s*(cubes|sachets|pièces|feuilles|tranches)|de (\d+)\b|[×x]\s*(\d+)\b/i.test(c)) { const n = /(\d+)\s*(?:cubes|sachets|pièces|feuilles|tranches)|de (\d+)\b|[×x]\s*(\d+)\b/i.exec(c); base = versBase(id, +(n[1] ?? n[2] ?? n[3]), "pièce"); }
  else base = versBase(id, 1, "pièce");
  return base > 0 ? a.prix / base : null;
}
function payer(id, qte) {
  const pu = prixUnitaire(id);
  const c = etat.compte;
  if (pu == null) { c.sansPrix = { ...(c.sansPrix ?? {}), [id]: 1 }; return; }
  c.depense = Math.round(((c.depense ?? 0) + pu * qte) * 100) / 100;
  c.depenseParId = { ...(c.depenseParId ?? {}), [id]: Math.round((((c.depenseParId ?? {})[id] ?? 0) + pu * qte) * 100) / 100 };
}
function acheter(nom, q, j, facteur = 1) {
  const id = idParNom.get(norm(nom)) ?? norm(nom);
  const qte = quantiteAchat(id, q ?? "") * facteur;
  payer(id, qte);
  const r = etat.reel[id] ?? { q: 0, achete: 0 };
  if (r.frais) lotsDuFrais(r); r.q += qte; r.achete = qte; r.le = j; r.frais = estFrais(id); if (r.frais) lotsDuFrais(r);
  etat.reel[id] = r;
}
function consommer(plat, parts) {
  // CHAOS — l'appétit : un enfant boude, un adulte se ressert, on cuisine large.
  const f = Math.max(0.5, parts / (plat.portions || 4)) * bruit(CX?.appetit ?? 0, jourCourant, "appetit", plat.id ?? plat.titre);
  for (const i of plat.ingredients) {
    if (i.base || toujours.has(i.id)) continue;
    // LE REMPLAÇANT SE MANGE AUSSI (19/12) — comme le fait l'app : la ligne
    // d'origine si elle est là, sinon son remplaçant (les courgettes surgelées
    // pour les courgettes). Avant, le congélateur du fond ne se vidait jamais.
    const besoin = (id, ratio = 1) => versBase(id, (i.qty ?? 0) * ratio, i.unit) * Math.min(f, 3);
    const alts = [{ id: i.id, ratio: 1 }, ...(i.remplacants ?? []).map((r) => ({ id: r.id, ratio: r.ratio ?? 1 }))];
    const a = alts.find((x) => (etat.reel[x.id]?.q ?? 0) >= besoin(x.id, x.ratio)) ?? alts.find((x) => (etat.reel[x.id]?.q ?? 0) > 0);
    if (!a) continue;
    const r = etat.reel[a.id];
    r.q = Math.max(0, r.q - besoin(a.id, a.ratio));
  }
}
function reponse(nomQ) {
  const id = idParNom.get(norm(nomQ.replace(/^Des?\s+|^De l[a’']?\s*|\s*\?$/g, "")));
  if (!id) return "Non";
  if (toujours.has(id)) return "Oui";
  const r = etat.reel[id];
  if (!r || r.q <= 0) return faussement("Non", id);
  return faussement(r.q < 0.3 * (r.achete || 1) ? "Il en reste peu" : "Oui", id);
}
/**
 * CHAOS — on répond de mémoire, d'un coup d'œil : « Oui » quand il n'en reste
 * qu'un fond, « Non » quand le second paquet est au fond d'un autre placard.
 */
function faussement(vrai, id) {
  if (!arrive(CX?.reponseFausse ?? 0, jourCourant, "reponse", id)) return vrai;
  const faux = vrai === "Non" ? "Oui" : tirage(jourCourant, "reponse-sens", id) < 0.5 ? "Non" : vrai === "Oui" ? "Il en reste peu" : "Oui";
  chaos(jourCourant, "reponse-fausse", `question « ${id} » : répondu « ${faux} », la cuisine dit « ${vrai} »`, { id });
  return faux;
}
// T136 — LE FRAIS NE POURRIT PAS TOUT EN SEPT JOURS. Une boîte d'œufs tient
// 28 jours, yaourts et fromage râpé fermés trois semaines (`conservation.yaml`,
// familles `fond: true`). À sept jours pour tout le rayon crèmerie, le grand
// livre vidait ces trois denrées sans une cuisson : l'année n° 5 a compté 275
// « manques réels » que l'app ne pouvait pas voir, faute d'un geste à rejouer.
const GARDE_JOURS = new Map();
for (const f of cat.garde ?? []) for (const id of f.ids) GARDE_JOURS.set(id, f.fenetreJours);
// L'ACHAT A SA DATE, PAS LA DENRÉE (19/12). Une seule date par denrée, remise
// à zéro à chaque achat : les bananes achetées deux fois la semaine ne
// pourrissaient jamais, le vieux régime rajeunissait avec le neuf. Le frais
// tient ses lots (`r.lots`, quantité et jour d'achat), réconciliés chaque matin
// avec `r.q` — que des dizaines d'endroits font bouger : ce qui est monté
// depuis hier est un lot du dernier achat, ce qui est descendu part du plus
// ancien (on mange le vieux d'abord). Chaque ajout (achat, don) réconcilie
// avant et après : ce qu'on a mangé avant les courses sort du vieux, l'achat
// devient tout de suite un lot daté, et le dîner du soir sort encore du vieux.
function lotsDuFrais(r) {
  r.lots ??= r.q > 0 ? [{ q: r.q, le: r.le }] : [];
  const somme = r.lots.reduce((n, l) => n + l.q, 0);
  if (r.q > somme + 1e-9) r.lots.push({ q: r.q - somme, le: r.le });
  else if (r.q < somme - 1e-9) {
    let trop = somme - r.q;
    for (const l of r.lots) { const k = Math.min(l.q, trop); l.q -= k; trop -= k; if (trop <= 1e-9) break; }
  }
  r.lots = r.lots.filter((l) => l.q > 1e-9);
  return r.lots;
}
function pourrirLeFrais(j) {
  for (const [id, r] of Object.entries(etat.reel)) {
    if (!r.frais) continue;
    // CHAOS — chaque achat de frais court a sa propre durée : la salade qui
    // tourne en deux jours, celle qui tient dix. Une date imprimée (brique UHT,
    // œufs, sous vide, laitier fermé) fait foi : le hasard n'y touche pas. Sans
    // cette borne, la brique de trois mois tombait à soixante-dix jours et le
    // lait du fond posé finissait à la poubelle dans chaque passage — les deux
    // tiers du gaspillage « dû au chaos » (revue du 19/12).
    const base = GARDE_JOURS.get(id) ?? 7;
    for (const l of lotsDuFrais(r)) {
      const garde = base * (CX && base <= 14 ? 1 - CX.garde + tirage(l.le, "garde", id) * CX.garde * 1.5 : 1);
      if ((new Date(j) - new Date(l.le)) / 864e5 <= garde) continue;
      const g = enGrammes(id, l.q);
      etat.compte.gaspilleG += g; r.q = Math.max(0, r.q - l.q); l.q = 0;
      etat.compte.jetesParId = { ...(etat.compte.jetesParId ?? {}), [id]: Math.round(((etat.compte.jetesParId ?? {})[id] ?? 0) + g) };
    }
    r.lots = r.lots.filter((l) => l.q > 1e-9);
  }
}

// ───────────────────────────────────────────────────────────── les gestes
const DESSERT = /cookie|g[âa]teau|cake|muffin|madeleine|biscuit|compote|confiture|cr[èe]me |smoothie|water|financier|brownie|crumble|clafoutis|panna|mousse au|tarte (aux|au) (pomme|poire|fraise|citron|chocolat)|granola|pancake|cr[êe]pe/i;

/** Choisir une carte comme le ferait le foyer : un vrai repas, pas trop long en semaine, pas déjà mangé cette semaine. */
function choisir(cartes, j, ev) {
  const sem = ![0, 6].includes(new Date(j).getDay());
  const four = ev.some((e) => e.type === "four-en-panne" || e.type === "canicule");
  let raisons = [];
  const ok = cartes.map((c, n) => {
    const p = platParTitre.get(c.titre);
    const pourquoi = [];
    if (DESSERT.test(c.titre) || (p && p.role && p.role !== "plat")) pourquoi.push("pas un repas");
    if (!MOI && sem && c.minutes > 75) pourquoi.push("trop long un soir de semaine");
    if (MOI && c.minutes > 170) pourquoi.push("pas prêt pour 18 h en lançant à 15 h");
    if (!MOI && etat.recents.includes(c.titre)) pourquoi.push("déjà mangé récemment");
    if (MOI && etat.recents.slice(-3).includes(c.titre)) pourquoi.push("mangé ces trois derniers jours");
    const art = +(/\+(\d+)\s*art/.exec(c.meta ?? "")?.[1] ?? 0);
    if (MOI && !JOURS_COURSES.includes(new Date(j).getDay()) && art > 1) pourquoi.push(`${art} articles à acheter un jour sans courses`);
    if (four && p && (p.vaisselle?.id ?? "").match(/plat|moule|four|cocotte/) ) pourquoi.push("demande le four");
    raisons.push(`${c.titre}: ${pourquoi.join(", ") || "ok"}`);
    return { n, ok: !pourquoi.length, pourquoi };
  });
  const legume = (n) => { const p = platParTitre.get(cartes[n].titre); return p && (p.apports?.proteine === "legumineuse" || p.apports?.feculent === "legumineuse"); };
  const prefere = MOI ? (ok.find((x) => x.ok && legume(x.n)) ?? ok.find((x) => x.ok)) : ok.find((x) => x.ok);
  return { choix: prefere?.n ?? -1, raisons, ok };
}
const minutes = (t) => { const h = /(\d+)\s*h\s*(\d+)?/.exec(t); if (h) return +h[1] * 60 + +(h[2] ?? 0); const m = /(\d+)\s*min/.exec(t); return m ? +m[1] : 0; };

/** Une passe du fil. Renvoie le nombre de plats posés. */
async function passe(j, nRepas, ev, stats) {
  await aller("cuisine/fil");
  await attendre(".co-h, .co-question, .co-jouable, .co-vide, button:has-text('repas')", 30_000);
  // Une passe finie ou en cours reste ouverte : on la ferme pour en ouvrir une.
  const fin = page.getByRole("button", { name: "Prévoir un plat de plus" });
  if (await fin.count()) { await tap(fin); await page.waitForTimeout(500); }
  const bouton = nRepas === "courses"
    ? page.getByRole("button", { name: /^Jusqu’aux courses/ })
    : page.getByRole("button", { name: `${nRepas} repas`, exact: true });
  if (!(await bouton.count())) {
    // Pas l'écran « combien ? » : une passe en cours. On la poursuit.
    stats.passeReprise = (stats.passeReprise ?? 0) + 1;
  } else { await tap(bouton); }
  let poses = 0, questions = 0, repioches = 0, ignores = 0, tours = 0;
  const vus = new Set();
  while (tours++ < 120) {
    await page.waitForTimeout(350);
    await page.locator(".co-question, .co-jouable, .co-vide, .co-h").first().waitFor({ timeout: 20_000 }).catch(() => {});
    const url = page.url();
    if (await page.locator(".co-h", { hasText: "C’est prévu" }).count()) break;
    if (await page.locator(".co-question").isVisible().catch(() => false)) {
      const q = (await page.locator(".co-question .nom").innerText()).trim();
      const r = reponse(q);
      questions++;
      await tap(page.locator(".co-question").getByRole("button", { name: r, exact: true }));
      await page.waitForFunction((a) => { const e = document.querySelector(".co-question .nom"); return e ? e.textContent.trim() !== a : true; }, q, { timeout: 15_000 }).catch(() => {});
      continue;
    }
    const cartes = page.locator(".co-jouable");
    const n = await cartes.count();
    if (!n) {
      const vide = await texte();
      if (/Plus de cartes/.test(vide)) note(j, "impasse", "« Plus de cartes pour ce créneau » pendant une passe");
      else if (/n’est plus là|n'est plus là/.test(vide)) note(j, "impasse", "« Ce repas n'est plus là » pendant une passe");
      else note(j, "impasse", "écran du fil sans question ni carte : " + vide.slice(0, 160).replace(/\n/g, " / "));
      const pas = page.getByRole("button", { name: "Pas celui-là" });
      if (await pas.count()) { await tap(pas); ignores++; continue; }
      break;
    }
    const lues = [];
    for (let k = 0; k < n; k++) {
      const c = cartes.nth(k);
      const titre = (await c.locator(".tete .nom").innerText()).trim();
      const meta = await c.locator(".tete .meta").innerText().catch(() => "");
      lues.push({ titre, minutes: minutes(meta), meta, texte: (await c.innerText()).replace(/\n/g, " | ") });
    }
    for (const l of lues) { stats.cartesVues = (stats.cartesVues ?? 0) + 1; if (DESSERT.test(l.titre)) stats.dessertsProposes = (stats.dessertsProposes ?? 0) + 1; if (/finit des paquets entam/.test(l.texte)) stats.entameProposes = (stats.entameProposes ?? 0) + 1; }
    const { choix, raisons } = choisir(lues.filter((l) => !vus.has(l.titre) || true), j, ev);
    if (choix >= 0 && !vus.has(lues[choix].titre)) {
      const t = lues[choix];
      vus.add(t.titre);
      await tap(cartes.nth(choix).getByRole("button", { name: /Je fais ça|Prévoir|Le faire/ }).first());
      poses++;
      etat.recents = [...etat.recents.slice(-10), t.titre];
      stats.poses = [...(stats.poses ?? []), `${t.titre} (${t.meta.replace(/\n/g, " ")})`];
      if (/réchauff/.test(t.meta + t.texte)) stats.restesPoses = (stats.restesPoses ?? 0) + 1;
      await page.waitForURL((u) => u.toString() !== url, { timeout: 10_000 }).catch(() => {});
      continue;
    }
    if (repioches < 3 && (await page.getByRole("button", { name: /Repiocher/ }).count())) {
      repioches++; await tap(page.getByRole("button", { name: /Repiocher/ })); continue;
    }
    // Rien ne convient : on prend quand même la première carte qui est un repas, sinon on passe.
    // LE FOYER RÉEL NE TRANSIGE PAS : sans carte qui tienne, ce sont des pâtes.
    if (MOI) { stats.repliRaisons = raisons.join(" ; ").slice(0, 500); ignores++; await tap(page.getByRole("button", { name: "Pas celui-là" })); break; }
    const repli = lues.findIndex((l) => !DESSERT.test(l.titre));
    if (repli >= 0) {
      stats.compromis = [...(stats.compromis ?? []), raisons.join(" ; ").slice(0, 400)];
      await tap(cartes.nth(repli).getByRole("button", { name: /Je fais ça/ }).first());
      poses++; etat.recents = [...etat.recents.slice(-10), lues[repli].titre];
      stats.poses = [...(stats.poses ?? []), `${lues[repli].titre} (compromis)`];
      await page.waitForURL((u) => u.toString() !== url, { timeout: 10_000 }).catch(() => {});
      continue;
    }
    ignores++; await tap(page.getByRole("button", { name: "Pas celui-là" }));
  }
  if (tours >= 120) note(j, "boucle", "la passe n'a pas fini en 120 tours");
  Object.assign(stats, { passePoses: (stats.passePoses ?? 0) + poses, questions: (stats.questions ?? 0) + questions, repioches: (stats.repioches ?? 0) + repioches, ignores: (stats.ignores ?? 0) + ignores });
  return poses;
}

/** Les courses : cocher au magasin, rentrer à la maison. */
async function courses(j, ev, stats) {
  await aller("cuisine/courses");
  // « .co-kicker » n'existe que s'il y a un rayon à afficher : un jour sans
  // rien à acheter, le harnais plantait (16 jours de l'année n° 12).
  await attendre("h1", 20_000);
  await page.waitForTimeout(600);
  const arts = page.locator("button.co-art");
  const n = await arts.count();
  const lignes = [];
  for (let k = 0; k < n; k++) lignes.push({ nom: (await arts.nth(k).locator(".nom").innerText()).trim(), q: (await arts.nth(k).locator(".q").innerText().catch(() => "")).trim(), pour: (await arts.nth(k).locator(".pour").innerText().catch(() => "")).trim(), classe: await arts.nth(k).getAttribute("class") });
  const rupture = ev.some((e) => e.type === "rupture");
  const oubli = ev.some((e) => e.type === "liste-oubliee");
  const manquants = rupture ? new Set(lignes.filter((l) => !/rentr/.test(l.classe)).slice(0, 2).map((l) => l.nom)) : new Set();
  const txt = await texte();
  const aVerifier = /Vous en avez sûrement — jetez un œil\n+([^\n]*)/i.exec(txt)?.[1] ?? "";
  let coches = 0;
  for (let k = 0; k < n; k++) {
    const l = lignes[k];
    if (/coche|rentre/.test(l.classe ?? "")) continue;
    if (manquants.has(l.nom)) continue;
    if (oubli && k % 4 === 3) continue; // de mémoire, on oublie un article sur quatre
    await tap(arts.nth(k)); coches++;
    await page.waitForTimeout(120);
  }
  // Depuis 7e1b7b2, plus de mode « À la maison » : toucher met dans le sac,
  // « Ranger au stock » fait tout entrer d'un coup.
  // CHAOS — les sacs posés dans l'entrée, « Ranger au stock » oublié : on le
  // touchera demain matin, ou aux courses suivantes.
  const ranger = page.getByRole("button", { name: /Ranger au stock/ });
  if (await ranger.count()) {
    if (arrive(CX?.rangeTard ?? 0, j, "range-tard")) {
      etat.rangerEnAttente = j;
      chaos(j, "range-tard", `courses rentrées, « Ranger au stock » pas touché (${coches} articles dans le sac de l'app)`);
    } else { await tap(ranger); await page.waitForTimeout(800); etat.rangerEnAttente = null; }
  }
  // CHAOS — ce qui arrive vraiment n'est pas ce qu'on a coché : le drive
  // remplace, change le format ou n'a pas l'article ; une livraison arrive à
  // moitié. L'app, elle, a tout rangé tel que la liste le disait.
  const livraisonRatee = !!CX && dansEpisode("livraison", etat.jour);
  for (const l of lignes) {
    if (manquants.has(l.nom) || /rentre/.test(l.classe ?? "")) continue;
    if (CX && /coche/.test(l.classe ?? "")) continue; // déjà dans le sac : acheté la fois d'avant
    if (livraisonRatee && !estFrais(idParNom.get(norm(l.nom))) && tirage(j, "livraison", l.nom) < 0.5) {
      chaos(j, "livraison-ratee", `« ${l.nom} » coché, jamais livré`, { id: l.nom }); continue;
    }
    if (arrive(CX?.drive ?? 0, j, "drive", l.nom)) {
      const t = tirage(j, "drive-sorte", l.nom);
      if (t < 0.4) { chaos(j, "drive-absent", `« ${l.nom} » coché, absent du sac`, { id: l.nom }); continue; }
      const f = t < 0.7 ? 0.5 : 2;
      chaos(j, "drive-format", `« ${l.nom} » : un autre format (×${f})`, { id: l.nom });
      acheter(l.nom, l.q, j, f); continue;
    }
    acheter(l.nom, l.q, j);
  }
  // CHAOS — une promotion, un paquet pris en plus : hors liste, l'app n'en sait rien.
  if (arrive(CX?.impulsif ?? 0, j, "impulsif")) {
    const fond = cat.fond?.denrees ?? [];
    const pris = [];
    for (let k = 0; k < 1 + Math.floor(tirage(j, "impulsif-n") * 2); k++) {
      const d = fond[Math.floor(tirage(j, "impulsif", k) * fond.length)];
      if (!d) continue;
      const id = cat.rayons.aliases?.[d.ingredient] ?? d.ingredient;
      const q = unDuFond(id);
      const r = etat.reel[id] ?? { q: 0, achete: 0 };
      if (r.frais) lotsDuFrais(r); r.q += q; r.achete = q; r.le = j; r.frais = estFrais(id); if (r.frais) lotsDuFrais(r); etat.reel[id] = r; payer(id, q);
      pris.push(id);
    }
    if (pris.length) chaos(j, "impulsif", `hors liste : ${pris.join(", ")}`, { ids: pris });
  }
  // Ce que la liste ne dit pas : on note les lignes qui restent sans rentrer et les orphelins.
  const apres = await texte();
  const orph = /La semaine a changé : (\d+)/.exec(apres)?.[1];
  if (orph) stats.orphelins = +orph;
  if (manquants.size) note(j, "rupture", `non trouvés en rayon : ${[...manquants].join(", ")} — l'app n'a aucun geste pour « pas trouvé », la ligne reste dans la liste`);
  Object.assign(stats, { articles: n, coches, aVerifier: aVerifier.slice(0, 300), plancherLignes: lignes.filter((l) => /plancher|toujours|placard/i.test(l.pour)).length });
  stats.liste = lignes.map((l) => `${l.nom} ${l.q} (${l.pour})`);
  return n;
}

/** Les posés, tels que l'écran les montre. */
async function lirePoses() {
  await aller("cuisine/poses");
  await attendre(".co-barre", 20_000);
  await page.waitForTimeout(500);
  const lots = page.locator(".co-lot");
  const n = await lots.count();
  const out = [];
  for (let k = 0; k < n; k++) out.push({ titre: (await lots.nth(k).locator(".nom").innerText()).trim(), ou: (await lots.nth(k).locator(".ou").first().innerText()).trim(), q: (await lots.nth(k).locator(".q").innerText().catch(() => "")).trim() });
  return out;
}

/** Régler les parts du premier posé — Posés › Changer › « N parts ». */
async function reglerParts(j, voulu, stats) {
  await aller("cuisine/poses"); await attendre(".co-barre");
  await page.waitForTimeout(400);
  const changer = page.locator(".co-lot").first().getByRole("link", { name: "Changer" });
  if (!(await changer.count())) { note(j, "parts", "aucun posé dont régler les parts"); return; }
  await tap(changer);
  const lien = page.getByRole("link", { name: /parts$/ }).first();
  await lien.waitFor({ timeout: 10_000 }).catch(() => {});
  if (!(await lien.count())) { note(j, "parts", "« Changer » n'offre pas le réglage des parts : " + (await texte()).slice(0, 200)); return; }
  const avant = parseFloat((await lien.innerText()).replace(",", "."));
  await tap(lien);
  await page.waitForTimeout(500);
  const plus = page.getByRole("button", { name: voulu > avant ? "plus de parts" : "moins de parts" });
  let k = 0;
  while (k++ < 40) {
    const v = parseFloat(((await page.locator(".co-parts .n, .v, .chiffre").first().innerText().catch(() => "0")) || "0").replace(",", "."));
    if ((voulu > avant && v >= voulu) || (voulu < avant && v <= voulu && v > 0)) break;
    if (!(await plus.count()) || (await plus.isDisabled())) break;
    await tap(plus); await page.waitForTimeout(120);
  }
  const t = await texte();
  stats.parts = { avant, voulu, taps: k, ecran: t.slice(0, 250).replace(/\n/g, " / ") };
}

/** Cuisiner le premier posé, du guide à la sortie. */
/** Les lots de l'app (IndexedDB) : id → {type, band, location}. Pour savoir
 *  lequel une cuisson a pris, et le prendre au monde réel aussi. */
const stockApp = () => page.evaluate(() => new Promise((ok) => { const r = indexedDB.open("intendance"); r.onsuccess = () => { const q = r.result.transaction("stock").objectStore("stock").getAll(); q.onsuccess = () => { r.result.close(); ok(Object.fromEntries(q.result.map((l) => [l.id, { type: l.type, band: l.band, location: l.location, kind: l.kind }]))); }; q.onerror = () => ok({}); }; r.onerror = () => ok({}); })).catch(() => ({}));
const BANDN = (b) => +(/^([\d.]+)/.exec(b ?? "")?.[1] ?? 0);
/** Ce qu'une cuisson a pris aux restes de l'app : [{type, location}] (lots finis ou réduits). */
function prisParLApp(avant, apres) {
  const out = [];
  for (const [id, l] of Object.entries(avant)) {
    if (l.kind !== "reste-plat" && l.kind !== "base") continue;
    const b = apres[id];
    if (!b || BANDN(b.band) < BANDN(l.band) - 1e-9) out.push({ type: l.type, location: l.location });
  }
  return out;
}

/**
 * CHAOS — un plat cuisiné SANS L'APP : par l'autre adulte, de mémoire pendant
 * un trou, ou la fiche lue sans toucher le guide. La cuisine réelle mange la
 * recette entière et range ce qui reste au frigo ; l'app ne sait rien.
 */
function cuisinerHorsApp(j, plat, { qui, genereux = 1, mange = 2.5 } = {}) {
  // Ce que le plat reprend (une base, un reste) : la cuisine réelle le prend aussi.
  for (const a of plat.accepts ?? []) {
    const vivants = etat.restes.filter((r) => !r.jete && r.portions > 0 && (a.kind !== "reste-plat" || r.kind !== "base"));
    const pris = a.type ? vivants.find((r) => r.types.includes(a.type)) : vivants.filter((r) => r.ou === "Frigo").sort((x, y) => x.le.localeCompare(y.le))[0];
    if (pris) { pris.portions = 0; pris.mangeLe = j; etat.compte.restesManges++; }
  }
  const portions = (plat.portions || 4) * genereux;
  consommer(plat, portions);
  const reste = Math.round((portions - mange * bruit(CX?.appetit ?? 0, j, "mange-hors", plat.id)) * 4) / 4;
  if (reste >= 1) {
    const emits = (plat.emits ?? []).filter((e) => e.kind !== "base");
    etat.restes.push({ plat: plat.titre, types: emits.length ? emits.map((e) => e.type) : [`reste-${plat.id}`], kind: "reste-plat", ou: "Frigo", portions: reste, le: j, garde: 3, quoi: `hors app (${qui})`, horsApp: qui });
  }
  etat.compte.cuits++;
  etat.compte.horsApp = (etat.compte.horsApp ?? 0) + 1;
  etat.recents = [...etat.recents.slice(-10), plat.titre];
  etat.manges = [...(etat.manges ?? []).slice(-20), { t: plat.titre, j }];
  return reste;
}
/** Un plat qu'on sait faire sans regarder : un dîner du fond ou un plat déjà
 *  mangé, faisable avec la cuisine RÉELLE, pas mangé ces trois derniers jours. */
function platDeMemoire(j, graine) {
  const connus = [...new Set([...(cat.fond?.diners ?? []).map((d) => d.titre), ...(etat.manges ?? []).map((m) => m.t)])];
  const ok = connus
    .map((t) => platParTitre.get(t))
    .filter((p) => p && (!p.role || p.role === "plat") && !DESSERT.test(p.titre) && !(p.accepts ?? []).some((a) => a.requis) && faisable(p) && !mangeRecemment(p.titre, j));
  return ok.length ? ok[Math.floor(tirage(j, graine) * ok.length)] : null;
}
/** Un reste du frigo réel pour le dîner, sinon les pâtes — sans rien dire à l'app. */
function resteOuPates(j, stats, pourquoi) {
  const r = etat.restes.filter((x) => !x.jete && x.portions >= 2 && x.ou === "Frigo" && x.kind !== "base" && !x.types.some((t) => TYPES_PAIN.has(t) || TYPES_GOUTER.has(t))).sort((a, b) => a.le.localeCompare(b.le))[0];
  if (r) { r.portions = Math.max(0, r.portions - 2.5); if (r.portions <= 0) r.mangeLe = j; stats.diner = `${pourquoi} : reste de ${r.plat} (hors app)`; return; }
  repliMange(j, stats, pourquoi);
}

async function cuisiner(j, ev, stats, { autrement = false, parts = 2.75, deja = null } = {}) {
  let p0;
  const avantApp = await stockApp();
  if (deja) {
    // T128/T129 : « Je lance ça » a posé le plat ET ouvert sa fiche — on y est.
    p0 = { titre: deja };
    await attendre(".co-fiche-tete", 20_000);
  } else {
    const poses = await lirePoses();
    if (!poses.length) return null;
    p0 = poses[0];
    await tap(page.locator(".co-lot").first().getByRole("link", { name: "Voir la recette" }));
    await attendre(".co-fiche-tete", 20_000);
  }
  const ouvrir = page.getByRole("button", { name: /Cuisiner ce plat|Reprendre à l’étape/ });
  if (await ouvrir.count()) await tap(ouvrir);
  await page.waitForTimeout(400);
  // T112 : la mise en place passe avant l'étape 1.
  const parti = page.getByRole("button", { name: /C.est parti/ });
  if (await parti.count()) { stats.miseEnPlace = (stats.miseEnPlace ?? 0) + 1; await tap(parti); await page.waitForTimeout(300); }
  let etapes = 0;
  for (let k = 0; k < 60; k++) {
    const sortie = page.getByRole("button", { name: /C’est rangé comme ça|C’est fait$/ });
    if (await page.locator(".co-encart", { hasText: "C’est prêt" }).count()) break;
    const suiv = page.locator(".co-pas .suiv");
    const term = page.getByRole("button", { name: "Terminer" });
    if (await suiv.count()) {
      const lib = await suiv.innerText();
      await tap(suiv); etapes++;
      await page.waitForTimeout(lib.includes("Terminer") ? 500 : 150);
    } else if (await term.count()) { await tap(term); await page.waitForTimeout(500); }
    else { note(j, "guide", "ni « C'est fait » ni « Terminer » : " + (await texte()).slice(0, 200).replace(/\n/g, " / ")); break; }
  }
  // La sortie.
  const sortieTxt = await texte();
  const lots = [];
  const ls = page.locator(".co-corps .co-lot");
  for (let k = 0; k < (await ls.count()); k++) lots.push({ nom: (await ls.nth(k).locator(".nom").innerText()).trim(), garde: (await ls.nth(k).locator(".q").innerText().catch(() => "")).trim(), tout: (await ls.nth(k).innerText()).replace(/\n/g, " | ") });
  for (const l of lots) if (/il manque/.test(l.tout)) stats.manques = [...(stats.manques ?? []), l.tout.slice(0, 160)];
  const range = page.getByRole("button", { name: "C’est rangé comme ça" });
  const autre = page.getByRole("button", { name: "J’ai fait autrement" });
  const fait = page.getByRole("button", { name: "C’est fait", exact: true });
  let reponseDonnee = "";
  if (autrement && (await autre.count())) {
    // « J'ai fait autrement » : où est parti chaque reste, puis « Noter », puis « Terminer ».
    // Le foyer qui a raté son plat n'en garde rien ; celui qui a improvisé met au frigo.
    await tap(autre); reponseDonnee = "autrement"; await page.waitForTimeout(300);
    const groupes = page.getByRole("radiogroup");
    const ng = await groupes.count();
    const rate = ev.some((e) => e.type === "rate");
    for (let k = 0; k < ng; k++) await tap(groupes.nth(k).getByRole("radio", { name: rate ? "Pas gardé" : "Au frigo" }));
    const noter = page.getByRole("button", { name: "Noter" });
    if (await noter.count()) await tap(noter);
    // L'écriture prend son temps sur une machine chargée : on attend le bouton.
    const fin = page.getByRole("button", { name: "Terminer" });
    await fin.waitFor({ timeout: 10_000 }).catch(() => {});
    if (await fin.count()) await tap(fin);
    else note(j, "sortie", "« J'ai fait autrement » : pas de « Terminer » après « Noter »");
    if (rate) lots.length = 0;
  }
  else if (await range.count()) { await tap(range); reponseDonnee = "rangé"; }
  else if (await fait.count()) { await tap(fait); reponseDonnee = "fait"; }
  else note(j, "sortie", "pas d'écran de sortie : " + sortieTxt.slice(0, 200).replace(/\n/g, " / "));
  if (/Déjà noté/.test(await texte().catch(() => ""))) { note(j, "deja-note", `« ${p0.titre} » : « Déjà noté pour ce repas », rien n'est sorti du stock`); etat.compte.dejaNotes = (etat.compte.dejaNotes ?? 0) + 1; }
  await page.waitForURL((u) => !/cuisiner/.test(u.toString()), { timeout: 10_000 }).catch(() => note(j, "sortie", "la fiche ne s'est pas refermée"));
  const plat = platParTitre.get(p0.titre);
  // LE RESTE NE SORT PAS DE NULLE PART (19/12). La cuisine réelle mangeait la
  // recette pour les parts du soir seulement, puis rangeait en plus les boîtes
  // que la sortie annonçait : chaque dîner agrandi pour le midi ou le
  // congélateur fabriquait ses restes à partir de rien, et le placard réel
  // restait plus plein que celui de l'app (année n° 12, 1er novembre : l'app
  // croit 1 sachet de lentilles vertes, la cuisine en a 2,5). Elle cuit
  // désormais ce qu'on mange ET ce qu'on range. Une fournée ou un apéro passent
  // déjà la recette entière (`parts` = ses portions) : rien à ajouter.
  let rangees = 0;
  if (plat && parts !== plat.portions) for (const l of lots) {
    const e = (plat.emits ?? []).find((x) => norm(l.nom).includes(lisible(x.type)));
    const types = e ? [e.type] : (plat.emits ?? []).map((x) => x.type);
    if (e?.kind === "base" || types.some((t) => TYPES_GOUTER.has(t) || TYPES_PAIN.has(t))) continue;
    const nParts = /([\d,.]+)\s*(part|portion)/.exec(l.nom), nRepas = /([\d,.]+)\s*repas/.exec(l.nom);
    rangees += nParts ? parseFloat(nParts[1].replace(",", ".")) : nRepas ? parseFloat(nRepas[1].replace(",", ".")) * MIDI_PARTS : 0;
  }
  if (plat) consommer(plat, parts + rangees);
  // Le monde réel mange aussi les restes que le plat réclame : la bolognaise
  // des pâtes, le poulet des fajitas, n'importe quel reste pour « Reste réchauffé ».
  // CE QUE L'APP A PRIS, LE MONDE RÉEL LE PREND : le lot que la cuisson a fini
  // dans l'app (lu avant/après), le plus ancien de ce type au même endroit.
  const prisApp = prisParLApp(avantApp, await stockApp());
  for (const a of plat?.accepts ?? []) {
    const vivants = etat.restes.filter((r) => !r.jete && r.portions > 0);
    const lu = prisApp.shift();
    const parApp = lu && vivants.filter((r) => r.types.includes(lu.type)).sort((x, y) => Number((y.ou === "Frigo") === (lu.location === "frigo")) - Number((x.ou === "Frigo") === (lu.location === "frigo")) || x.le.localeCompare(y.le))[0];
    const pris = parApp ? parApp : a.type
      ? vivants.filter((r) => r.types.includes(a.type)).sort((x, y) => (x.ou === "Frigo" ? -1 : 1) - (y.ou === "Frigo" ? -1 : 1))[0]
      : vivants.filter((r) => r.ou === "Frigo")[0] ?? vivants[0];
    if (pris) { pris.portions = 0; pris.mangeLe = j; pris.parPlat = p0.titre; etat.compte.restesManges++; }
    else if (a.requis) note(j, "chaine", `« ${p0.titre} » réclame ${a.type ?? "un reste"} que la maison n'a pas (l'app l'a cru disponible)`);
  }
  // Le monde réel garde ce que la sortie a dit de ranger (ou tout au frigo si « autrement »).
  for (const l of lots) {
    const m = /^(Frigo|Congélo|Congélateur)[^·]*·\s*(.*)$/.exec(l.nom);
    // « 3 parts », ou « 1 repas » : un repas de l'app est celui du foyer (le midi
    // des quatre en prend un : `partsDuMidi`). Le harnais lisait « 2 parts » par
    // défaut, et le midi des quatre finissait chaque jour sur une omelette.
    const nParts = /([\d,.]+)\s*(part|portion)/.exec(l.nom), nRepas = /([\d,.]+)\s*repas/.exec(l.nom);
    // Le lot EST un des emits du plat : on le retrouve par son nom lisible, pour
    // savoir si c'est un reste à manger ou une BASE (pois chiches cuits, bouillon)
    // qu'un autre plat attend — le midi ne mange pas une base.
    const emits = plat?.emits ?? [];
    const e = emits.find((x) => norm(l.nom).includes(lisible(x.type)));
    // T198 — UN GOÛTER OU UN MATIN DE PAIN EST UNE PART : la routine en prend
    // une par jour, comme l'app. « 2 repas » de compote comptaient six goûters
    // (× MIDI_PARTS), et le congélateur réel montait trois fois plus vite.
    const routine = (e ? [e.type] : emits.map((x) => x.type)).some((t) => TYPES_GOUTER.has(t) || TYPES_PAIN.has(t));
    const portions = routine
      ? (nRepas ? parseFloat(nRepas[1].replace(",", ".")) : BAND((e ?? emits.find((x) => TYPES_GOUTER.has(x.type) || TYPES_PAIN.has(x.type)))?.band))
      : (nParts ? parseFloat(nParts[1].replace(",", ".")) : nRepas ? parseFloat(nRepas[1].replace(",", ".")) * MIDI_PARTS : 2)
        // CHAOS — la boîte ne tient pas ce que la sortie a dit : les enfants ont
        // boudé (il en reste plus), quelqu'un s'est resservi (il en reste moins).
        * (2 - bruit(CX?.appetit ?? 0, j, "restes", p0.titre, l.nom));
    // T198 — un lot au congélateur prend des sacs, et la cuisine réelle les dépense.
    if (!autrement && m?.[1] && m[1] !== "Frigo") {
      const n = Math.max(1, Math.ceil(nRepas ? parseFloat(nRepas[1].replace(",", ".")) : 1));
      if (!prendre("sacs-congelation", n)) { etat.compte.sansSac = (etat.compte.sansSac ?? 0) + 1; note(j, "sacs", `plus de sacs pour ranger « ${l.nom} »`); }
      etat.compte.sacs = (etat.compte.sacs ?? 0) + n;
    }
    etat.restes.push({ plat: p0.titre, types: e ? [e.type] : emits.map((x) => x.type), kind: e?.kind ?? (emits.every((x) => x.kind === "base") ? "base" : "reste-plat"), ou: autrement ? "Frigo" : (m?.[1] ?? "Frigo"), portions, le: j, garde: parseInt(l.garde) || (m?.[1] === "Frigo" ? 3 : 90), quoi: l.nom });
  }
  etat.compte.cuits++;
  stats.cuits = [...(stats.cuits ?? []), { titre: p0.titre, etapes, reponse: reponseDonnee, lots: lots.map((l) => `${l.nom} ${l.garde}`) }];
  return p0.titre;
}

/** Le stock tel que l'app le montre : lots (nom, où, quantité, mots). */
async function lireStock() {
  await aller("cuisine/stock");
  await attendre(".co-barre", 20_000);
  await page.getByText("TOUS LES LOTS", { exact: false }).first().waitFor({ timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const out = [];
    for (const l of document.querySelectorAll(".co-lot")) {
      const nom = l.querySelector(".nom")?.textContent?.trim();
      const ou = [...l.querySelectorAll(".ou")].map((x) => x.textContent.trim()).join(" | ");
      if (!/Frigo|Congélo|Placard/.test(ou) || !l.querySelector("button")) continue;
      out.push({ nom, ou, q: l.querySelector(".q")?.textContent?.trim(), src: [...l.querySelectorAll(".src")].map((x) => x.textContent.trim()).join(" ") });
    }
    return out;
  });
}

/** « Je n'en ai plus » sur le premier lot qui correspond. */
async function plusDe(filtre) {
  // Depuis T141 les lots vivent dans le panneau d'une zone, qu'on ouvre en
  // touchant le frigo ou le congélateur sur le plan ; le bouton d'un reste dit
  // « Fini » (il disait « Je n'en ai plus »).
  await aller("cuisine/stock");
  const plan = page.getByRole("group", { name: /Plan de la cuisine/ });
  await plan.waitFor({ timeout: 20_000 });
  await page.waitForTimeout(400);
  for (const zone of [/^Frigo/, /^Congélo/]) {
    const bouton = plan.getByRole("button").filter({ hasText: zone });
    if (!(await bouton.count())) continue;
    // Le panneau de la zone peut être déjà ouvert : le toucher le refermerait.
    const ouvert = (await page.locator(".st-panneau .nom").first().innerText().catch(() => "")).trim();
    if (!zone.test(ouvert)) { await tap(bouton.first()); await page.waitForTimeout(400); }
    const lots = page.locator(".st-panneau .co-lot").filter({ has: page.getByRole("button", { name: /^Fini$|Je n.en ai plus/ }) });
    const n = await lots.count();
    for (let k = 0; k < n; k++) {
      const t = await lots.nth(k).innerText();
      if (filtre(t)) {
        await tap(lots.nth(k).getByRole("button", { name: /^Fini$|Je n.en ai plus/ }).first());
        await page.waitForTimeout(500);
        return t.split("\n")[0];
      }
    }
  }
  return null;
}

/** Un lot nomme ce qu'il est par son nom lisible (T193), plus par son type. */
const lisible = (ty) => norm(cat.typesLisibles?.[ty] ?? ty.replace(/-/g, " "));
const estDu = (r) => (x) => r.types.some((ty) => norm(x).includes(lisible(ty)));

/**
 * Ce qu'une panne fait VRAIMENT perdre : les restes du lieu qui étaient encore
 * là — pas jetés, pas mangés (ni à la gamelle ni par un plat), pas passés.
 * Le premier passage comptait aussi les restes déjà mangés : un reste fini
 * à midi « mourait » une seconde fois dans la panne.
 */
function perdusDansLaPanne(d, j, lieu) {
  const l = norm(lieu).slice(0, 5);
  return etat.restes.filter((r) => !r.jete && !r.mangeLe && r.portions > 0
    && norm(r.ou).startsWith(l) && (d - new Date(r.le)) / 864e5 <= r.garde);
}

// ───────────────────────────────────────────────────────────── une journée
async function journee(idx) {
  const d = new Date(DEBUT); d.setDate(d.getDate() + idx);
  const j = iso(d);
  jourCourant = j;
  const dow = d.getDay();
  const ev = evenements(j);
  const demain = (k) => { const x = new Date(d); x.setDate(x.getDate() + k); return evenements(iso(x)); };
  const stats = { j, dow, ev: ev.map((e) => e.quoi) };
  taps = 0; erreurs.length = 0;
  const t0 = Date.now();

  await ouvrirJour(j);
  if (idx === 0) await poserFond(j);
  const cockpit = await texte();
  stats.cockpit = (/aujourd'hui\.\n\n([\s\S]*?)\nVOS RUBRIQUES/.exec(cockpit)?.[1] ?? "").replace(/\n/g, " / ").slice(0, 250);
  stats.cuisineFacette = (/Cuisine\n([^\n]*RÉPONDUS[^\n]*\n[^\n]*)/.exec(cockpit)?.[1] ?? "").replace(/\n/g, " / ");
  const absent = ev.some((e) => e.type === "absent");

  // Le monde réel vieillit : le frais pourrit, les restes passent leur date.
  pourrirLeFrais(j);
  for (const r of etat.restes) {
    const age = (d - new Date(r.le)) / 864e5;
    if (!r.jete && r.portions > 0 && age > r.garde) { r.jete = j; etat.compte.jetes++; stats.restesPerimes = (stats.restesPerimes ?? 0) + 1; }
  }

  // Les pannes : on vide ce qui a été perdu, lot par lot, dans l'app.
  for (const e of ev.filter((e) => e.type === "panne-congelo" || e.type === "panne-frigo")) {
    const lieu = e.type === "panne-congelo" ? "Congélo" : "Frigo";
    let n = 0; while (n < 40 && (await plusDe((t) => t.includes(lieu)))) n++;
    for (const r of perdusDansLaPanne(d, j, lieu)) { r.jete = j; r.panne = true; etat.compte.perdusPanne = (etat.compte.perdusPanne ?? 0) + 1; }
    if (lieu === "Frigo") for (const r of Object.values(etat.reel)) if (r.frais) { etat.compte.gaspilleG += r.q; r.q = 0; r.lots = []; }
    note(j, "panne", `${e.quoi} : ${n} lots retirés un par un (« Je n'en ai plus » ×${n}) — pas de geste « tout ce qui était au ${lieu.toLowerCase()} est perdu »${lieu === "Frigo" ? " ; et rien pour le frais acheté (beurre, crème, légumes) qui n'est pas un lot" : ""}`);
  }
  if (ev.some((e) => e.type === "jete")) {
    const r = etat.restes.find((x) => !x.jete && x.ou === "Frigo" && x.portions > 0);
    if (r) { r.jete = j; const t = await plusDe(estDu(r)); note(j, "jete", `reste de « ${r.plat} » tourné : ${t ? "retiré via Je n'en ai plus" : "introuvable dans l'app"}`); }
  }
  if (ev.some((e) => e.type === "don")) {
    note(j, "don", "courgettes et tomates offertes : aucun écran ne permet d'entrer de la nourriture hors liste de courses — le don n'existe pas pour l'app, rien ne propose de le cuisiner");
    for (const id of ["courgette", "tomate"]) { if (etat.reel[id]?.frais) lotsDuFrais(etat.reel[id]); etat.reel[id] = { ...etat.reel[id], q: (etat.reel[id]?.q ?? 0) + 1500, achete: 1500, le: j, frais: true }; if (etat.reel[id].frais) lotsDuFrais(etat.reel[id]); }
  }

  if (!absent) {
    // Planifier : le samedi, ou quand les posés sont épuisés, ou avant un événement prévu.
    let poses = await lirePoses();
    stats.posesMatin = poses.length;
    const retourDeVacances = demain(-1).some((e) => e.type === "absent");
    if (retourDeVacances && poses.length) {
      note(j, "retour", `retour d'absence : ${poses.length} plats posés avant de partir sont toujours là (reportés de jour en jour), leurs produits frais ont tourné`, { poses: poses.map((p) => p.titre) });
      await tap(page.getByRole("button", { name: /J’ai fini — tout effacer/ }));
      await tap(page.getByRole("button", { name: /Oui, j’ai fini/ }));
      await page.waitForTimeout(500);
      poses = [];
    }
    const partirBientot = [1, 2].some((k) => demain(k).some((e) => e.type === "absent"));
    const planif = (dow === 6 || poses.length < 1) && !partirBientot;
    const batch = ev.some((e) => e.type === "batch");
    if (planif || batch) {
      const n = batch ? 5 : dow === 6 ? 7 : 3;
      const posesAvant = poses.length;
      await passe(j, n, ev, stats);
      await courses(j, ev, stats);
      stats.planifie = n;
      poses = await lirePoses();
      if (poses.length === posesAvant) note(j, "passe", `passe de ${n} repas sans aucun plat posé`);
    } else if (partirBientot && poses.length < 1) {
      note(j, "absence", "départ dans deux jours : on improvise sans planifier, rien ne permet de dire à l'app qu'on s'absente");
    }

    // Les invités : régler les parts du plat qu'on va servir.
    for (const e of ev.filter((e) => e.type === "invites" || e.type === "deux")) {
      if (!poses.length) { await passe(j, 1, ev, stats); await courses(j, ev, stats); }
      await reglerParts(j, e.parts, stats);
      if (!e.prevu) note(j, "imprevu", `${e.quoi} : parts montées le soir même ; la liste de courses déjà faite ne le sait pas`);
    }

    // Le déjeuner : le week-end on cuisine, en semaine les adultes emportent un reste.
    if ([0, 6].includes(dow) || ev.some((e) => e.type === "invites" && e.repas === "dejeuner")) {
      const malade = ev.some((e) => e.type === "malade");
      if (!malade) {
        const invite = ev.find((e) => e.type === "invites" && e.repas === "dejeuner");
        await page.clock.setFixedTime(new Date(`${j}T12:00:00`));
        const t = await cuisiner(j, ev, stats, { parts: invite?.parts ?? 2.75 });
        if (!t) stats.dejeunerSansPose = true;
      }
    } else {
      const r = etat.restes.find((x) => !x.jete && x.portions > 0 && x.ou === "Frigo");
      if (r) {
        r.portions -= 2; etat.compte.restesManges++;
        stats.gamelle = r.plat;
        if (r.portions <= 0) {
          const t = await plusDe((x) => estDu(r)(x) && x.includes("Frigo"));
          stats.gamelleRetiree = t ?? "introuvable";
          if (!t) note(j, "reste", `reste de « ${r.plat} » fini à la gamelle, mais l'app n'a pas de lot frigo à son nom (${r.types.join(",")})`);
        } else stats.gamellePartielle = `${r.plat} : il reste ${r.portions} parts — l'app ne sait pas qu'on en a mangé 2`;
      }
    }

    // Le dîner.
    await page.clock.setFixedTime(new Date(`${j}T19:00:00`));
    if (ev.some((e) => e.type === "dehors")) { note(j, "dehors", "dîner dehors à l'improviste : le plat posé de ce soir glisse simplement, rien à dire à l'app"); stats.diner = "dehors"; }
    else if (ev.some((e) => e.type === "malade")) {
      repliMange(j, stats, "malade");
      note(j, "malade", "le petit est malade : pâtes au beurre — pas de plat « simple » dans la main, cuisson non journalisée");
    } else {
      const invite = ev.find((e) => (e.type === "invites" && e.repas === "diner") || e.type === "deux");
      const rate = ev.some((e) => e.type === "rate");
      const autrement = rate || hasard() < 0.05;
      let t = await cuisiner(j, ev, stats, { autrement, parts: invite?.parts ?? 2.75 });
      if (!t) {
        // Rien de posé : on demande un repas au fil, et on le fait.
        await passe(j, 1, ev, stats);
        const n = await courses(j, ev, stats);
        if (n) stats.petitesCourses = n;
        t = await cuisiner(j, ev, stats, { parts: invite?.parts ?? 2.75 });
      }
      stats.diner = t ?? "rien";
      if (rate) note(j, "rate", "plat brûlé : « J'ai fait autrement » range quand même des restes au frigo qui n'existent pas");
    }
  } else {
    stats.absent = true;
  }

  // Le soir : ce qui a passé sa date dans le monde réel quitte aussi l'app.
  for (const r of etat.restes.filter((x) => x.jete === j && !x.retireApp)) {
    r.retireApp = true;
    const t = await plusDe((x) => estDu(r)(x) && x.includes(r.ou.slice(0, 5)));
    stats.jetesApp = [...(stats.jetesApp ?? []), `${r.plat}: ${t ? "retiré" : "déjà absent de l'app"}`];
  }

  // Le dimanche : l'inventaire de l'app contre le monde réel.
  if (dow === 0 || idx === N - 1) {
    const lots = await lireStock();
    const reelsRestes = etat.restes.filter((x) => !x.jete && x.portions > 0);
    stats.inventaire = {
      app: lots.map((l) => `${l.nom} | ${l.ou} | ${l.q} | ${l.src}`),
      reel: reelsRestes.map((r) => `${r.plat} | ${r.ou} | ${r.portions} parts | depuis ${r.le}`),
      frais: Object.entries(etat.reel).filter(([, r]) => r.q > 0).length,
    };
    const st = await texte();
    stats.stockEcran = {
      planchers: (/Le stock d’urgence\n([^\n]*)\n([^\n]*)/.exec(st) ?? []).slice(1).join(" / "),
      gardeManger: (/LE GARDE-MANGER\n([^\n]*)/.exec(st)?.[1] ?? ""),
      plafonds: (/LA CUISINE EST UN LIEU FINI\n([\s\S]*?)Deux plafonds/.exec(st)?.[1] ?? "").replace(/\n/g, " "),
      enAjouter: (/(L’app propose[^\n]*|En garder[^\n]*)/.exec(st)?.[1] ?? ""),
    };
  }
  if (idx % 30 === 0 || ev.length) { await aller("cuisine/stock"); await page.waitForTimeout(800); await capture(`${j}-stock`); await aller("cockpit"); await page.waitForTimeout(600); await capture(`${j}-cockpit`); }

  stats.taps = taps;
  stats.secondes = Math.round((Date.now() - t0) / 1000);
  if (erreurs.length) { stats.erreurs = [...new Set(erreurs)].slice(0, 5); }
  appendFileSync(JOURNAL, JSON.stringify(stats) + "\n");
  console.log(`${j} ${["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][dow]} taps=${taps} ${stats.secondes}s dîner=${stats.diner ?? "-"} ${stats.planifie ? `plan=${stats.planifie} posés=${stats.passePoses} q=${stats.questions} art=${stats.articles}` : ""} ${ev.map((e) => e.type).join(",")}`);
}

// Le fond de roulement (docs/cuisine/fond-de-roulement.md dans Workspace), posé
// au jour 0 avec ce que l'app sait suivre : les planchers du garde-manger.
const FOND = { "pates": 2, "lentilles seches": 1, "pois chiches": 1, "riz rond": 1, "semoule": 1, "pomme de terre": 1, "concentre tomate": 1, "thon boite": 2, "maquereaux boite": 1, "mais": 1, "oignon": 3, "ail": 1 };
async function poserFond(j) {
  if (cat.fond?.denrees?.length) return poserFondCatalogue(j);
  await aller("cuisine/stock"); await attendre(".co-barre"); await page.waitForTimeout(800);
  // Les planchers du placard vivent dans « Réglages du stock », replié par défaut.
  const reglages = page.getByRole("button", { name: /Réglages du stock/ });
  if ((await reglages.count()) && (await reglages.getAttribute("aria-expanded")) === "false") { await tap(reglages); await page.waitForTimeout(500); }
  const ouvrir = page.getByRole("button", { name: "en ajouter un au placard" });
  if (!(await ouvrir.count())) { note(j, "fond", "pas de bouton pour poser un plancher au placard"); return; }
  await tap(ouvrir); await page.waitForTimeout(500);
  const poses = [], absents = [];
  for (const [nom, niveau] of Object.entries(FOND)) {
    const ligne = page.locator(".co-lot").filter({ has: page.locator(".nom", { hasText: new RegExp(`^${nom}$`, "i") }) }).filter({ has: page.getByRole("button", { name: "En garder 1" }) }).first();
    if (!(await ligne.count())) { absents.push(nom); continue; }
    await tap(ligne.getByRole("button", { name: "En garder 1" })); await page.waitForTimeout(300);
    for (let k = 1; k < niveau; k++) {
      const suivi = page.locator(".co-lot").filter({ has: page.locator(".nom", { hasText: new RegExp(`^${nom}$`, "i") }) }).filter({ hasText: /Ne plus suivre/ }).first();
      await tap(suivi.getByRole("button", { name: "+" })); await page.waitForTimeout(200);
    }
    poses.push(`${nom} ${niveau}`);
  }
  note(j, "fond", `fond de roulement posé au placard : ${poses.join(", ")}${absents.length ? ` — introuvables : ${absents.join(", ")}` : ""} ; hors de portée de l'app : lentilles corail, pois cassés, haricots blancs et rouges, gnocchis, avoine, surgelés, conserves de tomates, lait de coco, œufs, carottes, laitages (T114)`);
}

/**
 * T123/T124 : le fond entier (`catalogue/fond.yaml`, 30 denrées) se pose par
 * les posables du placard — « En garder 1 », puis « + » jusqu'au minimum du
 * catalogue. Le nom affiché est l'id sans tirets.
 */
async function poserFondCatalogue(j) {
  await aller("cuisine/stock"); await attendre(".co-barre"); await page.waitForTimeout(800);
  // Les planchers du placard vivent dans « Réglages du stock », replié par défaut.
  const reglages = page.getByRole("button", { name: /Réglages du stock/ });
  if ((await reglages.count()) && (await reglages.getAttribute("aria-expanded")) === "false") { await tap(reglages); await page.waitForTimeout(500); }
  const ouvrir = page.getByRole("button", { name: "en ajouter un au placard" });
  if (!(await ouvrir.count())) { note(j, "fond", "pas de bouton pour poser un plancher au placard"); return; }
  await tap(ouvrir); await page.waitForTimeout(500);
  // Le nom affiché porte accents et ligatures (« œufs », « tomates pelées ») :
  // on retrouve le texte exact de l'écran par le nom normalisé.
  const affiches = new Map();
  for (const t of await page.locator(".co-lot .nom").allInnerTexts()) affiches.set(norm(t.replace(/œ/g, "oe")), t.trim());
  const echap = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const ligneDe = (nom, bouton) => page.locator(".co-lot")
    .filter({ has: page.locator(".nom", { hasText: new RegExp(`^${echap(affiches.get(norm(nom)) ?? nom)}$`, "i") }) })
    .filter({ has: page.getByRole("button", { name: bouton, exact: true }) }).first();
  const poses = [], absents = [];
  // T158 — le geste du foyer : « Suivre ces N essentiels », d'un doigt.
  const tous = page.getByRole("button", { name: /^Suivre (ces|les) \d+/ });
  if (await tous.count()) {
    const n = +(/\d+/.exec(await tous.first().innerText())?.[0] ?? 0);
    await tap(tous.first()); await page.waitForTimeout(1200);
    // Ce que l'app suit désormais, lu à l'écran : c'est cela, et seulement cela,
    // que le foyer a déclaré avoir (« En garder N » = j'en ai).
    const suivis = new Set((await page.locator(".co-lot").filter({ has: page.getByRole("button", { name: "Ne plus suivre" }) }).locator(".nom").allInnerTexts()).map((t) => norm(t.replace(/œ/g, "oe"))));
    for (const { ingredient, minimum } of cat.fond.denrees) {
      const id = cat.rayons.aliases?.[ingredient] ?? ingredient;
      if (!suivis.has(norm(nomDe(id).replace(/œ/g, "oe"))) && !suivis.has(norm(id))) continue;
      const q = minimum * unDuFond(id);
      payer(id, q);
      if (etat.reel[id]?.frais) lotsDuFrais(etat.reel[id]); etat.reel[id] = { ...etat.reel[id], q: (etat.reel[id]?.q ?? 0) + q, achete: q, le: j, frais: estFrais(id) }; if (etat.reel[id].frais) lotsDuFrais(etat.reel[id]);
      poses.push(`${ingredient} ${minimum}`);
    }
    etat.fondPose = n;
    // Le fond de départ se chiffre à part : c'est un capital, pas la dépense de l'année.
    etat.compte.fondInitial = etat.compte.depense ?? 0; etat.compte.depense = 0; etat.compte.depenseParId = {};
    // L'apéro n'est pas au fond : le foyer pose lui-même ses deux bocaux,
    // « En garder 1 » sur la ligne de chacun (le même geste que l'e2e T41).
    await tap(page.getByRole("button", { name: "en ajouter un au placard" })).catch(() => {});
    await page.waitForTimeout(500);
    for (const id of APERO) {
      const nom = nomDe(id);
      const ligne = page.locator(".co-lot").filter({ hasText: new RegExp(`^${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i") }).filter({ has: page.getByRole("button", { name: "En garder 1" }) }).first();
      if (!(await ligne.count())) { note(j, "apero", `pas de « En garder 1 » pour ${nom}`); continue; }
      await tap(ligne.getByRole("button", { name: "En garder 1" })); await page.waitForTimeout(300);
      const q = unDuFond(id) || 1;
      etat.reel[id] = { q, achete: q, le: j, frais: false };
      poses.push(`${id} 1 (apéro)`);
    }
    note(j, "fond", `« Suivre ces ${n} essentiels » : ${n} planchers posés d'un doigt ; le placard réel part plein (${poses.length} denrées suivies : ${poses.join(", ")})`);
    return;
  }
  for (const { ingredient, minimum } of cat.fond.denrees) {
    const nom = ingredient.replace(/-/g, " ");
    const ligne = ligneDe(nom, "En garder 1");
    if (!(await ligne.count())) { absents.push(nom); continue; }
    await tap(ligne.getByRole("button", { name: "En garder 1" })); await page.waitForTimeout(250);
    for (let k = 1; k < minimum; k++) {
      const suivi = ligneDe(nom, "Ne plus suivre");
      await suivi.waitFor({ timeout: 5000 }).catch(() => {});
      await tap(suivi.getByRole("button", { name: "+", exact: true })); await page.waitForTimeout(200);
    }
    poses.push(`${nom} ${minimum}`);
    // « En garder N » dit « j'en ai, garde-m'en au moins N » : le placard réel
    // part plein, à son plancher — comme une cuisine de restaurant au par.
    const id = cat.rayons.aliases?.[ingredient] ?? ingredient;
    const q = minimum * (parUniteDuFond(id) ?? 1);
    if (etat.reel[id]?.frais) lotsDuFrais(etat.reel[id]); etat.reel[id] = { ...etat.reel[id], q: (etat.reel[id]?.q ?? 0) + q, achete: q, le: j, frais: estFrais(id) }; if (etat.reel[id].frais) lotsDuFrais(etat.reel[id]);
  }
  etat.fondPose = poses.length;
  note(j, "fond", `fond de roulement posé au placard (${poses.length}/${cat.fond.denrees.length}) : ${poses.join(", ")}${absents.length ? ` — introuvables : ${absents.join(", ")}` : ""}`);
}

// ───────────────────────────────────────────────────────────── 15 h, « Ce soir » (T127–T129)
const legumineux = (p) => !!(p && (p.apports?.proteine === "legumineuse" || p.apports?.feculent === "legumineuse"));
const SAISONS = cat.saisons?.mois ?? {};
const ALIAS = cat.rayons?.aliases ?? {};
/** Le plat et la saison, comme `saisonDuPlat` : un ingrédient à vraie saison (moins de 12 mois). */
function saisonDe(p, mois) {
  const ids = new Set([...(p?.ingredients ?? []).filter((i) => !i.base), ...(p?.avec ?? [])].map((i) => ALIAS[i.id] ?? i.id));
  let de = 0, hors = 0;
  for (const id of ids) { const m = SAISONS[id]; if (!m || new Set(m).size >= 12) continue; if (m.includes(mois)) de++; else hors++; }
  return hors ? "hors" : de ? "de-saison" : "neutre";
}
/** Mangé ces trois derniers jours — par la date, pas par le rang dans une liste. */
// « Reste réchauffé » n'est pas un plat : c'est un reste différent chaque fois.
// Le refuser « parce qu'on en a mangé avant-hier » remplissait le congélateur.
const mangeRecemment = (titre, j) => titre !== "Reste réchauffé" && (etat.manges ?? []).some((m) => m.t === titre && (new Date(j) - new Date(m.j)) / 864e5 <= 3 && m.j !== j);
/** « Rien à acheter » / « il manque : a, b et 3 autres » → les noms et le compte. */
function lireAchats(t) {
  t = (t ?? "").trim();
  if (/^Rien à acheter/.test(t)) return { n: 0, noms: [] };
  const m = /il manque : (.*)$/.exec(t);
  if (!m) return { n: 0, noms: [], illisible: t };
  const autres = /^(.*) et (\d+) autres$/.exec(m[1]);
  if (autres) { const noms = autres[1].split(", "); return { n: noms.length + +autres[2], noms }; }
  const noms = m[1].split(/, | et /);
  return { n: noms.length, noms };
}
/** Les règles du foyer, appliquées à une carte du soir. */
function juger(c, j, ev) {
  const p = platParTitre.get(c.titre);
  const pourquoi = [];
  const four = ev.some((e) => e.type === "four-en-panne" || e.type === "canicule");
  if (DESSERT.test(c.titre) || (p && p.role && p.role !== "plat")) pourquoi.push("pas un repas");
  if (mangeRecemment(c.titre, j)) pourquoi.push("mangé ces trois derniers jours");
  if (!JOURS_COURSES.includes(new Date(j).getDay()) && c.achats.n > 1) pourquoi.push(`${c.achats.n} articles à acheter un jour sans courses`);
  if (/prêt vers/.test(c.heure)) pourquoi.push("pas prêt pour 18 h en lançant à 15 h");
  if (four && p && (p.vaisselle?.id ?? "").match(/plat|moule|four|cocotte/)) pourquoi.push("demande le four");
  // T134 — LE FOYER NE CUISINE PAS CE QU'IL N'A PAS. Un jour sans courses, au
  // moment de lancer, on ouvre le placard : un ingrédient que le grand livre
  // tient à zéro (et que la carte ne disait pas manquer, donc qu'on n'ira pas
  // chercher) se découvre — noté, et on prend la carte suivante. Un id jamais
  // acheté n'est pas au grand livre : on n'en sait rien, on ne l'invente pas.
  if (!pourquoi.length && p && !JOURS_COURSES.includes(new Date(j).getDay())) {
    // La carte dit les noms COURTS (« il manque : lentilles ») : un préfixe suffit.
    const dits = c.achats.noms.map(norm);
    const dit = (i) => dits.some((d) => norm(i.nom).startsWith(d) || norm(i.id).startsWith(d) || d.startsWith(norm(i.id)));
    // Un remplaçant compte (les courgettes surgelées pour les courgettes), un
    // facultatif non (T186) : ni l'un ni l'autre ne fait un manque réel.
    const connus = (i) => [i.id, ...(i.remplacants ?? []).map((r) => r.id)].map((id) => etat.reel[id]).filter(Boolean);
    const vides = p.ingredients.filter((i) => !i.base && !i.assaisonnement && !i.facultatif && !toujours.has(i.id) && !dit(i)
      && connus(i).length && connus(i).every((r) => r.q <= 0));
    if (vides.length) {
      c.vides = vides;
      const noms = [...new Set(vides.map((i) => i.id))];
      pourquoi.push(`manque réel : ${noms.join(", ")}`);
      note(j, "manque réel", `${c.titre} : ${noms.join(", ")} à zéro dans la cuisine, alors que la carte disait « ${c.achats.n ? c.achats.noms.join(", ") : "rien à acheter"} »`);
      etat.compte.manquesReels = (etat.compte.manquesReels ?? 0) + 1;
    }
  }
  return pourquoi;
}
async function lireCartesDuSoir() {
  return page.evaluate(() => [...document.querySelectorAll(".co-soir:not(.pose):not(.sans-recette)")].map((e) => ({
    titre: e.querySelector(".tete .nom")?.textContent?.trim() ?? "",
    duree: e.querySelector(".tete .meta")?.textContent?.trim() ?? "",
    achatsTxt: e.querySelector(".achats")?.textContent?.trim() ?? "",
    heure: [...e.querySelectorAll(".heure")].map((x) => x.textContent.trim()).join(" | "),
    raison: e.querySelector(".co-action")?.textContent?.trim() ?? "",
  })));
}
/**
 * GESTES — « il en manque ? » sur la carte du soir (T207) : le foyer a ouvert
 * le placard, il dit ce qui n'y est plus. La puce porte le nom court de ce sur
 * quoi la carte compte — l'original ou son remplaçant ; la carte se recalcule
 * sous le doigt, et peut alors compter sur l'autre, vide lui aussi : on
 * rouvre, trois fois au plus. Rend le nombre de puces touchées.
 */
async function direLesManques(j, c) {
  const carte = () => page.locator(".co-soir:not(.pose):not(.sans-recette)", { has: page.locator(".nom", { hasText: c.titre }) }).first();
  const vises = c.vides.flatMap((i) => [i.nom, i.id, ...(i.remplacants ?? []).flatMap((r) => [r.nom, r.id])]).filter(Boolean).map(norm);
  let n = 0;
  for (let tour = 0; tour < 3 && (await carte().count()); tour++) {
    const b = carte().locator(".co-verifier");
    if (!(await b.count())) break;
    if ((await b.getAttribute("aria-expanded")) !== "true") { await tap(b); await page.waitForTimeout(250); }
    const puces = carte().locator(".co-pese .co-avec-puce");
    const libelles = (await puces.allInnerTexts()).map(norm);
    let k = libelles.findIndex((l) => vises.includes(l));
    if (k < 0) k = libelles.findIndex((l) => l && vises.some((v) => v.startsWith(l) || l.startsWith(v)));
    if (k < 0) break;
    await tap(puces.nth(k)); n += 1; await page.waitForTimeout(500);
  }
  etat.compte.gestes = { ...(etat.compte.gestes ?? {}), manques: (etat.compte.gestes?.manques ?? 0) + 1, puces: (etat.compte.gestes?.puces ?? 0) + n };
  note(j, "geste", `« il en manque ? » sur « ${c.titre} » : ${n ? `${n} puce${n > 1 ? "s" : ""} touchée${n > 1 ? "s" : ""}` : "aucune puce ne le nomme"}`, { geste: "manque", puces: n });
  return n;
}

/**
 * La pause de 15 h : le cockpit d'abord (sa ligne nomme le meilleur plat et
 * porte « Je lance ça »), puis « Ce soir » si la tête ne va pas, puis « Voir
 * plus ». Renvoie la carte prise, ou null (repli).
 */
async function pauseDe15h(j, ev, stats, essai = 0) {
  const pris = await pauseDe15hUneFois(j, ev, stats);
  // LA FENÊTRE QUI NE ROULE PAS : l'app restée ouverte sans écriture garde le
  // `jeu` de la veille, et « Je lance ça » ouvre le dîner d'hier (« Ce créneau
  // n'est plus là »). Vu le 2026-11-15, après trois jours sans geste. Le foyer
  // revient à la cuisine et relance : on recharge et on rejoue la pause.
  if (pris && essai === 0 && /n’est plus là|n'est plus là/.test(await texte())) {
    const quoi = (await texte()).split("\n").slice(0, 3).join(" / ").slice(0, 200);
    note(j, "fenetre", `« Je lance ça » (${pris.par} #${pris.pos}) a ouvert un créneau périmé : ${quoi}`);
    stats.creneauPerime = (stats.creneauPerime ?? 0) + 1;
    etat.compte.creneauxPerimes = (etat.compte.creneauxPerimes ?? 0) + 1;
    await page.reload(); await attendre(".co-barre", 30_000);
    delete stats.refus;
    return pauseDe15h(j, ev, stats, 1);
  }
  return pris;
}
async function pauseDe15hUneFois(j, ev, stats) {
  const refus = [];
  await aller("cockpit"); await attendre(".co-barre", 20_000); await page.waitForTimeout(400);
  const tache = page.locator(".co-tache").filter({ has: page.locator(".t", { hasText: /^Ce soir :/ }) }).first();
  if (await tache.count()) {
    const titre = (await tache.locator(".t").innerText()).replace(/^Ce soir :\s*/, "").trim();
    const detail = (await tache.locator(".d").innerText()).trim();
    stats.cockpitSoir = `${titre} — ${detail}`.slice(0, 250);
    if (/^prévu/.test(detail)) {
      // Un plat déjà posé (souvent par un « Je lance ça » tombé sur un créneau
      // périmé) : la ligne n'a plus de bouton. Le foyer le cuisine depuis Posés.
      note(j, "pose-ancien", `le cockpit montre « ${titre} — ${detail} » sans « Je lance ça »`);
      return { titre, achats: { n: 0, noms: [] }, heure: detail, raison: "déjà posé", pos: 0, par: "posé", refus };
    }
    const segs = detail.split(" · ");
    const c = { titre, achats: lireAchats(segs[0]), heure: detail, raison: detail };
    const pourquoi = juger(c, j, ev);
    if (!pourquoi.length) {
      const b = tache.getByRole("button", { name: "Je lance ça" });
      for (let k = 0; k < 30 && (await b.isDisabled().catch(() => true)); k++) await page.waitForTimeout(100);
      const url = page.url();
      await tap(b);
      await page.waitForURL((u) => u.toString() !== url && /cuisiner/.test(u.toString()), { timeout: 10_000 }).catch(() => note(j, "lancer", "« Je lance ça » du cockpit n'a pas ouvert la fiche"));
      return { ...c, pos: 1, par: "cockpit", refus };
    }
    refus.push({ pos: 1, titre, par: "cockpit", pourquoi, ...(c.vides && corrige(j, "manque", titre) ? { aDire: c } : {}) });
  } else stats.cockpitSoir = "pas de ligne « Ce soir : … » au cockpit";
  // « Ce soir », l'écran — deux taps depuis le cockpit.
  if (await tache.count()) await tap(tache.locator("a").first()); else await aller("cuisine/ce-soir");
  await page.locator("section[aria-label='ce soir'], .co-note").first().waitFor({ timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(500);
  if (!/ce-soir/.test(page.url())) { stats.ceSoirUrl = page.url().split("#")[1]; await aller("cuisine/ce-soir"); await page.waitForTimeout(500); }
  for (const r of refus.filter((x) => x.aDire)) { await direLesManques(j, r.aDire); delete r.aDire; }
  let cartes = await lireCartesDuSoir();
  stats.nCartes = cartes.length;
  let plusOuvert = false;
  for (let tour = 0; tour < 2; tour++) {
    for (let k = 0; k < cartes.length; k++) {
      const l = cartes[k];
      if (refus.some((r) => r.titre === l.titre)) continue;
      const c = { ...l, achats: lireAchats(l.achatsTxt) };
      const pourquoi = juger(c, j, ev);
      if (pourquoi.length) {
        refus.push({ pos: k + 1, titre: l.titre, par: plusOuvert && k >= stats.nCartes ? "voir-plus" : "ce-soir", pourquoi });
        // Dit, la main se recalcule : on la relit depuis le début.
        if (c.vides && corrige(j, "manque", l.titre) && (await direLesManques(j, c))) { cartes = await lireCartesDuSoir(); k = -1; }
        continue;
      }
      const url = page.url();
      await tap(page.locator(".co-soir:not(.pose):not(.sans-recette)").nth(k).getByRole("button", { name: "Je lance ça" }));
      await page.waitForURL((u) => u.toString() !== url && /cuisiner/.test(u.toString()), { timeout: 10_000 }).catch(() => note(j, "lancer", "« Je lance ça » de « Ce soir » n'a pas ouvert la fiche"));
      return { ...c, pos: k + 1, par: k >= stats.nCartes ? "voir-plus" : "ce-soir", refus };
    }
    const plus = page.getByRole("button", { name: "Voir plus" });
    if (plusOuvert || !(await plus.count())) break;
    await tap(plus); plusOuvert = true; await page.waitForTimeout(300);
    cartes = await lireCartesDuSoir();
    stats.voirPlus = cartes.length - stats.nCartes;
  }
  stats.refus = refus;
  return null;
}

// ───────────────────────────────────────────────────────────── une journée, comme chez moi

// ───────────────────────────────────────────────────────────── les cinq repas du jour
// TOUS LES MOMENTS OÙ L'ON MANGE, pour les quatre (deux adultes, le grand, le
// petit). Le monde réel mange ; l'app, elle, compte ses routines (T142) — on
// regarde si les deux tiennent ensemble. Ce que le foyer mange ici ne passe par
// l'app que quand elle offre un geste (une fournée, un midi à cuisiner).
const platParId = new Map(cat.plats.map((p) => [p.id, p]));
const ROUT = cat.creneaux?.routines ?? {};
const PDJ = platParId.get(ROUT["petit-dejeuner"]?.recette), GOUT = platParId.get(ROUT.gouter?.recette);
const TYPES_PAIN = new Set(ROUT["petit-dejeuner"]?.du_depot?.types ?? []);
const TYPES_GOUTER = new Set(ROUT.gouter?.du_depot?.types ?? []);
const BAND = (b) => +(/^(\d+)/.exec(b ?? "")?.[1] ?? 1);
const MIDI_PARTS = (cat.foyer?.mangeurs ?? []).reduce((n, m) => (m.parts > 0 ? n + Math.max(m.parts, 0.5) : n), 0) || 3;
const APERO = (cat.gardeManger?.denrees ?? []).filter((d) => d.usage === "apero").map((d) => cat.rayons.aliases?.[d.ingredient] ?? d.ingredient);
const manqueDuJour = (stats, repas, id) => { stats.manquesRepas = [...(stats.manquesRepas ?? []), `${repas}:${id}`]; etat.compte.manquesRepas = (etat.compte.manquesRepas ?? 0) + 1; };
/** Prend q d'un id dans la cuisine réelle ; faux si elle n'en a pas assez. */
function prendre(id, q) {
  const r = etat.reel[id];
  if (!r || r.q + 1e-9 < q) { if (r) r.q = Math.max(0, r.q - q); return false; }
  r.q -= q; return true;
}
/** Mange une recette dans le réel (remplaçants compris) ; rend les ids qui ont manqué. */
function mangerRecette(plat, f = 1) {
  const manque = [];
  for (const i of plat?.ingredients ?? []) {
    if (i.base || i.assaisonnement || toujours.has(i.id) || !(i.qty > 0)) continue;
    const alts = [i.id, ...(i.remplacants ?? []).map((r) => r.id)];
    const ok = alts.find((id) => (etat.reel[id]?.q ?? 0) >= versBase(id, i.qty * f, i.unit));
    if (ok) { prendre(ok, versBase(ok, i.qty * f, i.unit)); continue; }
    if (!i.facultatif) manque.push(i.id);
  }
  return manque;
}
/** Une ration d'un lot réel de ces types (le plus ancien d'abord). */
function ration(types, n = 1) {
  const l = etat.restes.filter((r) => !r.jete && r.portions > 0 && r.types.some((t) => types.has(t))).sort((a, b) => a.le.localeCompare(b.le))[0];
  if (!l) return null;
  l.portions -= n; if (l.portions <= 0) l.mangeLe = jourCourant;
  return l.plat;
}
function petitDejeuner(j, stats) {
  const m = mangerRecette(PDJ, 1);
  for (const id of m) manqueDuJour(stats, "pdj", id);
  const pain = ration(TYPES_PAIN);
  // Sans pain maison, les adultes prennent un porridge : 80 g de flocons.
  if (!pain && !prendre("flocons-avoine", 80)) manqueDuJour(stats, "pdj", "flocons-avoine (adultes)");
  stats.repas = { ...stats.repas, pdj: m.length ? `manque ${m.join(",")}` : pain ? "complet" : "sans pain maison" };
}
function gouter(j, stats) {
  const m = mangerRecette(GOUT, 1);
  for (const id of m) manqueDuJour(stats, "gouter", id);
  const f = ration(TYPES_GOUTER);
  stats.repas = { ...stats.repas, gouter: m.length ? `manque ${m.join(",")}` : f ? `fournée (${f})` : "yaourt et fruit seuls" };
}
function dessert(j, stats) {
  if (hasard() > Math.min(0.95, 0.6 * ALEA)) { stats.repas = { ...stats.repas, dessert: "pas de dessert" }; return; }
  // Trois desserts (les adultes et le grand) : un yaourt, ou un fruit.
  // T231 — un fruit, le plus fragile d'abord, compté en portions de 150 g.
  const portions = (x) => versBase(x, x === "banane" ? 3 : 450, x === "banane" ? "pièce" : "g");
  const choix = hasard() < 0.5 ? ["yaourt-nature"] : ["fraises", "abricots", "peches", "melon", "pommes", "poires", "banane"];
  const id = choix.find((x) => (etat.reel[x]?.q ?? 0) >= (x === "yaourt-nature" ? 3 : portions(x)));
  if (id) { prendre(id, id === "yaourt-nature" ? 3 : portions(id)); stats.repas = { ...stats.repas, dessert: id }; }
  else { const m = choix.length > 1 ? "fruit" : choix[0]; manqueDuJour(stats, "dessert", m); stats.repas = { ...stats.repas, dessert: `manque ${m}` }; }
}
// L'APÉRO DES LIVRES : pizza « 8 parts en apéro », houmous, rillettes, crackers,
// madeleines salées, cakes, terrines… Cuisiné par « Recettes » et le guide, comme
// le foyer le ferait ; sinon un bocal, sinon rien.
const APERO_RE = /houmous|tartinade|tapenade|rillette|cracker|gressin|pizza|focaccia|fougasse|madeleines? (à l'huile|sal)|barbajuan|calzone|chips|falafel|accras|blinis|dip |terrine|pâté épatant|cake salé|mug-cake salé/i;
const PLATS_APERO = cat.plats.filter((p) => APERO_RE.test(p.titre) && !/céleri/i.test(JSON.stringify(p.ingredients)) && p.ingredients.length > 0);
function faisable(p) {
  // Une base exigée (pois chiches cuits, pâte) doit être au vrai frigo.
  const bases = (p.accepts ?? []).filter((a) => a.requis && a.type).every((a) => etat.restes.some((r) => !r.jete && r.portions > 0 && r.types.includes(a.type)));
  return bases && p.ingredients.every((i) => i.base || i.assaisonnement || i.facultatif || toujours.has(i.id) || !(i.qty > 0)
    || [i.id, ...(i.remplacants ?? []).map((r) => r.id)].some((id) => (etat.reel[id]?.q ?? 0) >= versBase(id, i.qty, i.unit)));
}
async function apero(j, ev, stats) {
  const invites = ev.some((e) => e.type === "invites");
  const dow = new Date(j).getDay();
  if (!(invites || (dow === 5 && hasard() < 0.35 * ALEA) || (dow === 6 && hasard() < 0.25 * ALEA))) return;
  etat.compte.aperos = (etat.compte.aperos ?? 0) + 1;
  // Un reste d'apéro au frigo d'abord (la moitié de la pizza de samedi).
  const reste = etat.restes.find((r) => !r.jete && r.portions > 0 && r.ou === "Frigo" && r.apero);
  if (reste) { reste.portions = 0; reste.mangeLe = j; stats.repas = { ...stats.repas, apero: `reste : ${reste.plat}` }; return; }
  const candidats = PLATS_APERO.filter(faisable);
  if (candidats.length && (invites || hasard() < 0.7)) {
    const p = candidats[Math.floor(hasard() * candidats.length)];
    await page.clock.setFixedTime(new Date(`${j}T17:30:00`));
    await aller("cuisine/repertoire"); await page.waitForTimeout(400);
    const champ = page.getByLabel("chercher un plat par son nom");
    if (await champ.count()) {
      await champ.fill(p.titre); await page.waitForTimeout(500);
      const lien = page.locator("a.co-rep").filter({ hasText: p.titre.slice(0, 30) }).first();
      if (await lien.count()) {
        const href = await lien.getAttribute("href");
        stats.aperoCreneau = href; // le créneau que « Recettes » vise : la cuisson s'y journalise
        if (href && !href.includes(`${j}/`)) note(j, "apero-creneau", `« ${p.titre} » cuisiné ce soir depuis Recettes, journalisé sur ${href.split("/").slice(-3, -1).join(" ")}`);
        await tap(lien);
        const fait = await cuisiner(j, ev, stats, { parts: p.portions, deja: p.titre }).catch((e) => { note(j, "apero", `cuisson échouée : ${String(e).slice(0, 120)}`); return null; });
        if (fait) {
          for (const r of etat.restes.filter((x) => x.plat === fait && x.le === j)) r.apero = true;
          // L'apéro mange la moitié de la fournée ; le reste attend au frigo.
          stats.repas = { ...stats.repas, apero: `cuisiné : ${fait}` }; etat.compte.aperosCuisines = (etat.compte.aperosCuisines ?? 0) + 1; return;
        }
      }
    }
  }
  const pris = [];
  for (const id of APERO) {
    const r = etat.reel[id]; if (!r || r.q <= 0) continue;
    r.q = Math.max(0, r.q - (invites ? r.achete || 1 : (r.achete || 1) / 3)); pris.push(id);
    if (r.q <= 0) { const t = await plusDe((x) => norm(x).includes(norm(nomDe(id)))); if (!t) note(j, "apero", `${id} fini au réel, pas de ligne « Fini » au stock`); }
  }
  if (!pris.length) manqueDuJour(stats, "apero", candidats.length ? "rien de prêt" : "rien de faisable");
  stats.repas = { ...stats.repas, apero: pris.length ? `bocal : ${pris.join(",")}` : "rien pour l'apéro" };
}
const nomDe = (id) => cat.rayons.noms?.[id] ?? id.replace(/-/g, " ");
/** Midi : un reste pour les quatre (3 parts), sinon une omelette-tartines hors app. */
async function dejeuner(j, ev, stats, weekend, sansApp = false) {
  // Le week-end, le cockpit peut proposer un midi à cuisiner avec le stock.
  // Le week-end on cuisine le midi ; en semaine aussi quand le frigo n'a pas de
  // reste (télétravail) — si le cockpit propose un midi « rien à acheter ».
  const resteAuFrigo = etat.restes.some((x) => !x.jete && x.portions > 0 && x.ou === "Frigo" && x.kind !== "base" && !x.types.some((t) => TYPES_PAIN.has(t) || TYPES_GOUTER.has(t)));
  if ((weekend || !resteAuFrigo) && !sansApp) {
    await page.clock.setFixedTime(new Date(`${j}T11:30:00`));
    await aller("cockpit"); await attendre(".co-barre", 20_000); await page.waitForTimeout(300);
    const lien = page.locator("a", { hasText: /^Midi : .* — rien à acheter/ }).first();
    if (await lien.count()) {
      const t = (await lien.innerText()).replace(/^Midi : /, "").replace(/ \(Chioca\)/, "").replace(/ — .*$/, "").trim();
      await tap(lien);
      const fait = await cuisiner(j, ev, stats, { parts: MIDI_PARTS, deja: t }).catch((e) => { note(j, "midi", `cuisson du midi échouée : ${String(e).slice(0, 120)}`); return null; });
      if (!fait) note(j, "midi", `à l'écran (${page.url().split("#")[1]}) : ${(await texte()).slice(0, 200).replace(/\n/g, " / ")}`);
      if (fait) { stats.repas = { ...stats.repas, midi: `cuisiné : ${fait}` }; etat.compte.midisCuisines = (etat.compte.midisCuisines ?? 0) + 1; return; }
    }
  }
  let reste = MIDI_PARTS; const pris = [];
  for (const r of etat.restes.filter((x) => !x.jete && x.portions > 0 && x.ou === "Frigo" && x.kind !== "base" && !x.types.some((t) => TYPES_PAIN.has(t) || TYPES_GOUTER.has(t)))) {
    if (reste <= 0) break;
    const k = Math.min(r.portions, reste); r.portions -= k; reste -= k; pris.push(r.plat);
    if (r.portions <= 0) { r.mangeLe = j; etat.compte.restesManges++; }
  }
  if (reste <= 0.01) { stats.repas = { ...stats.repas, midi: `reste : ${pris.join(" + ")}` }; stats.midi = stats.repas.midi; return; }
  // Le complément : une omelette et des tartines, hors app (T116).
  const oeufs = prendre("oeufs", 4);
  if (!oeufs) manqueDuJour(stats, "midi", "oeufs");
  const pain = ration(TYPES_PAIN);
  stats.repas = { ...stats.repas, midi: `${pris.length ? `reste (${pris.join(" + ")}) + ` : ""}${oeufs ? "omelette" : "rien de chaud"}${pain ? ", pain maison" : ""}` };
  stats.midi = stats.repas.midi;
  if (!pris.length) etat.compte.midisHorsApp = (etat.compte.midisHorsApp ?? 0) + 1;
}
/** 21 h : le geste du cockpit, « Sortir … du congélo » — le foyer le fait, et
 *  le monde réel passe le bloc au frigo pour demain. */
async function sortirDuCongelo(j, stats) {
  await page.clock.setFixedTime(new Date(`${j}T21:00:00`));
  await aller("cockpit"); await attendre(".co-barre", 20_000).catch(() => {}); await page.waitForTimeout(400);
  const t = page.locator(".co-tache", { hasText: /Sortir .* du congélo/ }).first();
  if (!(await t.count())) return;
  const fait = t.getByRole("button", { name: "Fait" });
  if (!(await fait.count())) return;
  await tap(fait); await page.waitForTimeout(300);
  const cles = await page.evaluate((jour) => new Promise((ok) => { const r = indexedDB.open("intendance"); r.onsuccess = () => { const q = r.result.transaction("reglages").objectStore("reglages").getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.filter((k) => String(k).startsWith(`geste|${jour}|`))); }; q.onerror = () => ok([]); }; r.onerror = () => ok([]); }), j).catch(() => []);
  for (const k of cles) {
    const type = String(k).split("|")[2];
    const l = etat.restes.filter((r) => !r.jete && r.portions > 0 && r.ou === "Congélo" && r.types.includes(type)).sort((a, b) => a.le.localeCompare(b.le))[0];
    if (l) { l.ou = "Frigo"; l.sortiLe = j; l.garde = Math.round((new Date(j) - new Date(l.le)) / 864e5) + 2; etat.compte.sortis = (etat.compte.sortis ?? 0) + 1; stats.sorti = type; }
  }
}

/** 14 h 30 : la fournée que « Ce soir » propose — le mercredi, le week-end, ou quand le pain manque. */
async function fournee(j, stats) {
  await page.clock.setFixedTime(new Date(`${j}T14:30:00`));
  await aller("cuisine/ce-soir"); await page.waitForTimeout(700);
  const lien = page.locator("p.co-action a", { hasText: /^Fournée/ }).first();
  if (!(await lien.count())) return;
  const txt = (await lien.innerText()).trim();
  const dow = new Date(j).getDay();
  if (!([0, 3, 6].includes(dow) || /pain/i.test(txt))) { stats.fourneeVue = txt; return; }
  const titre = txt.replace(/^Fournée\s*:\s*/, "").replace(/\s+—.*$/, "").trim();
  await tap(lien);
  const fait = await cuisiner(j, [], stats, { parts: platParTitre.get(titre)?.portions ?? 4, deja: titre }).catch((e) => { note(j, "fournee", `fournée échouée : ${String(e).slice(0, 120)}`); return null; });
  if (fait) {
    etat.compte.fournees = (etat.compte.fournees ?? 0) + 1; stats.fournee = fait;
    // T198 — la sortie a déjà dit où et combien (`cuisiner` : une part par goûter) ;
    // le harnais ne réécrit plus chaque sachet à la bande entière de la recette.
  } else note(j, "fournee", `« ${txt} » n'a pas abouti`);
}

/** CHAOS — un dîner de mémoire (un trou, l'autre adulte) : un plat connu que
 *  la cuisine réelle permet, sinon un reste ou les pâtes. Rend le titre. */
function dinerDeMemoire(j, stats, qui, genereux = 1) {
  // L'autre adulte ne cuisine pas toujours une recette : une fois sur deux, il
  // improvise avec ce qui tombe sous la main (avis de Codex : sinon le chaos ne
  // cuisine que des plats que le catalogue sait déjà faire).
  if (qui === "conjointe" && tirage(j, "improvise") < 0.5) return improviser(j, stats, qui);
  const p = platDeMemoire(j, `memoire-${qui}`);
  if (!p) { resteOuPates(j, stats, qui); return null; }
  cuisinerHorsApp(j, p, { qui, genereux });
  stats.diner = `${qui} : ${p.titre} (hors app)`;
  return p.titre;
}
/** CHAOS — un plat improvisé, hors catalogue : des pâtes (ou du riz) et ce qui
 *  traîne — œufs, fromage, sauce tomate, un sachet surgelé, du jambon. Pas de
 *  recette, des quantités au jugé, rarement un reste. */
const AU_JUGE = [["oeufs", 4, "pièce"], ["fromage-rape", 80, "g"], ["sauce-tomate", 1, "pièce"], ["petits-pois-surgeles", 300, "g"], ["epinards-surgeles", 300, "g"], ["legumes-surgeles", 400, "g"], ["jambon-cru", 4, "pièce"], ["thon-boite", 1, "pièce"], ["parmesan", 40, "g"], ["creme", 1, "pièce"], ["tomates-pelees", 1, "pièce"], ["courgettes-surgelees", 400, "g"]];
function improviser(j, stats, qui) {
  const base = ["pates", "riz", "semoule"].find((id) => (etat.reel[id]?.q ?? 0) >= versBase(id, 300, "g"));
  if (!base) { resteOuPates(j, stats, qui); return null; }
  prendre(base, versBase(base, 300 + Math.floor(tirage(j, "improvise-q") * 200), "g"));
  const pris = [base];
  for (let k = 0; k < 1 + Math.floor(tirage(j, "improvise-n") * 3); k++) {
    const [id, q, u] = AU_JUGE[Math.floor(tirage(j, "improvise", k) * AU_JUGE.length)];
    if ((etat.reel[id]?.q ?? 0) <= 0 || pris.includes(id)) continue;
    prendre(id, versBase(id, q * bruit(0.4, j, "improvise-dose", id), u));
    pris.push(id);
  }
  etat.compte.horsApp = (etat.compte.horsApp ?? 0) + 1;
  stats.diner = `${qui} : improvisé (${pris.join(", ")}, hors app)`;
  return `improvisé (${pris.join(", ")})`;
}
/** CHAOS — les courses d'un jour de trou, sans la liste : trois fois sur dix
 *  pas de courses du tout ; sinon on rachète ce qui manque à l'œil (sept fois
 *  sur dix), au minimum du fond. L'app n'en sait rien. */
function coursesDeMemoire(j, stats) {
  if (tirage(j, "courses-sautees") < 0.3) { stats.coursesDeMemoire = []; chaos(j, "courses-sautees", "jour de courses pendant un trou : pas de courses"); return; }
  const pris = [];
  for (const d of cat.fond?.denrees ?? []) {
    const id = cat.rayons.aliases?.[d.ingredient] ?? d.ingredient;
    const u = unDuFond(id);
    if ((etat.reel[id]?.q ?? 0) >= u * Math.max(1, d.minimum) * 0.5) continue;
    if (tirage(j, "memoire-courses", id) > 0.7) continue;
    const q = Math.max(1, d.minimum) * u;
    const r = etat.reel[id] ?? { q: 0, achete: 0 };
    if (r.frais) lotsDuFrais(r); r.q += q; r.achete = q; r.le = j; r.frais = estFrais(id); if (r.frais) lotsDuFrais(r); etat.reel[id] = r; payer(id, q);
    pris.push(id);
  }
  stats.coursesDeMemoire = pris;
  chaos(j, "courses-de-memoire", `courses sans l'app : ${pris.length} denrées rachetées de mémoire`, { ids: pris });
}
/** CHAOS — un en-cas hors repas, pris dans la cuisine réelle. */
const GRIGNOTE = ["yaourt-nature", "pommes", "banane", "poires", "fromage-rape", "oeufs", "compote"];
function grignoter(j) {
  const ids = GRIGNOTE.filter((id) => (etat.reel[id]?.q ?? 0) > 0);
  if (!ids.length) return;
  const id = ids[Math.floor(tirage(j, "grignote-quoi") * ids.length)];
  const q = id === "fromage-rape" ? versBase(id, 40, "g") : versBase(id, 1 + Math.floor(tirage(j, "grignote-n") * 2), "pièce");
  prendre(id, q);
  chaos(j, "grignotage", `en-cas : ${id}`, { id });
}

/**
 * Le journal de l'app et la cuisine réelle, côte à côte (rejoués ensuite par
 * `sim/croyance.ts`). Chaque dimanche dans `journal/` ; au retour d'un trou et
 * une semaine après dans `journal-retour/` (le chaos : l'app se remet-elle ?).
 * Lire la base n'est pas un geste : ce n'est pas « ouvrir l'app ».
 */
async function exporterJournal(j, dossier = "journal") {
  try {
    const evts = await page.evaluate(() => new Promise((ok, ko) => { const r = indexedDB.open("intendance"); r.onsuccess = () => { const q = r.result.transaction("evenements").objectStore("evenements").getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; q.onerror = () => ko(q.error); }; r.onerror = () => ko(r.error); }));
    const lots = await stockApp();
    mkdirSync(`${OUT}/${dossier}`, { recursive: true });
    writeFileSync(`${OUT}/${dossier}/${j}.json`, JSON.stringify({
      jour: j, evts,
      reel: Object.fromEntries(Object.entries(etat.reel).map(([id, r]) => [id, Math.round(r.q * 10) / 10])),
      reelFond: Object.fromEntries([...UNITE_ACHAT.keys()].map((id) => [id, Math.round(((etat.reel[id]?.q ?? 0) / unDuFond(id)) * 100) / 100])),
      // Les restes : les lots de l'app, et ceux de la cuisine réelle (vivants).
      lotsApp: Object.values(lots).filter((l) => l.kind === "reste-plat" || l.kind === "base"),
      restesReels: etat.restes.filter((r) => !r.jete && r.portions > 0).map((r) => ({ types: r.types, ou: r.ou, portions: r.portions, le: r.le, horsApp: r.horsApp ?? null })),
    }));
  } catch (e) { note(j, "journal", `export impossible : ${String(e).slice(0, 120)}`); }
}

async function journee2(idx) {
  const d = new Date(DEBUT); d.setDate(d.getDate() + idx);
  const j = iso(d);
  jourCourant = j;
  const dow = d.getDay();
  const ev = evenements(j);
  const stats = { j, dow, ev: ev.map((e) => e.quoi), persona: "moi" };
  statsDuJour = stats;
  taps = 0; erreurs.length = 0;
  const t0 = Date.now();
  const absent = ev.some((e) => e.type === "absent");
  // CHAOS — un trou : l'app n'est pas ouverte de la journée (fatigue, semaine
  // chargée). La cuisine vit quand même ; l'app se rouvre au bout, telle quelle.
  const trou = !!CX && idx > 0 && !absent && dansEpisode("trou", idx);
  const retour = !!CX && !absent && !trou && finDEpisode("trou", idx);
  if (trou) {
    stats.trou = true;
    if (!dansEpisode("trou", idx - 1)) chaos(j, "trou", `l'app n'est plus ouverte (trou de ${EPISODES.trou.find((e) => idx >= e.debut && idx <= e.fin).fin - idx + 1} jours)`);
  }
  if (!trou) await ouvrirJour(j);
  const cockpit = trou ? "" : await texte();
  stats.cockpit = (/aujourd'hui\.\n\n([\s\S]*?)\nVOS RUBRIQUES/.exec(cockpit)?.[1] ?? "").replace(/\n/g, " / ").slice(0, 250);

  pourrirLeFrais(j);
  for (const r of etat.restes) {
    const age = (d - new Date(r.le)) / 864e5;
    if (!r.jete && r.portions > 0 && age > r.garde) { r.jete = j; etat.compte.jetes++; stats.restesPerimes = (stats.restesPerimes ?? 0) + 1; }
  }
  // CHAOS — un reste tourne avant sa date (boîte mal fermée, frigo trop plein).
  // On le voit en ouvrant la boîte ; le dire à l'app, c'est une autre affaire.
  if (CX && !absent) for (const r of etat.restes.filter((x) => !x.jete && x.portions > 0 && x.ou === "Frigo" && x.kind !== "base")) {
    if (!arrive(CX.resteTourne, j, "tourne", r.plat, r.le)) continue;
    r.jete = j; r.tourne = true; etat.compte.jetes++;
    const dit = !trou && arrive(CX.voitTourne, j, "voit-tourne", r.plat, r.le);
    const t = dit ? await plusDe((x) => estDu(r)(x) && x.includes("Frigo")) : null;
    chaos(j, "reste-tourne", `reste de « ${r.plat} » tourné avant sa date — ${dit ? (t ? "« Fini » dit à l'app" : "« Fini » cherché, lot introuvable") : "l'app n'en sait rien"}`);
  }
  // T103 : ce qui a passé sa date se jette depuis le cockpit, d'un seul geste.
  const jete = page.getByRole("button", { name: /C.est jeté/ });
  if (!absent && !trou && (await jete.count())) { stats.cestJete = (/(\d+|Un) restes? ont? passé/.exec(cockpit)?.[1] ?? "?"); await tap(jete); await page.waitForTimeout(500); }

  for (const e of ev.filter((e) => e.type === "panne-congelo" || e.type === "panne-frigo")) {
    const lieu = e.type === "panne-congelo" ? "congélo" : "frigo";
    if (trou) {
      for (const r of perdusDansLaPanne(d, j, lieu)) { r.jete = j; r.panne = true; etat.compte.perdusPanne = (etat.compte.perdusPanne ?? 0) + 1; }
      chaos(j, "panne-sans-app", `${e.quoi} pendant un trou : rien n'est dit à l'app`);
      continue;
    }
    await aller("cuisine/stock"); await attendre(".co-barre");
    await page.waitForTimeout(500);
    const filtre = page.locator("button", { hasText: lieu === "frigo" ? /^Frigo/ : /^Congélo/ }).first();
    await tap(filtre); await page.waitForTimeout(400);
    const perdu = page.getByRole("button", { name: new RegExp(`Tout jeter au ${lieu}|Tout ce qui était au ${lieu} est perdu`) });
    if (await perdu.count()) {
      await tap(perdu); await page.waitForTimeout(300);
      const oui = page.getByRole("button", { name: /^Oui, retirer|Oui|Confirmer|perdu/ }).last();
      await tap(oui); await page.waitForTimeout(600);
      note(j, "panne", `${e.quoi} : « Tout ce qui était au ${lieu} est perdu » (T105), un geste et une confirmation`);
    } else note(j, "panne", `${e.quoi} : le geste T105 est introuvable`);
    const perdus = perdusDansLaPanne(d, j, lieu);
    for (const r of perdus) { r.jete = j; r.panne = true; etat.compte.perdusPanne = (etat.compte.perdusPanne ?? 0) + 1; }
    stats.pertesPanne = perdus.map((r) => `${r.plat} | ${r.ou} | ${r.portions} parts | depuis ${r.le}`);
  }
  if (ev.some((e) => e.type === "don")) {
    note(j, "don", "courgettes et tomates offertes : toujours aucune porte d'entrée hors liste (T114)");
    // 1,5 kg de chaque, dans l'unité du placard réel (des pièces, pas 1500 courgettes).
    for (const id of ["courgettes", "tomates"]) { const q = versBase(id, 1500, "g"); if (etat.reel[id]?.frais) lotsDuFrais(etat.reel[id]); etat.reel[id] = { ...etat.reel[id], q: (etat.reel[id]?.q ?? 0) + q, achete: q, le: j, frais: true }; if (etat.reel[id].frais) lotsDuFrais(etat.reel[id]); }
  }

  if (idx === 0) await poserFond(j);
  // Les jours de courses, les courses du matin, avant toute décision. LE FOND NE SE
  // RECHARGE QUE PAR LA LISTE DE L'APP (T134) : aucun réassort côté harnais.
  // CHAOS — « Ranger au stock » oublié hier : touché ce matin (sept fois sur
  // dix), sinon aux courses suivantes.
  if (CX && !absent && !trou && etat.rangerEnAttente && etat.rangerEnAttente < j && !JOURS_COURSES.includes(dow) && tirage(j, "range-lendemain") < 0.7) {
    await aller("cuisine/courses"); await attendre("h1", 20_000).catch(() => {}); await page.waitForTimeout(400);
    const b = page.getByRole("button", { name: /Ranger au stock/ });
    if (await b.count()) { await tap(b); await page.waitForTimeout(800); }
    chaos(j, "range-rattrape", `« Ranger au stock » touché, courses du ${etat.rangerEnAttente}`);
    etat.rangerEnAttente = null;
  }
  if (!absent && !trou && PLAN && JOURS_COURSES.includes(dow)) {
    await page.clock.setFixedTime(new Date(`${j}T09:30:00`));
    await passe(j, "courses", ev, stats).catch((e) => note(j, "plan", `passe impossible : ${String(e).slice(0, 120)}`));
  }
  if (!absent && trou && JOURS_COURSES.includes(dow)) coursesDeMemoire(j, stats);
  else if (!absent && JOURS_COURSES.includes(dow)) { await page.clock.setFixedTime(new Date(`${j}T10:00:00`)); await courses(j, ev, stats); stats.coursesDuMatin = stats.articles; stats.listeMatin = stats.liste; }

  if (absent) { stats.absent = true; }
  else {
    // Les repas du jour, pour les quatre — dans le monde réel.
    stats.repas = {};
    petitDejeuner(j, stats);
    // CHAOS — le midi ailleurs (les adultes dehors, les enfants chez les
    // grands-parents) : les restes du frigo restent. L'app, elle, les compte
    // mangés au midi (`midisDuFrigo`).
    if (![0, 6].includes(dow) && arrive(CX?.midiDehors ?? 0, j, "midi-dehors")) {
      stats.repas.midi = "ailleurs";
      // GESTES — on le dit avant de partir (T206) : la ligne « Midi » du
      // cockpit porte « pas ce midi », sur le reste comme sur l'omelette.
      let dit = "l'app n'en sait rien";
      if (!trou && corrige(j, "midi-dehors")) {
        await page.clock.setFixedTime(new Date(`${j}T11:00:00`));
        await aller("cockpit"); await attendre(".co-barre", 20_000).catch(() => {}); await page.waitForTimeout(300);
        const b = page.locator('.co-note[data-repas="dejeuner"]').getByRole("button", { name: "pas ce midi" });
        if (await b.count()) { await tap(b); await page.waitForTimeout(300); dit = "« pas ce midi » touché"; }
        else dit = "« pas ce midi » cherché, la ligne ne le porte pas";
        etat.compte.gestes = { ...(etat.compte.gestes ?? {}), pasCeMidi: (etat.compte.gestes?.pasCeMidi ?? 0) + (/touché/.test(dit) ? 1 : 0), pasCeMidiAbsent: (etat.compte.gestes?.pasCeMidiAbsent ?? 0) + (/touché/.test(dit) ? 0 : 1) };
      }
      chaos(j, "midi-dehors", `midi pris ailleurs : les restes du frigo n'ont pas été mangés — ${dit}`);
    } else await dejeuner(j, ev, stats, [0, 6].includes(dow), trou);
    if (!trou) await fournee(j, stats);
    gouter(j, stats);
    // CHAOS — on grignote : un yaourt, une pomme, du fromage, hors de tout repas.
    if (arrive(CX?.grignotage ?? 0, j, "grignotage")) grignoter(j);

    // 15 h : la pause. Décider, et lancer.
    if (!trou) await page.clock.setFixedTime(new Date(`${j}T15:00:00`));
    const dehors = ev.some((e) => e.type === "dehors"), malade = ev.some((e) => e.type === "malade");
    // CHAOS — un enfant malade (épisodes tirés, en plus du calendrier) : on
    // ouvre l'app une fois sur deux à peine, on mange ce qui est là.
    const maladeC = !!CX && dansEpisode("malade", idx);
    if (maladeC && !dansEpisode("malade", idx - 1)) chaos(j, "malade", "un enfant malade : début d'un épisode");
    // CHAOS — l'autre adulte cuisine ce soir, de mémoire, sans l'app.
    const conjointe = !trou && !dehors && !malade && arrive(CX?.conjointe ?? 0, j, "conjointe");
    if (dehors) stats.diner = "dehors";
    else if (malade) repliMange(j, stats, "malade");
    else if (trou) dinerDeMemoire(j, stats, "trou");
    else if (maladeC && !arrive(CX.maladeApp, j, "malade-app")) resteOuPates(j, stats, "enfant malade, sans l'app");
    else if (conjointe) {
      const t = dinerDeMemoire(j, stats, "conjointe", 1.2);
      chaos(j, "conjointe", `l'autre adulte cuisine ${t ? `« ${t} »` : "un reste ou des pâtes"} — rien dans l'app`);
    }
    else if (!PASSE) {
      // T127–T129 : la pause de 15 h passe par le cockpit et « Ce soir ».
      const pris = await pauseDe15h(j, ev, stats);
      if (stats.refus === undefined && pris) stats.refus = pris.refus;
      if (!pris) {
        repliMange(j, stats);
      } else {
        const p = platParTitre.get(pris.titre);
        const courseDay = JOURS_COURSES.includes(dow);
        Object.assign(stats, { carte: { pos: pris.pos, par: pris.par, achats: pris.achats.n, manque: pris.achats.noms, raison: pris.raison.slice(0, 160), heure: pris.heure.slice(0, 120) } });
        stats.legume = legumineux(p);
        stats.format = p?.format ?? null;
        stats.saison = saisonDe(p, d.getMonth() + 1);
        stats.lotAttendu = /finit|mange/.test(pris.raison) ? (/congélo/.test(pris.raison) ? "congélo" : /frigo|reste/.test(pris.raison) ? "frigo" : /placard|se perd/.test(pris.raison) ? "placard" : "autre") : null;
        const invites = ev.filter((e) => (e.type === "invites" && e.repas === "diner") || e.type === "deux");
        let detour = false;
        if (pris.achats.n > 0 && courseDay) {
          // Jour de courses : ce que le plat demande passe par la liste, comme avant.
          await courses(j, ev, stats); stats.courses15h = stats.articles; detour = true;
        } else if (pris.achats.n > 0) {
          // Un jour sans courses : l'article manquant s'achète au coin de la rue,
          // HORS de l'app — elle ne le saura pas.
          for (const nom of pris.achats.noms) {
            const i = (p?.ingredients ?? []).find((x) => norm(x.nom) === norm(nom) || norm(x.id) === norm(nom)) ;
            const id = i?.id ?? idParNom.get(norm(nom)) ?? norm(nom);
            const r = etat.reel[id] ?? { q: 0, achete: 0 };
            const q = Math.max(1, (i?.qty ?? 1) * 1.5);
            if (r.frais) lotsDuFrais(r); r.q += q; r.achete = q; r.le = j; r.frais = estFrais(id); if (r.frais) lotsDuFrais(r); etat.reel[id] = r; payer(id, q);
          }
          stats.achatsHorsApp = pris.achats.noms;
        }
        for (const e of invites) { await reglerParts(j, e.parts, stats); detour = true; }
        const invite = ev.find((e) => (e.type === "invites") || e.type === "deux");
        // CHAOS — lancé à 15 h, et puis : les enfants épuisés, une soirée qui
        // déraille, l'autre adulte qui sort un reste — le plat reste posé.
        // Ou bien il est cuisiné, fiche lue, sans toucher le guide ni la sortie.
        const changeAvis = !invite && arrive(CX?.changeAvis ?? 0, j, "change-avis");
        const oubli = !invite && !changeAvis && !!p && arrive(CX?.oubliCuisson ?? 0, j, "oubli-cuisson");
        if (changeAvis) {
          await aller("cockpit");
          resteOuPates(j, stats, "changement d'avis");
          chaos(j, "change-avis", `« ${pris.titre} » lancé à 15 h, pas cuisiné — ${stats.diner}`);
        } else if (oubli) {
          await aller("cockpit");
          // Un reste réchauffé sans le dire : la boîte est mangée, rien n'est cuisiné.
          if (p.id === "reste-de-la-veille") resteOuPates(j, stats, "sans le guide");
          else { cuisinerHorsApp(j, p, { qui: "sans le guide" }); stats.diner = `sans le guide : ${p.titre}`; }
          chaos(j, "oubli-cuisson", `« ${p.titre} » cuisiné, rien dit à l'app (ni guide ni sortie)`);
        } else {
          const t = await cuisiner(j, ev, stats, { autrement: ev.some((e) => e.type === "rate") || hasard() < 0.05, parts: invite?.parts ?? 2.5, deja: detour || pris.par === "posé" ? null : pris.titre });
          stats.diner = t ?? "rien";
          if (t) { etat.recents = [...etat.recents.slice(-10), t]; etat.manges = [...(etat.manges ?? []).slice(-20), { t, j }]; }
        }
      }
    }
    else {
      let poses = await lirePoses();
      if (!poses.length) { await passe(j, 1, ev, stats); poses = await lirePoses(); }
      if (!poses.length) {
        repliMange(j, stats);
      } else {
        if ([3, 6].includes(dow) || true) await courses(j, ev, stats);
        for (const e of ev.filter((e) => (e.type === "invites" && e.repas === "diner") || e.type === "deux")) await reglerParts(j, e.parts, stats);
        const invite = ev.find((e) => (e.type === "invites") || e.type === "deux");
        const t = await cuisiner(j, ev, stats, { autrement: ev.some((e) => e.type === "rate") || hasard() < 0.05, parts: invite?.parts ?? 2.5 });
        stats.diner = t ?? "rien";
        const p = t && platParTitre.get(t);
        stats.legume = !!(p && (p.apports?.proteine === "legumineuse" || p.apports?.feculent === "legumineuse"));
        if (t) etat.recents = [...etat.recents.slice(-10), t];
      }
    }
  }

  if (!absent) {
    // Le soir, après le dîner : un dessert, parfois un apéro avant.
    await page.clock.setFixedTime(new Date(`${j}T20:15:00`));
    dessert(j, stats);
    if (!trou) {
      await apero(j, ev, stats);
      await sortirDuCongelo(j, stats).catch((e) => note(j, "sortir", String(e).slice(0, 120)));
    }
  }

  // T198 — le congélateur, chaque soir : combien de lots y vivent vraiment.
  stats.congelo = etat.restes.filter((r) => !r.jete && r.portions > 0 && r.ou === "Congélo").length;

  // Chaque dimanche : le journal de l'app (rejoué ensuite par sim/croyance.ts)
  // et la cuisine réelle, côte à côte.
  if (dow === 0 || idx === N - 1) await exporterJournal(j);
  // CHAOS — l'app se remet-elle d'un trou ? Le journal au soir du retour, et
  // une semaine plus tard.
  if (retour) { chaos(j, "retour", "l'app est rouverte après un trou"); etat.exportsRetour = [...(etat.exportsRetour ?? []), idx + 7]; await exporterJournal(j, "journal-retour"); }
  else if ((etat.exportsRetour ?? []).includes(idx)) await exporterJournal(j, "journal-retour");

  if (!trou && (dow === 0 || idx === N - 1)) {
    const lots = await lireStock();
    stats.inventaire = {
      app: lots.map((l) => `${l.nom} | ${l.ou} | ${l.q} | ${l.src}`),
      reel: etat.restes.filter((x) => !x.jete && x.portions > 0).map((r) => `${r.plat} | ${r.ou} | ${r.portions} parts | depuis ${r.le}`),
    };
    const st = await texte();
    stats.stockEcran = {
      planchers: (/Le stock d’urgence\n([^\n]*)\n([^\n]*)/.exec(st) ?? []).slice(1).join(" / "),
      plafonds: (/LA CUISINE EST UN LIEU FINI\n([\s\S]*?)Deux plafonds/.exec(st)?.[1] ?? "").replace(/\n/g, " "),
    };
  }
  if (!trou && (idx % 30 === 0 || ev.length)) { await aller("cuisine/stock"); await page.waitForTimeout(800); await capture(`${j}-stock`); await aller("cockpit"); await page.waitForTimeout(600); await capture(`${j}-cockpit`); }
  stats.taps = taps; stats.secondes = Math.round((Date.now() - t0) / 1000);
  if (erreurs.length) stats.erreurs = [...new Set(erreurs)].slice(0, 5);
  appendFileSync(JOURNAL, JSON.stringify(stats) + "\n");
  console.log(`${j} ${["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][dow]} taps=${taps} ${stats.secondes}s dîner=${stats.diner ?? "-"}${stats.carte ? ` [${stats.carte.par} #${stats.carte.pos}, ${stats.carte.achats} art.]` : ""}${stats.legume ? " (légumineuses)" : ""} q=${stats.questions ?? 0} art=${stats.articles ?? 0} refus=${(stats.refus ?? []).length} ${ev.map((e) => e.type).join(",")}${stats.repas ? `\n    ${Object.entries(stats.repas).map(([k, v]) => `${k}=${v}`).join(" · ")}` : ""}`);
}


try {
  for (; etat.jour < N; etat.jour++) {
    try { await (MOI ? journee2 : journee)(etat.jour); }
    catch (e) {
      note(jourCourant, "crash", String(e).slice(0, 400));
      if (/has been closed/.test(String(e))) break; // le navigateur est parti : inutile de brûler l'année
      await capture(`${jourCourant}-crash`);
    }
    sauver();
  }
} finally {
  sauver();
  await ctx.close();
}
