// La porte de la base. Les écrans importent d'ici, jamais des fichiers
// individuels : le jour où une table se découpe en deux, c'est ce fichier qui
// absorbe le changement.
export { base, Base, VERSION, schemaDeclare, jourISO, cleCreneau, cleArticle } from "./schema";
export type { DecisionCreneau, EtatCourse, LotStock, Reglage } from "./schema";
export { cleDuCreneau, indexDuCreneau, lireSemaine, hydrater, poser, faireMaison, poserCeMidi, poserCeSoir, reglerParts, prevoirGamelle, oublier, toutOublier, decisionsAvant } from "./semaine";
export { ajouterAuStock, annulerAjout, annulerRangement, cleDeLArticle, lireCourses, cocher, remettreCourses, rentrer, rentrerLesCoches, viderCourses } from "./courses";
export { lireStock, amorcer, ajouterLot, corrigerLot, retirerLot, retirerLots, reamorcer, auModele, hydraterStock } from "./stock";
export { reporterLesPoses } from "./report";
export type { Report } from "./report";
export { accepterMoins, cleMoins, lireMoins, refuserMoins, clePlancher, clePlancherDenree, lireDecisions, lirePlanchersDenrees, poserPlancher, poserPlancherDenree, retirerPlancherDenree, validesParmi } from "./planchers";
