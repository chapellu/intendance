// « Il en reste » — le report d'un produit de la maison.
//
// UNE CLÉ PAR PRODUIT dans `reglages`, préfixe `report-maison|`, à côté de
// `achat-maison|` sans jamais y toucher : ni la liste ni les jours d'achat ne
// changent. Le report garde le dernier achat connu ; un achat plus récent le
// rend caduc (voir `proposees`).

import type { Report } from "../model/rythmeMaison";
import type { Base } from "./schema";

const PREFIXE = "report-maison|";

const estReport = (v: unknown): v is Report => {
  const r = v as Partial<Report> | null;
  return !!r && typeof r.ingredient === "string" && typeof r.jusquau === "string" && typeof r.dernier === "string";
};

export async function reporterMaison(base: Base, report: Report, maintenant = Date.now()): Promise<void> {
  await base.reglages.put({ cle: `${PREFIXE}${report.ingredient}`, valeur: report satisfies Report, maj: maintenant });
}

export async function annulerReport(base: Base, ingredient: string): Promise<void> {
  await base.reglages.delete(`${PREFIXE}${ingredient}`);
}

export async function lireReports(base: Base): Promise<Report[]> {
  const lignes = await base.reglages.where("cle").startsWith(PREFIXE).toArray();
  return lignes.map((r) => r.valeur).filter(estReport);
}
