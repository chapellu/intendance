// Le journal, côté base — T25, T26, T27, T32.
//
// TROIS EFFETS, UNE SEULE TRANSACTION. Un événement cuisiné écrit l'événement,
// retire du dépôt ce que le plat a pris, et y range ce qu'il a produit. Les
// trois ou rien : une cuisson dont l'événement passe mais dont les bocaux
// n'arrivent pas fabrique un journal qui ment, et c'est le genre de mensonge
// qu'on ne découvre qu'un mois plus tard, devant un congélateur qui ne
// ressemble pas à l'écran.

import { facteurRegle, type PrisesMaison } from "../model/calcul";
import { accepte, bandRepas, Depot } from "../model/depot";
import { contexte, rejouer, SACS, type Constat, type Evenement, type EvtCuisine, type EvtDevenir, type EvtPrecision, type EvtSansRecette, type LigneEntree, type LotEntame, type PriseSansRecette } from "../model/journal";
import { prisesDuRepas, type Depannage } from "../model/depannage";
import { mangeALaTable, restesApresTable } from "../model/restes";
import type { Catalogue, Foyer, Plat, RepasId } from "../model/types";
import { rendreLePainDeLaRation } from "./routines";
import { cleCreneau, jourISO, type Base, type LotStock } from "./schema";
import { auModele } from "./stock";

export const lireJournal = (base: Base): Promise<Evenement[]> =>
  base.evenements.orderBy("jour").toArray();

/** Les événements d'un jour — pour savoir si un créneau a DÉJÀ été cuisiné. */
export const journalDuJour = (base: Base, jour: string): Promise<Evenement[]> =>
  base.evenements.where("jour").equals(jour).toArray();

/* ══════════════════════════════════════════════════ l'événement cuisiné */

/**
 * Un lot que la SORTIE a décidé de ranger quelque part — T99.
 *
 * QUATRE CHAMPS, ET AUCUN QUI SE CALCULE. Le type, le `kind` et l'espace de
 * destination se relisent sur `plat.emits[emit]` ; les boîtes à laver, elles,
 * sont de l'affichage. Ce qui arrive ici est ce qu'un doigt a décidé : où c'est
 * parti, en combien de morceaux, et de quelle taille.
 */
export interface RangementLot {
  /** Le rang de l'emit dans `plat.emits`. */
  emit: number;
  /** Où le lot SE TROUVE ce soir — voir `LotStock.location`. */
  location: LotStock["location"];
  band: string;
  qty: number | null;
}

export interface Cuisson {
  jour: string;
  repas: RepasId;
  plat: Plat;
  /** Les parts au moment de cuisiner. Figées ici, jamais relues du foyer. */
  parts: number;
  /** T235 — les parts cuisinées, quand la fiche les a réglées. */
  cuisinees?: number | null;
  /**
   * T142 — les parts mises de côté pour le déjeuner de demain, COMPRISES dans
   * `parts` : la table en mange `parts − midi`. L'appelant passe le plat déjà
   * augmenté de son reste du midi (`repas.platDuSoir`).
   */
  midi?: number;
  /**
   * Ce que la sortie a rangé, quand quelqu'un l'a dit — T99.
   *
   * ABSENT = LE VIEUX DÉFAUT, et c'est ce qui rend ce paramètre sûr : un lot
   * par emit, au frigo, exactement comme avant. Les trois appels de test et le
   * chemin « j'ai fait autrement » passent tous par là.
   */
  rangement?: readonly RangementLot[] | null;
  /**
   * La réponse à la proposition de rangement.
   *
   * POSÉE SUR L'ÉVÉNEMENT PARCE QU'ELLE MESURE L'APP, PAS LE FOYER. C'est le
   * premier endroit où l'app apprend si son arithmétique est suivie ; sans ce
   * champ, « deux bocaux au congélateur » resterait une suggestion dont
   * personne ne saurait jamais si elle vaut quelque chose.
   */
  sortie?: EvtCuisine["sortie"];
  /**
   * « Rien gardé » — tout mangé, donné, jeté. DIT EXPRÈS, parce qu'un rangement
   * vide seul reste « personne n'a répondu » (voir le test du journal) : sans
   * ce drapeau, l'écran qui demande où le reste est parti ne pourrait pas
   * répondre « nulle part ».
   */
  rienGarde?: boolean;
  /** T167 — ce que la fiche a pris à la place, par `ref` de ligne. */
  remplacements?: Record<string, string>;
  /** Les lignes faites maison, et ce qu'elles prennent (`prisesMaison`). */
  maison?: PrisesMaison | null;
  /** Une cuisson qui n'occupe aucun créneau — voir `EvtCuisine.horsCreneau`. */
  horsCreneau?: boolean;
  /**
   * Le foyer contre lequel les `emits` ont été déclarés — T108.
   *
   * C'EST LUI QUI DIT COMBIEN LES INVITÉS ONT MANGÉ. Un emit est le reste du
   * foyer ; sans savoir qui est le foyer, on ne sait pas qui est de plus. Absent
   * (les tests du journal), LA TABLE EST PRISE POUR LE FOYER : personne n'est
   * de plus, et le reste suit le seul facteur du lot.
   */
  foyer?: Pick<Foyer, "parts" | "mangeurs"> & Partial<Pick<Foyer, "contenants">>;
}

/** La bande d'un lot entamé : il garde sa part de repas, et ses boîtes suivent
 *  (`contenantsLibres` relit la bande). */
const bandeEntamee = (l: Pick<LotStock, "band">, part: number): string =>
  `${Math.max(Math.round(bandRepas(l.band) * part * 100) / 100, 0.5)}-repas`;

/**
 * Journalise une cuisson et engage ses trois effets.
 *
 * NE SE DÉCLENCHE QUE SUR UN CRÉNEAU POSÉ, et l'appelant doit s'en assurer :
 * c'est ce qui donne le jour et le plat sans une seule saisie. Cuisiner hors
 * plan NE SE JOURNALISE PAS — c'est le plus souvent du hors-catalogue, donc
 * sans id, sans rien à décrémenter ni à produire. Le trou que ça laisse (un
 * plat du catalogue cuisiné sans créneau, dont les bocaux n'atteignent jamais
 * le dépôt) se referme par le relevé du dépôt, pas en élargissant l'événement.
 *
 * LE TROISIÈME EFFET EST CELUI QUI FERME LA BOUCLE. Ranger ce que le plat
 * `emit` est ce qui rend vraie la phrase qui a lancé toute cette carte — « si je
 * déstocke la dernière bolognaise alors il faut encourager d'en refaire pour
 * restocker ». Elle était impossible tant que cuisiner une bolognaise n'en
 * produisait aucune.
 */
export async function journaliserCuisson(
  base: Base,
  { jour, repas, plat, parts, cuisinees, rangement, sortie, rienGarde = false, remplacements, maison, foyer, midi = 0, horsCreneau = false }: Cuisson,
  aujourdhui = new Date(),
): Promise<number> {
  const saisi = jourISO(aujourdhui);
  const maj = Date.now();

  return base.transaction("rw", base.evenements, base.stock, base.reglages, base.creneaux, async () => {
    const lots = await base.stock.toArray();
    // Les lots déjà servis DANS CETTE CUISSON. Un plat à deux `accepts` ne doit
    // pas les satisfaire tous les deux sur le même bocal — c'est exactement le
    // jeu de jetons que `Depot` a été écrit pour tuer. Local à la transaction :
    // au niveau du module, il retiendrait la cuisson d'hier.
    const consomme = new Set<number>();

    // ── effet 2 : le dépôt rend ce que le plat lui prend ────────────────────
    //
    // `calculer()` appelait déjà `depot.prelever()`, mais SUR UNE PROJECTION
    // recomputée à chaque rendu : le bocal de bolognaise n'était jamais retiré
    // de la base. C'est ici qu'il l'est, et c'est la seule différence qui
    // compte entre une prévision et un fait.
    // T144 — UN « RESTE RÉCHAUFFÉ » PREND LE LOT MIS DE CÔTÉ POUR CE MIDI,
    // puis un lot du frigo : `accepts: {kind: reste-plat}` attrapait sinon le
    // premier lot venu — un sachet de banana bread au congélateur.
    // A3 — AU FRIGO, LE DÉCONGELÉ D'ABORD : il a la vie la plus courte
    // (`DECONGELE_JOURS`), et c'est lui qu'on a sorti pour ce repas. Le plus
    // ancien d'abord le servait déjà par accident — il est né il y a des
    // semaines —, mais pas devant une boîte du midi, ni par ordre de base.
    // SORTI CE SOIR, IL EST ENCORE GELÉ : il se range avec le congélateur, et
    // le « reste réchauffé » de 19 h prend le vrai reste du frigo.
    const frigo = (l: LotStock) => Number((l.location ?? l.espace) === "frigo" && l.sortiLe !== jour);
    const degele = (l: LotStock) => Number(frigo(l) === 1 && !!l.sortiLe && l.sortiLe < jour);
    const servables = [...lots].sort(
      (a, b) =>
        Number(b.midiLe === jour) - Number(a.midiLe === jour) ||
        frigo(b) - frigo(a) ||
        degele(b) - degele(a),
    );
    // T153 — LE FRIGO AVANT LE CONGÉLATEUR, LE PLUS ANCIEN D'ABORD, pour une
    // base nommée (des lentilles cuites) : c'est l'ordre de `Depot.prelever`.
    const parType = [...lots].sort(
      (a, b) => frigo(b) - frigo(a) || degele(b) - degele(a) || a.born.localeCompare(b.born),
    );
    // LE LOT QUE LE CRÉNEAU A NOMMÉ PASSE DEVANT TOUT, lu ici et pas à l'écran :
    // la même règle que `Depot.prelever`, pour que le plan et le fait retirent
    // le même. Un lot nommé pour un AUTRE repas ne part qu'en dernier.
    const ici = cleCreneau(jour, repas);
    const nommes = (await base.creneaux.where("jour").aboveOrEqual(jour).toArray()).filter((c) => c.lot);
    const vise = horsCreneau ? null : (nommes.find((c) => c.cle === ici && c.plat === plat.id)?.lot ?? null);
    const reserves = new Set(nommes.filter((c) => c.cle !== ici).map((c) => c.lot!.ref));
    const estNomme = (l: LotStock) => String(l.id) === vise?.ref && l.type === vise.type;
    const rang = (l: LotStock) => (estNomme(l) ? 0 : reserves.has(String(l.id)) ? 2 : 1);
    // T153 — AU FACTEUR DE LA FICHE (T152) : des burgers pour 2,5 parts se
    // font en lot entier, et prennent leurs 400 g de lentilles, pas 250.
    const fAcc = plat.portions > 0 ? facteurRegle(plat, parts, cuisinees) : 1;
    for (const acc of plat.accepts) {
      const candidats = (acc.type ? parType : servables)
        .filter((l) => !consomme.has(l.id!) && accepte({ type: l.type, kind: l.kind }, acc))
        // Le chili nommé n'est plus là : on n'a pas mangé le dahl à sa place.
        .filter((l) => acc.type || !vise || estNomme(l))
        .sort((a, b) => rang(a) - rang(b));
      const trouve = candidats[0];
      if (!trouve) continue;
      const besoin = acc.qty?.amount ?? null;
      if (besoin == null || trouve.qty == null || trouve.unite !== acc.qty?.unit) {
        // Une des deux faces ne chiffre rien : le lot part en entier, comme
        // `Depot.prelever` le fait déjà, et il le dit au lieu de faire semblant.
        consomme.add(trouve.id!);
        await base.stock.delete(trouve.id!);
        continue;
      }
      // T153 — PLUSIEURS LOTS, COMME `Depot.prelever`. Des burgers (400 g)
      // devant 150 g au frigo et 300 g au congélo : la projection prenait les
      // deux, la base n'en retirait qu'un, et les lentilles cuites restaient
      // au congélateur de l'app des mois après avoir été mangées (T146 ouvert).
      // UN FOND PART AVEC LE PLAT : ce qui resterait d'un lot, s'il est plus
      // petit que ce que la recette en prend, ne se garde pas — 200 g de
      // lentilles sur 450 vont dans les burgers, pas dans une boîte du midi.
      let reste = besoin * fAcc;
      for (const l of candidats) {
        if (reste <= 1e-9) break;
        if (l.qty == null || l.unite !== acc.qty?.unit) continue;
        const garde = l.qty - reste;
        reste = Math.max(0, reste - l.qty);
        consomme.add(l.id!);
        if (garde < besoin * fAcc - 1e-9) {
          await base.stock.delete(l.id!);
        } else {
          await base.stock.update(l.id!, { qty: garde, band: bandeEntamee(l, garde / l.qty), maj });
        }
      }
    }

    // ── effet 2 bis : ce qu'une ligne FAITE MAISON prend à sa boîte ──────────
    //
    // LE BOUILLON DU CONGÉLO NE DESCENDAIT PAS : la fiche disait « fait maison ·
    // du stock », et la boîte restait pleine après le velouté. Ce n'est pas un
    // `accepts` — la recette, elle, nomme un cube — donc rien ne la prenait.
    //
    // PAR LE DÉPÔT DE LA PROJECTION, frigo et plus ancien d'abord : ce que la
    // fiche a annoncé est ce qui part, et une boîte périmée ne sert à aucun des
    // deux. CE QUI A SERVI, PAS PLUS : un fond de bouillon se garde, à l'inverse
    // d'un fond de lentilles. Une boîte trop petite donne ce qu'elle a ; ce qui
    // manque a été préparé sans passer par l'app, et n'invente pas un lot négatif.
    const pris: LotEntame[] = [];
    if (maison) {
      const depot = new Depot(maison.horloges, parType.filter((l) => !consomme.has(l.id!)).map(auModele));
      for (const b of maison.besoins)
        depot.prelever(
          { type: b.type, kind: null, requis: false, qty: { ...b.qty, amount: b.qty.amount * fAcc }, mere: null },
          new Date(jour),
          { reserves },
        );
      for (const ligne of depot.initiales) {
        const l = lots.find((x) => String(x.id) === ligne.ref)!;
        if (!ligne.epuise && ligne.reste === (ligne.qty?.amount ?? null)) continue;
        if (ligne.epuise) await base.stock.delete(l.id!);
        else await base.stock.update(l.id!, { qty: ligne.reste, band: bandeEntamee(l, ligne.reste! / l.qty!), maj });
        pris.push({ avant: l, qty: ligne.qty ? ligne.qty.amount - (ligne.epuise ? 0 : ligne.reste!) : null });
      }
    }

    // ── effet 3 : ce que le plat produit entre au dépôt ─────────────────────
    //
    // `location: "frigo"` ET `espace: e.espace`, ET LES DEUX SONT NÉCESSAIRES.
    // Ce commentaire disait déjà « pas l'espace de destination : ce qu'on vient
    // de cuisiner refroidit au frigo, même quand ça se congèle » — mais le code
    // en dessous n'écrivait qu'un seul champ, et c'était la destination. La
    // table n'en avait pas d'autre (voir `LotStock.location`), donc la phrase
    // était vraie du modèle et fausse de la base depuis T26.
    //
    // CE QUE ÇA CORRIGEAIT DANS L'ÉCRAN : 81 des 126 emits du corpus déclarent
    // `espace: congelo`. Cuisiner des lentilles mijotées les faisait donc
    // apparaître au congélateur à la seconde où on cochait « fait », et la carte
    // du plat suivant annonçait « 250 g du congélo » — une provenance que le
    // foyer n'avait pas. Congeler reste un geste qu'on n'a pas encore fait ;
    // c'est l'inventaire qui l'enregistrera quand un doigt le dira.
    //
    // T99 — ET LE DOIGT EXISTE DEPUIS LA SORTIE. Quand elle a été suivie, elle
    // dit où chaque morceau est parti, et c'est la seule source qui puisse le
    // dire. Sans elle, RIEN NE CHANGE : un lot par emit, au frigo, sur la bande
    // que le corpus déclare. Le défaut reste donc la vieille prudence, et il
    // reste écrit ici, en une ligne qu'on peut lire.
    // T144 — LE MIDI DE DEMAIN EST DANS UN LOT, ET IL FAUT SAVOIR LEQUEL : le
    // reste `midi: true` que `platDuSoir` ajoute, sinon le reste que la table
    // entame (il a grossi des parts du midi). Le premier rangé au frigo.
    const emitDuMidi = midi > 0 ? plat.emits.findIndex((e) => e.midi) : -1;
    const rangDuMidi =
      midi > 0
        ? emitDuMidi >= 0
          ? emitDuMidi
          : plat.emits.findIndex((e) => e.kind === "reste-plat" && mangeALaTable(e))
        : -1;
    let midiPose = false;
    const aRanger = rangement?.length
      ? rangement
      : rienGarde
        ? []
        : defaut(plat, parts, foyer ?? { parts, mangeurs: [] }, midi, cuisinees);
    for (const r of aRanger) {
      const e = plat.emits[r.emit];
      if (!e) continue;
      const porteLeMidi = !midiPose && r.emit === rangDuMidi && r.location === "frigo";
      if (porteLeMidi) midiPose = true;
      // T145 — LE LOT DU MIDI PORTE AU MOINS LE MIDI. Le dahl déclare un reste
      // « 1-repas » que la table entame : agrandi de trois parts, il restait
      // « 1 repas », donc une boîte, et un midi compté à une part.
      const partsMidi = Math.max(1, Math.round(midi));
      const band = porteLeMidi && bandRepas(r.band) < partsMidi ? `${partsMidi}-repas` : r.band;
      await base.stock.add({
        type: e.type,
        kind: e.kind,
        qty: r.qty,
        unite: e.qty ? e.qty.unit : null,
        band,
        espace: e.espace,
        location: r.location,
        born: jour,
        origine: plat.id,
        ...(porteLeMidi
          ? { midiLe: lendemain(jour), midi: partsMidi }
          : {}),
        maj,
      } as LotStock);
    }

    // ── effet 1 : l'événement lui-même ─────────────────────────────────────
    // T198 — CE QUI PART AU CONGÉLATEUR PREND DES SACS, et un sac ne revient
    // pas : un par portion du sac (`household.yaml`), qu'on retire du stock.
    const sac = foyer?.contenants?.find((c) => c.id === SACS);
    const sacs = sac
      ? (rangement ?? [])
          .filter((r) => r.location === "congelo")
          .reduce((n, r) => n + Math.max(1, Math.ceil(bandRepas(r.band) / Math.max(sac.portions, 1) - 1e-9)), 0)
      : 0;
    // T206 — UN MIDI CUISINÉ GAGNE TOUJOURS : la ration du midi sans reste
    // comptée pour ce jour-là (un midi noté tard, après 13 h 30) s'efface, dans
    // la même transaction. Hors créneau compris : une cuisson du midi est une
    // cuisson du midi.
    if (repas === "dejeuner") {
      const effacees = await base.evenements
        .where("jour")
        .equals(jour)
        .filter((e) => e.sorte === "cuisine" && e.repas === "dejeuner" && !!e.routine)
        .delete();
      // Le pain que cette ration avait pris au dépôt revient avec elle.
      if (effacees) await rendreLePainDeLaRation(base, jour);
    }
    const evt: EvtCuisine = {
      sorte: "cuisine", jour, saisi, repas, plat: plat.id, parts, maj,
      ...(cuisinees ? { cuisinees } : {}),
      ...(sacs ? { sacs } : {}),
      ...(sortie ? { sortie } : {}),
      ...(remplacements && Object.keys(remplacements).length ? { remplacements } : {}),
      ...(maison ? { maison: [...new Set(maison.besoins.map((b) => b.ingredient))] } : {}),
      ...(pris.length ? { pris } : {}),
      ...(horsCreneau ? { horsCreneau: true as const } : {}),
    };
    return (await base.evenements.add(evt as never)) as number;
  });
}

/**
 * Le rangement de celui qui n'a rien rangé : un lot par emit, au frigo. C'est
 * ce que l'app écrit depuis T26, et ce qu'elle continue d'écrire partout où la
 * sortie ne s'est pas prononcée (« j'ai fait autrement »).
 *
 * T108 — LES MÊMES QUANTITÉS QUE L'ÉCRAN, PAR LA MÊME FONCTION. Ce défaut
 * écrivait `qty × parts / portions` sur la bande BRUTE du corpus, quand l'écran
 * affichait `qty × facteur(plat, parts)` : pour le foyer devant une mitonnée
 * pour 6, l'écran disait 450 g et la base en écrivait 188, sur une bande
 * « 3-repas ». Les deux lisent maintenant `restesApresTable` au facteur que
 * `calculer()` donne au créneau — celui que la fiche montre.
 *
 * (L'EFFET 2 AUSSI, DEPUIS T153 : un `accepts` prend au même facteur.)
 */
const defaut = (plat: Plat, parts: number, foyer: Pick<Foyer, "parts" | "mangeurs">, midi = 0, cuisinees?: number | null): RangementLot[] =>
  restesApresTable(plat, facteurRegle(plat, parts, cuisinees), parts - midi, foyer).map(({ emit, repas, qty }) => {
    const e = plat.emits[emit]!;
    return {
      emit,
      location: "frigo" as const,
      band: repas === bandRepas(e.band) ? e.band : `${repas}-repas`,
      qty,
    };
  });

/**
 * Le créneau a-t-il déjà été cuisiné ? Marquer deux fois « fait » décrémenterait
 * deux fois, et rien dans l'app ne le rattraperait.
 */
export async function dejaCuisine(base: Base, jour: string, repas: RepasId): Promise<boolean> {
  const jours = await base.evenements.where("jour").equals(jour).toArray();
  // T206 — la ration du midi sans reste n'est pas une cuisson du créneau : un
  // midi cuisiné tard se note encore, et la remplace (`journaliserCuisson`).
  return jours.some(occupeLeCreneau(repas));
}

/** Un événement qui compte le repas pour fait : une cuisson du créneau, ou
 *  un repas sans recette (T229). */
const occupeLeCreneau = (repas: RepasId) => (e: Evenement): boolean =>
  (e.sorte === "cuisine" && e.repas === repas && !e.horsCreneau && !e.routine) ||
  (e.sorte === "sansRecette" && e.repas === repas);

/**
 * « On mange ça », depuis une carte : les prises se lisent sur le placard
 * rejoué À CET INSTANT, puis s'écrivent (`journaliserSansRecette`).
 */
export async function mangerSansRecette(
  base: Base,
  catalogue: Catalogue,
  d: Depannage,
  { jour, repas, parts }: { jour: string; repas: RepasId; parts?: number },
  aujourdhui = new Date(),
): Promise<number | null> {
  const rejeu = rejouer(catalogue, await lireJournal(base), contexte(catalogue), jourISO(aujourdhui));
  // Les parts dites sont celles de la table : la portion de féculent s'y règle.
  const table = parts ?? catalogue.foyer.parts;
  const aTable = table === catalogue.foyer.parts ? catalogue : { ...catalogue, foyer: { ...catalogue.foyer, parts: table } };
  return journaliserSansRecette(
    base,
    { jour, repas, parts: table, prises: prisesDuRepas(aTable, d, rejeu) },
    aujourdhui,
  );
}

/**
 * « On mange ça » — T229. Un repas sans recette s'écrit au journal, daté du
 * jour et rattaché au créneau ; le rejeu en retire les denrées (règle en tête de
 * `model/depannage.ts`). Rend l'id de l'événement, ou `null` quand le créneau est
 * déjà fait : un second toucher ne débite pas une seconde fois.
 * Le défaire : `annulerEvenement`.
 */
export async function journaliserSansRecette(
  base: Base,
  { jour, repas, parts, prises }: { jour: string; repas: RepasId; parts: number; prises: PriseSansRecette[] },
  aujourdhui = new Date(),
): Promise<number | null> {
  return base.transaction("rw", base.evenements, base.stock, base.reglages, async () => {
    if (await dejaCuisine(base, jour, repas)) return null;
    // Comme une cuisson du midi : la ration sans reste de ce jour s'efface.
    if (repas === "dejeuner") {
      const effacees = await base.evenements
        .where("jour")
        .equals(jour)
        .filter((e) => e.sorte === "cuisine" && e.repas === "dejeuner" && !!e.routine)
        .delete();
      if (effacees) await rendreLePainDeLaRation(base, jour);
    }
    const evt: EvtSansRecette = { sorte: "sansRecette", jour, saisi: jourISO(aujourdhui), repas, parts, prises, maj: Date.now() };
    return (await base.evenements.add(evt as never)) as number;
  });
}

/** Annule une cuisson mal cochée. Le journal rend ce geste ordinaire — c'est
 *  l'une des trois choses qui tombent gratuitement une fois qu'on journalise. */
export async function annulerCuisson(base: Base, id: number): Promise<void> {
  await base.transaction("rw", base.evenements, base.stock, async () => {
    const e = await base.evenements.get(id);
    if (!e || e.sorte !== "cuisine") return;
    // Les lots produits par cette cuisson repartent. CE QU'UN `accepts` A
    // PRÉLEVÉ NE REVIENT PAS, et l'app ne prétend pas le contraire :
    // reconstituer un bocal à moitié vidé demanderait de savoir ce qu'il portait
    // avant, ce que le journal ne dit pas. Un relevé le dira — c'est son métier.
    const produits = await base.stock.filter((l) => l.origine === e.plat && l.born === e.jour).toArray();
    await base.stock.bulkDelete(produits.map((l) => l.id!));
    // CE QU'UNE LIGNE FAITE MAISON A PRIS REVIENT DANS SA BOÎTE : là, le journal
    // le dit. Une cuisson d'avant ce champ n'en porte pas, et rien ne bouge.
    for (const p of e.pris ?? []) await rendreAuLot(base, p);
    await base.evenements.delete(id);
  });
}

/**
 * Rend à une boîte ce qu'une cuisson lui avait pris. On AJOUTE, on ne remet pas
 * l'état d'avant : un autre repas a pu y puiser entre-temps, et sa part à lui est
 * bien partie. Une boîte finie se recrée, avec ce seul retour dedans.
 */
async function rendreAuLot(base: Base, { avant, qty }: LotEntame): Promise<void> {
  const l = await base.stock.get(avant.id!);
  const maj = Date.now();
  if (qty == null || avant.qty == null) {
    if (!l) await base.stock.put({ ...avant, maj });
    return;
  }
  if (l && l.qty == null) return;
  const total = (l?.qty ?? 0) + qty;
  const band = total >= avant.qty - 1e-9 ? avant.band : bandeEntamee(avant, total / avant.qty);
  await base.stock.put({ ...(l ?? avant), qty: total, band, maj });
}

/* ══════════════════════════════════════════════════════ les observations */

/**
 * Une correction ponctuelle, ou la réponse à une question.
 *
 * PAR INGRÉDIENT, JAMAIS PAR LOT. C'est ce qu'un œil voit en ouvrant un
 * placard : on compte des boîtes de maïs, pas « le lot n°17 ». Par lot, il
 * faudrait connaître une structure que l'app a inventée — et qui cache déjà,
 * pour `farine` et `concentre-tomate`, une réserve pesée derrière un
 * distributeur non pesé.
 */
export async function observerIngredient(
  base: Base,
  ingredient: string,
  unites: number | null,
  reste?: Constat["reste"],
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = {
    sorte: "observation",
    portee: "ingredient",
    zone: null,
    jour,
    saisi: jour,
    constats: [{ ingredient, unites, ...(reste ? { reste } : {}) }],
    maj: Date.now(),
  };
  return (await base.evenements.add(evt as never)) as number;
}

/**
 * « Il en reste ~200 g, en tout » — T167. Le poids d'un fond, dit depuis la
 * fiche au moment où il compte : quand la recette en demande 375 g.
 */
export async function observerPoids(
  base: Base,
  ingredient: string,
  grammes: number,
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = {
    sorte: "observation",
    portee: "ingredient",
    zone: null,
    jour,
    saisi: jour,
    constats: [{ ingredient, unites: null, grammes }],
    maj: Date.now(),
  };
  return (await base.evenements.add(evt as never)) as number;
}

/**
 * « Il me reste 2 œufs » — T182. Un compte en PIÈCES sur une ligne qui se
 * compte à la pièce : le reste de la boîte, pas un nombre de boîtes. Même
 * chemin que le poids d'un fond (`grammes` remplace les lots de la ligne par un
 * seul entamé de ce reste, dans l'unité de la boîte), et même portée que
 * `corrigerLigne` : `zone` restreint aux lots rangés là.
 */
export async function corrigerPieces(
  base: Base,
  ingredient: string,
  pieces: number,
  zone: string | null,
  variete?: string,
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = {
    sorte: "observation",
    portee: "ingredient",
    zone,
    jour,
    saisi: jour,
    constats: [{ ingredient, unites: null, grammes: pieces, ...(variete === undefined ? {} : { variete }) }],
    maj: Date.now(),
  };
  return (await base.evenements.add(evt as never)) as number;
}

/**
 * « Il reste trois œufs », « il reste 500 g de farine » — T228. Le même constat
 * que le poids d'un fond (T167), avec son unité : dit de loin, à Claude, il peut
 * viser une ligne que l'app croit vide, où aucun lot ne la donne.
 */
export async function observerReste(
  base: Base,
  ingredient: string,
  reste: { amount: number; unit: string },
  variete?: string,
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = {
    sorte: "observation",
    portee: "ingredient",
    zone: null,
    jour,
    saisi: jour,
    constats: [{ ingredient, unites: null, grammes: reste.amount, unite: reste.unit, ...(variete === undefined ? {} : { variete }) }],
    maj: Date.now(),
  };
  return (await base.evenements.add(evt as never)) as number;
}

/**
 * La correction d'UNE ligne du garde-manger — T139.
 *
 * « J'en ai trois, pas cinq », « je n'en ai plus » : ce qu'un doigt fait en
 * passant devant le placard, sans relever la zone entière. Une observation à un
 * seul constat, donc les autres denrées de la zone ne bougent pas — c'est ce
 * qui la distingue de `releverZone`, exhaustif par construction.
 *
 * `zone` RESTREINT le constat aux lots rangés là (voir `EvtObservation.zone`) :
 * la ligne d'une zone ne dit que ce que cette zone contient. `null` pour
 * l'ingrédient entier, toutes zones confondues.
 */
export async function corrigerLigne(
  base: Base,
  ingredient: string,
  unites: number,
  zone: string | null,
  /** T224 — la sorte de la ligne ; absente, toutes. */
  variete?: string,
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = {
    sorte: "observation",
    portee: "ingredient",
    zone,
    jour,
    saisi: jour,
    constats: [{ ingredient, unites, ...(variete === undefined ? {} : { variete }) }],
    maj: Date.now(),
  };
  return (await base.evenements.add(evt as never)) as number;
}

/**
 * « Jetés » ou « mangés » : ce qu'est devenu le lot que l'âge a sorti — une
 * observation datée, rien d'autre. Rend l'id, pour `annulerEvenement`.
 */
export async function direLeDevenir(
  base: Base,
  ingredient: string,
  devenu: EvtDevenir["devenu"],
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = { sorte: "devenir", ingredient, devenu, jour, saisi: jour, maj: Date.now() };
  return (await base.evenements.add(evt as never)) as number;
}

/** Défaire une écriture du journal : le stock se rejoue comme si elle n'avait
 *  jamais eu lieu. Pour ce qu'on vient de faire, tant que l'écran le propose. */
export const annulerEvenement = (base: Base, id: number): Promise<void> => base.evenements.delete(id);

/**
 * « Je n'en ai plus », dit là où on le découvre — T207.
 *
 * LA CARTE DU SOIR ET LA FICHE, PAS LE GARDE-MANGER. C'est devant le bac qu'on
 * voit qu'il n'y a plus de carottes, la carte de 15 h sous les yeux ; la
 * correction de T139 attendait trois écrans plus loin. Même événement que
 * `corrigerLigne(…, 0, null)` — l'ingrédient entier, toutes zones confondues.
 *
 * `cle` : le créneau dont la fiche lit « déjà là » (`DecisionCreneau.ici`).
 * L'instantané de la carte, figé au geste « Je lance ça », dirait encore
 * « déjà là » sous le doigt qui vient de dire le contraire, et la liste ne le
 * rachèterait pas. Il perd cet id, dans la même transaction.
 */
export async function jeNenAiPlus(
  base: Base,
  ingredient: string,
  cle: string | null = null,
  aujourdhui = new Date(),
): Promise<number> {
  return base.transaction("rw", base.evenements, base.creneaux, async () => {
    const id = await corrigerLigne(base, ingredient, 0, null, undefined, aujourdhui);
    if (!cle) return id;
    const d = await base.creneaux.get(cle);
    if (d?.ici?.includes(ingredient))
      await base.creneaux.put({ ...d, ici: d.ici.filter((i) => i !== ingredient), maj: Date.now() });
    return id;
  });
}

/**
 * Un relevé de zone — le geste qui achète des semaines de silence.
 *
 * EXHAUSTIF : ce qui n'est pas dans `constats` n'est plus dans la zone. Zéro,
 * pas silence. C'est le seul geste capable de dire « il n'y en a plus » sans
 * énumérer les absents ; l'alternative laisse pourrir les fantômes, c'est-à-dire
 * exactement la façon dont le relevé du 26/08 vieillit.
 */
export async function releverZone(
  base: Base,
  zone: string,
  constats: Constat[],
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = {
    sorte: "observation",
    portee: "zone",
    zone,
    jour,
    saisi: jour,
    constats,
    maj: Date.now(),
  };
  return (await base.evenements.add(evt as never)) as number;
}

/**
 * Le relevé du DÉPÔT — frigo, congélateur.
 *
 * C'est lui qui referme le trou laissé par « cuisiner hors plan ne se
 * journalise pas » : un plat du catalogue cuisiné sans créneau met des bocaux
 * au congélo dont l'app n'entend jamais parler, et aucun relevé de placard ne
 * les rattraperait puisqu'ils vivent au dépôt. Un congélateur est d'ailleurs
 * PLUS facile à relever qu'un placard : petit, compté en repas, ouvert tous les
 * jours.
 */
export async function releverDepot(
  base: Base,
  espace: LotStock["espace"],
  gardes: readonly number[],
): Promise<void> {
  const garde = new Set(gardes);
  await base.transaction("rw", base.stock, async () => {
    // SUR `location`, PAS SUR L'INDEX `espace`. Relever une zone, c'est ouvrir
    // une porte et regarder : ce qui compte est où le lot EST, pas où sa recette
    // voulait qu'il aille. L'index ne sert donc plus ici, et on balaye — la
    // table tient les lots d'un seul foyer, jamais plus de quelques dizaines.
    const lots = await base.stock.toArray();
    const partis = lots.filter(
      (l) => l.id != null && (l.location ?? l.espace) === espace && !garde.has(l.id),
    );
    await base.stock.bulkDelete(partis.map((l) => l.id!));
  });
}

/**
 * Ranger ou déplacer — T180. `de` est la place que l'écran montrait (`null` :
 * « rentré, pas encore rangé »), `unites: null` déplace tout ce qui y est.
 */
export async function deplacer(
  base: Base,
  ingredient: string,
  de: string | null,
  vers: string,
  unites: number | null,
  variete?: string,
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = {
    sorte: "deplacement", ingredient, de, vers, unites, jour, saisi: jour, maj: Date.now(),
    ...(variete === undefined ? {} : { variete }),
  };
  return (await base.evenements.add(evt as never)) as number;
}

/** Dire la sorte ou l'emballage de ce qui est déjà là — T224. */
export async function preciser(
  base: Base,
  quoi: Pick<EvtPrecision, "ingredient" | "de" | "variete">,
  devient: EvtPrecision["devient"],
  aujourdhui = new Date(),
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = { sorte: "precision", ...quoi, devient, jour, saisi: jour, maj: Date.now() };
  return (await base.evenements.add(evt as never)) as number;
}

/* ═══════════════════════════════════════════════════════════ les entrées */

/**
 * Une course rentrée devient un lot — T27.
 *
 * LE POIDS APPARTIENT AU LOT, PAS À L'INGRÉDIENT, et le relevé le prouve :
 * `thon-boite` existe en 140 g ET 160 g, `petits-pois-carottes` en 465 g et
 * 530 g. Le lot porte donc le poids que son canal lui a donné. Le défaut par
 * ingrédient, lui, se DÉRIVE — le dernier poids vu pour cet id — donc aucun des
 * 61 ids d'épicerie n'a besoin d'être rempli à la main.
 */
export async function journaliserEntree(
  base: Base,
  lignes: LigneEntree[],
  aujourdhui = new Date(),
  // T138 — un ticket rentre à la date de l'ACHAT, saisi aujourd'hui : c'est
  // l'achat qui fait vieillir le frais (T137), pas le jour de la photo.
  saisiLe = aujourdhui,
): Promise<number> {
  const jour = jourISO(aujourdhui);
  const evt: Evenement = { sorte: "entree", jour, saisi: jourISO(saisiLe), lignes, maj: Date.now() };
  return (await base.evenements.add(evt as never)) as number;
}

/**
 * Le dernier poids vu pour un ingrédient, dérivé du journal et du catalogue.
 *
 * DÉRIVÉ, JAMAIS SAISI — même instinct que la dérive : le journal le calcule,
 * personne ne le tape. Sans poids connu, on ne rend rien, et le mode non
 * chiffré s'applique : « il y en a » reste une information.
 */
export function poidsConnu(
  catalogue: Catalogue,
  evenements: readonly Evenement[],
  ingredient: string,
): { amount: number; unit: string } | null {
  for (let i = evenements.length - 1; i >= 0; i -= 1) {
    const e = evenements[i]!;
    if (e.sorte !== "entree") continue;
    // T224 — un emballage choisi exprès ne devient pas le poids habituel.
    const l = e.lignes.find((x) => x.ingredient === ingredient && x.parUnite && x.mot === undefined);
    if (l?.parUnite) return l.parUnite;
  }
  const d = catalogue.gardeManger.denrees.find((x) => x.ingredient === ingredient && x.parUnite);
  return d?.parUnite ?? null;
}

/** Le jour d'après, en `AAAA-MM-JJ`. */
const lendemain = (iso: string): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
