// La garde du catalogue : l'interface se compose avec `src/ui/kit`, et rien ne
// se redessine à côté.
//
// UN CLIQUET, PAS UN MUR. Les écrans d'avant le catalogue portent encore des
// boutons et des styles à la main ; `plafonds.json` dit combien, par fichier.
// Un compte qui monte échoue ; un compte qui baisse échoue aussi, jusqu'à ce
// que le plafond le suive (`npm run garde`) — sans quoi la place gagnée se
// reprendrait en silence. Un fichier neuf n'a pas de plafond : il part de zéro.
//
// ICI ET PAS DANS UN LINTER : `npm test` tourne déjà en CI, et le compte se lit
// sur l'arbre TypeScript, donc un exemple dans un commentaire n'en est pas un.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const KIT = "src/ui/kit/";
const PLAFONDS = `${KIT}plafonds.json`;

const REGLES = {
  brut: "un <button>, <input>, <select>, <textarea>, <dialog> ou <details> à la main : prends le composant du catalogue, ou ajoute-le au catalogue",
  style: "un `style=` : l'espace vient de `Pile` et `Rangee`, le reste d'une classe",
  btn: "une classe `btn` : c'est `Bouton` ou `LienBouton`",
  corps: "un `font-size` en dur dans une feuille de style",
} as const;
type Regle = keyof typeof REGLES;
type Comptes = Partial<Record<Regle, number>>;

const BRUTS = new Set(["button", "input", "select", "textarea", "dialog", "details"]);

function compterTsx(source: string): Comptes {
  const c = { brut: 0, style: 0, btn: 0 };
  const visiter = (n: ts.Node): void => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && BRUTS.has(n.tagName.getText())) c.brut++;
    if (ts.isJsxAttribute(n) && n.name.getText() === "style") c.style++;
    if ((ts.isStringLiteralLike(n) || ts.isTemplateHead(n)) && /(^|\s)btn(\s|-|$)/.test(n.text)) c.btn++;
    ts.forEachChild(n, visiter);
  };
  visiter(ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return c;
}

const compterCss = (source: string): Comptes => ({
  corps: (source.replace(/\/\*[\s\S]*?\*\//g, "").match(/font-size:\s*[\d.]/g) ?? []).length,
});

const fichiers = readdirSync("src", { recursive: true, encoding: "utf8" }).map((f) => join("src", f));

function releve(): Record<string, Comptes> {
  const r: Record<string, Comptes> = {};
  for (const f of fichiers.sort()) {
    const compte =
      f.endsWith(".tsx") && !f.startsWith(KIT) ? compterTsx : f.endsWith(".css") ? compterCss : null;
    if (!compte) continue;
    const c = Object.entries(compte(readFileSync(f, "utf8"))).filter(([, n]) => n > 0);
    if (c.length) r[f] = Object.fromEntries(c);
  }
  return r;
}

test("rien ne se dessine à côté du catalogue", () => {
  const vus = releve();
  if (process.env["RESSERRER"]) writeFileSync(PLAFONDS, `${JSON.stringify(vus, null, 2)}\n`);
  const plafonds = JSON.parse(readFileSync(PLAFONDS, "utf8")) as Record<string, Comptes>;

  const ecarts: string[] = [];
  for (const f of new Set([...Object.keys(vus), ...Object.keys(plafonds)]))
    for (const r of Object.keys(REGLES) as Regle[]) {
      const vu = vus[f]?.[r] ?? 0;
      const plafond = plafonds[f]?.[r] ?? 0;
      if (vu > plafond) ecarts.push(`${f} : ${vu} au lieu de ${plafond} — ${REGLES[r]} (voir ${KIT}README.md)`);
      if (vu < plafond) ecarts.push(`${f} : « ${r} » est descendu de ${plafond} à ${vu}, bravo — lance \`npm run garde\` et commite ${PLAFONDS}`);
    }
  expect(ecarts, ecarts.join("\n")).toEqual([]);
});

test("Base UI ne s'importe que dans le catalogue", () => {
  const dehors = fichiers.filter(
    (f) => /\.tsx?$/.test(f) && !f.startsWith(KIT) && /from\s+"@base-ui\//.test(readFileSync(f, "utf8")),
  );
  expect(dehors).toEqual([]);
});

test("le catalogue s'importe par sa porte, jamais par un de ses fichiers", () => {
  const dehors = fichiers.filter(
    (f) => /\.tsx?$/.test(f) && !f.startsWith(KIT) && /from\s+"[^"]*\/kit\/[^"]+"/.test(readFileSync(f, "utf8")),
  );
  expect(dehors).toEqual([]);
});

test("chaque composant du catalogue a sa ligne dans le mode d'emploi", () => {
  const porte = readFileSync(`${KIT}index.ts`, "utf8");
  const noms = [...porte.matchAll(/export \{([^}]+)\}/g)].flatMap((m) => m[1]!.split(",").map((n) => n.trim()));
  const mode = readFileSync(`${KIT}README.md`, "utf8");
  expect(noms.length).toBeGreaterThan(0);
  expect(noms.filter((n) => !mode.includes(`| \`${n}\` |`))).toEqual([]);
});

test("aucun composant n'accepte `className` ni `style` : le catalogue est fermé", () => {
  const ouverts = fichiers.filter(
    (f) => f.startsWith(KIT) && f.endsWith(".tsx") && /^\s*(className|style)\??:/m.test(readFileSync(f, "utf8")),
  );
  expect(ouverts).toEqual([]);
});
