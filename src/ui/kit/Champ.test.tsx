import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Champ } from "./Champ";
import { Jauge } from "./Mesure";

const champ = (props: Partial<Parameters<typeof Champ>[0]> = {}) =>
  renderToStaticMarkup(createElement(Champ, { nom: "Pour", valeur: "", onChange: () => {}, ...props }));

test("un mois : le sélecteur de mois, avec son minimum", () => {
  const h = champ({ mois: true, min: "2027-01" });
  expect(h).toContain('type="month"');
  expect(h).toContain('min="2027-01"');
});

test("plusieurs lignes : une zone de texte du nombre de lignes demandé", () => {
  const h = champ({ lignes: 8, valeur: "a\nb" });
  expect(h).toContain("<textarea");
  expect(h).toContain('rows="8"');
  expect(h).toContain('aria-label="Pour"');
  expect(champ({ lignes: 8, invalide: true })).toContain('aria-invalid="true"');
});

test("des suggestions : une liste proposée au texte libre, sans l'y enfermer", () => {
  const h = champ({ suggestions: ["Travaux", "Équipement"] });
  expect(h).toMatch(/<input[^>]* list="([^"]+)"/);
  expect(h).toContain('<option value="Travaux"');
  expect(h).toContain('<option value="Équipement"');
  expect(champ({ suggestions: [] })).not.toContain("datalist");
});

test("la jauge prolonge le remplissage, plus pâle, sans dépasser", () => {
  const h = renderToStaticMarkup(createElement(Jauge, { pct: 30, puis: 20 }));
  expect(h).toContain("width:30%");
  expect(h).toContain('class="puis" style="width:20%"');
  expect(renderToStaticMarkup(createElement(Jauge, { pct: 30 }))).not.toContain("puis");
});

test("un repère pour les parcours de bout en bout", () => {
  expect(champ({ date: true, repere: "ticket-date" })).toContain('data-testid="ticket-date"');
  expect(champ()).not.toContain("data-testid");
});

test("court : un champ étroit pour quelques chiffres, sans style à lui", () => {
  const h = champ({ decimal: true, court: true });
  expect(h).toContain('class="k-champ k-champ-court"');
  expect(h).not.toContain("style=");
  expect(champ()).toContain('class="k-champ"');
});
