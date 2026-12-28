// Une seule unité par denrée là où l'on additionne — T145.
//
// L'ANNÉE SIMULÉE A COMPTÉ 497 KG DE POMMES DE TERRE. Onze recettes les
// comptent à la pièce, sept au gramme, deux au kilo : la liste additionnait
// par `id|unité` (trois lignes pour un seul sac) et le placard ne savait pas
// retirer « 3 pièces » d'un sac d'un kilo. Là où des quantités se somment
// (`calcul.auPanier`, `journal.demandes`), elles passent d'abord par ici. La
// fiche, elle, garde l'unité de la recette : « 4 pommes de terre » se lit.

/** Le poids d'une pièce, pour les denrées qui s'achètent au poids et que des
 *  recettes comptent à la pièce. */
export const POIDS_PIECE: Readonly<Record<string, number>> = {
  "pomme-de-terre": 150,
  "pommes-de-terre": 150,
  // T149 — LA POMME DU GOÛTER EST UNE PIÈCE, LE SACHET SE PÈSE. Retirée « à la
  // pièce » d'un sachet de 1,5 kg chiffré en grammes, la pomme passait par le
  // mode non chiffré : le sachet s'entamait au premier goûter et disparaissait
  // au second. L'app croyait la semaine finie le lundi soir. 150 g, la pomme
  // moyenne ; la poire, à l'avenant.
  pommes: 150,
  poires: 150,
  // T231 — les fruits d'été, achetés au poids et comptés à la pièce par les
  // desserts. Un melon fait à peu près un kilo.
  peches: 150,
  abricots: 50,
  melon: 1000,
  // T156 — LA CAROTTE ET L'OIGNON, MÊME PIÈGE. T154 a mis la carotte au
  // demi-kilo pesé ; les recettes la comptent à la pièce (« 3 carottes »),
  // donc `retirer` passait au mode non chiffré : un demi-kilo servait deux
  // plats quel que soit le nombre de carottes. L'app croyait des carottes au
  // bac quand la cuisine n'en avait plus — 60 dîners de l'année n° 11, surtout
  // les lentilles vertes (quatre carottes). L'oignon (filet de 1 kg, compté à
  // la pièce) dérivait de même, dans l'autre sens. 150 g, comme le harnais.
  carottes: 150,
  oignon: 150,
  // T198 — LES LÉGUMES QUI ONT UNE FORME SURGELÉE AU FOND. « 2 courgettes »
  // prises au sachet de 1 kg passaient au mode non chiffré : le sachet
  // s'entamait, sans un gramme, et l'app ne savait plus ce qu'il en restait.
  // Pesées ici, elles en retirent 400 g. Le frais acheté à la pièce se recompte
  // en pièces (`journal.contenuUnite`).
  courgettes: 200,
  poivron: 180,
  aubergine: 300,
  poireau: 150,
  "champignons-paris": 20,
  // T205 — LA COURGE, MÊME PIÈGE, ET UN CERCLE EN PLUS. Achetée à la pièce,
  // pesée par quinze recettes sur seize (« 1 kg », « 500 g ») : la première
  // l'entamait sans un gramme, l'app la croyait entière jusqu'au plat suivant
  // qui devait la finir. Or ce plat suivant ne se faisait pas, faute de courge :
  // « Ce soir » disait « rien à acheter » des semaines durant — le premier
  // manque réel de l'année simulée, monde parfait compris. Le potimarron, son
  // remplaçant dans les deux sens, se pèse de même. Les poids du harnais.
  courge: 1000,
  potimarron: 1200,
};

/** `qty unit` dans l'unité où l'on additionne : le kilo en grammes, le litre
 *  en millilitres, la pièce en grammes quand son poids est connu. */
export function enUniteDeCompte(id: string, qty: number, unit: string): { qty: number; unit: string } {
  if (unit === "kg") return { qty: qty * 1000, unit: "g" };
  if (unit === "l" || unit === "L") return { qty: qty * 1000, unit: "ml" };
  // T157 — le curry dit « 40 cl » de lait de coco, le dahl « 400 ml » : sans
  // conversion, le centilitre passait au mode non chiffré.
  if (unit === "cl") return { qty: qty * 10, unit: "ml" };
  const piece = POIDS_PIECE[id];
  if (piece != null && (unit === "pièce" || unit === "piece")) return { qty: qty * piece, unit: "g" };
  return { qty, unit };
}
