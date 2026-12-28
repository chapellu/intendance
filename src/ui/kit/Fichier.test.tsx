import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Fichier } from "./Fichier";

const rendu = (props: Partial<Parameters<typeof Fichier>[0]> = {}) =>
  renderToStaticMarkup(createElement(Fichier, { accepte: "application/pdf,.pdf", onChoisis: () => {}, children: "Importer", ...props }));

test("le champ porte les types acceptés, le choix multiple et le repère", () => {
  const h = rendu({ plusieurs: true, repere: "releve-pdf" });
  expect(h).toContain('type="file"');
  expect(h).toContain('accept="application/pdf,.pdf"');
  expect(h).toContain("multiple");
  expect(h).toContain('data-testid="releve-pdf"');
  expect(h).toContain("Importer");
  expect(h).not.toContain("disabled");
});

test("un seul fichier par défaut, et la caméra à la demande", () => {
  expect(rendu()).not.toContain("multiple");
  expect(rendu({ capture: "environment" })).toContain('capture="environment"');
});

test("occupé : le geste est désactivé et le libellé change", () => {
  const h = rendu({ occupe: true, libelleOccupe: "Lecture…" });
  expect(h).toContain("disabled");
  expect(h).toContain("Lecture…");
  expect(h).not.toContain("Importer");
});
