// Écran « L'inventaire » — T15 du backlog.
//
// LE TICKET QUI BRANCHE LA TABLE. Depuis T6, `stock` est semée au premier
// lancement et personne ne la lit : `calculer` construisait son dépôt depuis
// `catalogue.stock`, c'est-à-dire depuis ce que la cuisine portait le jour de
// l'export. Cet écran est le premier à la montrer, et c'est ce qui rend
// visible qu'elle ne servait à rien. Le branchement lui-même est dans
// `model/calcul.ts` et `db/stock.ts` ; ici on en récolte la conséquence : un
// lot qu'on retire cesse vraiment d'exister, pour l'écran comme pour le
// chaînage, la semaine et la liste de courses.
//
// TROIS LECTURES, DANS CET ORDRE, ET L'ORDRE EST L'ARGUMENT :
//   1. ce qu'on a, et à quel point on y croit ;
//   2. ce que la cuisine peut porter — elle est un lieu fini ;
//   3. les lots eux-mêmes, un par un.
// Descendre du général au particulier, parce que la question qu'on se pose en
// ouvrant cet écran est « est-ce que ça tient ? » avant d'être « où est la
// sauce ? ».
//
// T141 — L'ÉCRAN S'OUVRE SUR UN PLAN DE LA CUISINE, et l'ordre ci-dessus se
// relit à la lumière du doigt : on touche d'abord un meuble (le frigo, par
// défaut), on lit ce qu'il porte, et les lectures générales viennent ensuite.
// Le dessin vient du catalogue (`garde-manger.yaml`, `plan:`), pas d'ici.
//
// UN SEUL GESTE, ET IL EST RÉVERSIBLE : « je n'en ai plus ». C'est le mensonge
// que la persistance rendait possible — un bocal mangé hors de l'app reste au
// congélo pour toujours, et l'app continue de chaîner dessus. Il ne s'offre que
// sur les lots CONSTATÉS : ce que la semaine produit est un résultat de calcul,
// et se retire en changeant la semaine.
//
// Port de `apps/proto-shell/comptoir.js` (`ecranStock`).

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { ajouterLot, base, jourISO, retirerLot, retirerLots, type LotStock } from "../db";
import {
  useCatalogue,
  useJournal,
  useMoins,
  usePlacard,
  usePlanchers,
  usePlanchersDenrees,
  useSemaine,
} from "../db/hooks";
import { annulerEvenement, corrigerLigne, corrigerPieces, deplacer, preciser, releverZone } from "../db/journal";
import { CONGELO, phraseDeLimite, ZONES_FROID } from "../model/froid";
import {
  refuserMoins,
  poserPlancher,
  poserPlancherDenree,
  poserPlanchersDenrees,
  retirerPlancherDenree,
} from "../db/planchers";
import type { Calcul } from "../model/calcul";
import { nomDuType } from "../model/plancher";
import { nomDeLaDenree } from "../model/plancherGardeManger";
import { reponsesDe } from "../model/moinsRacheter";
import type { Jeu } from "../model/jeu";
import type { Evenement } from "../model/journal";
import type { Rejeu } from "../model/journal";
import type { Espace, Quantite } from "../model/types";
import { JOURS_VISIBLES } from "../nav/jours";
import { aller } from "../nav/useRoute";
import { AjouterAuStock } from "../ui/Ajouter";
import { Corps } from "../ui/Coquille";
import { Icone, iconeEspace } from "../ui/icones";
import {
  Annulable,
  Bouton,
  Compteur,
  Depliant,
  Feuille,
  Note,
  Pile,
  Rangee,
  Recherche,
  Section,
  TexteACopier,
  Titre,
  Vide,
  type Fait,
} from "../ui/kit";
import { SorteEtUnite, useSaisie } from "../ui/SorteEtUnite";
import {
  correspond,
  baisserPlancher,
  conseilDe,
  eteint,
  PERIME,
  perte,
  resteAuPlacard,
  SIGNAUX,
  vueDeLInventaire,
  vueDesPlanchers,
  vueDesPlanchersDenrees,
  vueDuPlan,
  horsDuReleve,
  chercherIngredient,
  contenuDit,
  nomEtSorte,
  PHRASE_INDUSTRIEL,
  texteDuStock,
  type HorsReleve,
  type LigneZone,
  type LotVue,
  type PlanVue,
  type RangementVue,
  type Signal,
  type PlanchersDenreesVue,
  type PlanchersVue,
  type ZoneVue,
} from "./stock.vue";

/** UN SEUL « ANNULER » POUR L'ÉCRAN (T222) : chaque ligne y dit ce qu'elle vient
 *  de faire. Avant, seuls les lots du frigo se rattrapaient ; « Fini » sur un
 *  paquet de riz ne se défaisait pas. */
const Annoncer = createContext<(f: Fait) => void>(() => undefined);

export function Stock() {
  const { catalogue } = useCatalogue();
  const { jeu, calc } = useSemaine(catalogue);
  if (!jeu || !calc) return null;
  return <Contenu jeu={jeu} calc={calc} />;
}

function Contenu({ jeu, calc }: { jeu: Jeu; calc: Calcul }) {
  // LE RANGEMENT TOUCHÉ SUR LE PLAN — T141. UN REGARD, PAS UNE DÉCISION — donc
  // rien en base, comme la case dépliée de « La semaine ». L'écran s'ouvre sur le
  // frigo : c'est là que vit ce qui se mange vite, et c'est la première porte
  // qu'on ouvre en rentrant.
  const [sel, setSel] = useState<string>("frigo");
  // T224 — l'écran s'ouvre sur le frigo, mais personne ne l'a encore choisi :
  // « + Ajouter » n'y range d'office qu'une fois un meuble touché.
  const [touche, setTouche] = useState(false);
  // UN FILTRE ÉTEINT, IL NE CACHE PAS. Les meubles restent à leur place ; ceux
  // qui n'ont rien à dire sur le signal choisi pâlissent.
  const [signal, setSignal] = useState<Signal | null>(null);

  // CE QU'ON VIENT DE FAIRE, LE TEMPS DE SE RAVISER. Un lot supprimé d'un doigt
  // sur un téléphone qu'on tient d'une main est un lot supprimé par erreur une
  // fois sur dix ; il n'existe aucun ailleurs où aller le rechercher. « Tout est
  // perdu » (T105) se rend entier, lui aussi.
  const [fait, setFait] = useState<Fait | null>(null);

  // LA QUESTION DE « TOUT EST PERDU », POSÉE DANS LA PAGE. Pas de `confirm()` :
  // une boîte du navigateur ne dit pas le nombre dans la langue de l'écran, et
  // un parcours ne peut pas la lire. Changer de rangement la referme.
  const [confirme, setConfirme] = useState<Espace | null>(null);

  // SANS FILTRE D'ESPACE, DEPUIS T141 : le plan compte les pastilles de tous
  // les rangements à la fois, et c'est le rangement touché qui trie.
  const vue = useMemo(() => vueDeLInventaire(jeu, calc, null), [jeu, calc]);

  // LE PLACARD REJOUÉ. Rien de ce qu'il rend n'existe en base : c'est l'amorce
  // du catalogue plus le journal, et c'est là que T25 devient visible à l'œil.
  const placard = usePlacard(jeu.catalogue);
  // CE QU'IL EN RESTE, en une phrase — T106. `null` tant que le journal n'a pas
  // répondu : la phrase se tait plutôt que de dire le relevé du 26/08 une frame.
  const reste = useMemo(
    () => (placard ? resteAuPlacard(jeu.catalogue, placard) : null),
    [jeu.catalogue, placard],
  );

  // LES PLANCHERS — T34 à T38. Le journal dit ce qui a été cuisiné, donc ce qui
  // se propose ; les décisions disent ce qu'un doigt en a fait. `null` tant que
  // la base n'a pas répondu, et la section ne s'affiche pas : montrer « aucun
  // plancher » sur une base qui n'a pas encore parlé serait un mensonge de plus
  // dans un écran dont tout le propos est de dire d'où vient chaque chiffre.
  const journal = useJournal();
  const decisions = usePlanchers();
  const planchers = useMemo(
    () => (journal && decisions ? vueDesPlanchers(jeu, calc, decisions, journal) : null),
    [jeu, calc, decisions, journal],
  );

  // LES PLANCHERS DU GARDE-MANGER — T39. Ils se lisent du placard REJOUÉ, pas du
  // dépôt : leur unité est celle du relevé, des unités d'achat qu'un œil compte,
  // et c'est `usePlacard` qui la tient à jour. Même prudence que ci-dessus —
  // `null` tant que la base n'a pas répondu.
  const denrees = usePlanchersDenrees();
  const planchersDenrees = useMemo(
    () => (placard && denrees ? vueDesPlanchersDenrees(jeu.catalogue, placard, denrees) : null),
    [jeu.catalogue, placard, denrees],
  );

  // LE PLAN — T141. Les produits d'une zone sont ceux que le REJEU y voit, pas
  // ceux du relevé : une zone relevée vide dit « 0 produit », pas « 6 ».
  const plan = useMemo(
    () =>
      vueDuPlan(
        jeu.catalogue,
        jeu.gardeManger,
        vue.lots,
        reste ? new Map([...reste.parZone].map(([z, m]) => [z, m.size])) : null,
      ),
    [jeu.catalogue, jeu.gardeManger, vue.lots, reste],
  );
  // Le frais, le surgelé, les fruits : rentrés, comptés, mais d'aucun placard.
  const hors = useMemo(() => (placard ? horsDuReleve(jeu.catalogue, placard) : []), [jeu.catalogue, placard]);
  const touchables = plan ? [...plan.rangements, ...plan.horsPlan] : [];
  const choisi = touchables.find((r) => r.id === sel) ?? touchables[0] ?? null;
  const zoneChoisie = choisi?.zone
    ? (vue.gardeManger.zones.find((z) => z.id === choisi.zone) ?? null)
    : null;
  const placeChoisie = choisi ? (choisi.zone ?? choisi.espace) : null;
  // « AJOUTER ICI », SOUS L'ÉTAGÈRE QU'ON REGARDE (T224) : on range debout devant
  // un meuble, et c'est celui-là.
  const ajouterIci = placeChoisie ? (
    <AjouterAuStock
      catalogue={jeu.catalogue}
      panier={calc.panier}
      titreSuggestions="À acheter"
      libelle="+ Ajouter ici"
      variante="secondaire"
      ici={placeChoisie}
      onAjoute={setFait}
    />
  ) : null;
  const conseil = choisi ? conseilDe(jeu.catalogue, choisi, jeu.gardeManger) : [];
  // LES LOTS QUE LA SEMAINE A RANGÉS AU PLACARD n'ont pas de meuble sur le plan :
  // ils ne sont pas du relevé, et aucune zone ne les porte. Ils gardent leur
  // liste, sous le plan, tant qu'il y en a.
  const auPlacard = vue.lots.filter((l) => l.espace === "placard");
  
  const retirer = async (ref: string) => {
    const id = Number(ref);
    const lot = await base.stock.get(id);
    if (!lot) return;
    await retirerLot(base, id);
    annoncerRetrait([lot]);
  };

  const toutPerdre = async (refs: readonly string[]) => {
    const ids = refs.map(Number);
    const perdus = (await base.stock.bulkGet(ids)).filter((l): l is LotStock => !!l);
    await retirerLots(base, ids);
    setConfirme(null);
    annoncerRetrait(perdus);
  };

  const annoncerRetrait = (lots: LotStock[]) => {
    if (!lots.length) return;
    setFait({
      texte:
        lots.length === 1
          ? `« ${nomDuType(lots[0]!.type)} » retiré de l’inventaire.`
          : `${lots.length} lots retirés de l’inventaire.`,
      annuler: async () => {
        for (const lot of lots) await rendreUn(lot);
      },
    });
  };

  const rendreUn = async (retire: LotStock) => {
    // Le lot revient avec son contenu et sa date de naissance — pas celle
    // d'aujourd'hui : annuler une bévue ne doit pas rajeunir un bocal de trois
    // semaines et le remettre dans la fenêtre de fraîcheur.
    await ajouterLot(base, {
      type: retire.type,
      kind: retire.kind,
      qty: retire.qty,
      unite: retire.unite,
      band: retire.band,
      espace: retire.espace,
      // ET SON RANGEMENT AVEC. Un lot rendu sans sa `location` repartirait sur
      // l'horloge de sa destination, c'est-à-dire qu'annuler une bévue au frigo
      // le ressusciterait au congélateur.
      ...(retire.location ? { location: retire.location } : {}),
      born: retire.born,
      origine: retire.origine,
    });
  };

  const choisir = (id: string) => {
    setSel(id);
    setTouche(true);
    setConfirme(null);
  };

  return (
    <Annoncer.Provider value={setFait}>
    <Corps plat>
      {/* LE SEUL CHEMIN QUI RESTAIT VERS LA GRILLE, ET IL MENTAIT DEUX FOIS.
          T88 a éteint l'agenda en pensant que plus rien n'y menait ; ce
          bouton-ci y menait encore, et il a été pendant trois jours la seule
          façon d'atteindre la liste de ses plats posés. Un chevron de retour
          en tête d'un ONGLET est de toute façon faux — l'inventaire ne s'ouvre
          plus depuis la semaine, il s'ouvre depuis la barre. */}
      {JOURS_VISIBLES ? (
        <button className="co-retour" onClick={() => aller({ ecran: "semaine" })} /* sous JOURS_VISIBLES, ligne du dessus */>
          ‹ La semaine
        </button>
      ) : null}
      <div className="st-tete">
        <Titre>Stock</Titre>
        <AjouterAuStock
          catalogue={jeu.catalogue}
          panier={calc.panier}
          titreSuggestions="À acheter"
          ici={touche ? placeChoisie : null}
          onAjoute={setFait}
        />
      </div>
      {reste ? <Partager texte={texteDuStock(vue.gardeManger.zones, reste, hors, vue.lots, jourISO(new Date()))} /> : null}

      {plan ? (
        <>
          <div className="st-chips" role="group" aria-label="Allumer sur le plan">
            {SIGNAUX.map((x) => (
              <button
                key={x.genre}
                className={`st-chip${signal === x.genre ? " on" : ""}`}
                aria-pressed={signal === x.genre}
                onClick={() => setSignal(signal === x.genre ? null : x.genre)}
              >
                <span className={`st-puce ${x.genre}`}>{plan.totaux[x.genre]}</span>
                {x.puceLong}
              </button>
            ))}
          </div>
          <Plan vue={plan} sel={choisi?.id ?? null} signal={signal} choisir={choisir} />
        </>
      ) : null}

      {/* LE RANGEMENT TOUCHÉ, ET LUI SEUL. */}
      {zoneChoisie ? (
        <Zone
          key={zoneChoisie.id}
          z={zoneChoisie}
          placard={placard}
          dedans={reste?.lignes.get(zoneChoisie.id) ?? null}
          ajouterIci={ajouterIci}
          poids={reste?.poidsParZone.get(zoneChoisie.id) ?? ""}
          connus={vue.gardeManger.connus}
          conseil={conseil}
          toutes={vue.gardeManger.zones}
        />
      ) : choisi && !choisi.zone ? (
        <Appareil
          key={choisi.id}
          nom={choisi.label}
          espace={choisi.espace}
          vue={vue}
          conseil={conseil}
          retirer={retirer}
          confirme={confirme}
          setConfirme={setConfirme}
          toutPerdre={toutPerdre}
          depot={calc}
          produits={hors.filter((h) => h.porte === choisi.espace)}
          ajouterIci={ajouterIci}
        />
      ) : null}

      {/* SANS PLAN — un export plus vieux que l'écran : les zones, toutes, comme avant. */}
      {!plan
        ? vue.gardeManger.zones.map((z) => (
            <Zone
              key={z.id}
              z={z}
              placard={placard}
              dedans={reste?.lignes.get(z.id) ?? null}
              ajouterIci={null}
              poids={reste?.poidsParZone.get(z.id) ?? ""}
              connus={vue.gardeManger.connus}
              conseil={[]}
              toutes={vue.gardeManger.zones}
            />
          ))
        : null}

      <div className="st-suite">
        <Produits titre="Fruits et légumes" liste={hors.filter((h) => h.porte === "fruits")} />
        <Produits
          titre="Rentrés, à ranger au placard"
          liste={hors.filter((h) => h.porte === "placard")}
          zones={[...ZONES_FROID.map((z) => ({ id: z.id, nom: z.label })), ...vue.gardeManger.zones]}
        />

        <GardeManger vue={vue.gardeManger} placard={placard} />

        {auPlacard.length ? (
          <Section titre="Lots au placard">
            <div>
              {auPlacard.map((l) => (
                <Lot key={l.cle} lot={l} retirer={retirer} />
              ))}
            </div>
          </Section>
        ) : null}

        {/* LES RÉGLAGES, À PART. Ce qu'on veut toujours avoir et la place qui
            reste se décident de temps en temps ; ils ne doivent pas passer devant
            ce qu'on a, qu'on regarde tous les jours. */}
        <Depliant discret titre="Réglages du stock" detail="Ce que je veux toujours avoir, la place qui reste">
          <div className="st-suite">
            <PlanchersDenrees vue={planchersDenrees} />
            <EnPrendreMoins jeu={jeu} journal={journal} />
            <Planchers vue={planchers} />
            <Section titre="La place qui reste">
              <div className="co-espaces">
                {vue.espaces.map((e) => (
                  <div key={e.espace} className="co-espace">
                    <div className="nom">{e.nom}</div>
                    {e.plafonds.map((p) => (
                      <div key={p.nom} className={`plafond${p.commande ? " commande" : ""}`}>
                        <div className="t">
                          <span>{p.nom}</span>
                          <span>{p.libres} libres</span>
                        </div>
                        <div className="rail">
                          <i style={{ width: `${p.part}%` }} />
                        </div>
                      </div>
                    ))}
                    {e.geste ? <div className="geste">{e.geste}</div> : null}
                  </div>
                ))}
              </div>
            </Section>
          </div>
        </Depliant>
      </div>

      <Annulable fait={fait} onFini={() => setFait(null)} />
    </Corps>
    </Annoncer.Provider>
  );
}

/* ──────────────────────────────────────────────── le plan de la cuisine — T141 */

/**
 * Deux murs vus depuis la porte : les étagères en bois à gauche, en
 * perspective, et le mur de l'évier au fond, à plat.
 *
 * LE DESSIN VIENT DU CATALOGUE (`garde-manger.yaml`, `plan:`), PAS DU CODE.
 * Déplacer un meuble est une ligne de YAML, que `verifier.py` relit : un
 * rangement sous les 44 px d'un doigt, ou qui en chevauche un autre, ne passe
 * pas. Chaque rangement est un vrai bouton — un lecteur d'écran lit son nom, ce
 * qu'il porte et ses signaux.
 */
function Plan({
  vue,
  sel,
  signal,
  choisir,
}: {
  vue: PlanVue;
  sel: string | null;
  signal: Signal | null;
  choisir: (id: string) => void;
}) {
  const { gauche, fond } = vue.murs;
  const meuble = (r: RangementVue) => (
    <button
      key={r.id}
      className={`st-meuble t-${r.teinte}${r.id === sel ? " sel" : ""}${eteint(r, signal) ? " eteint" : ""}`}
      style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
      aria-label={r.aria}
      aria-pressed={r.id === sel}
      onClick={() => choisir(r.id)}
    >
      <span className="court">{r.court}</span>
      <span className="puces" aria-hidden="true">
        {SIGNAUX.filter((x) => r.signaux[x.genre]).map((x) => (
          <span key={x.genre} className={`st-puce ${x.genre}`}>
            {x.puce}
            {r.signaux[x.genre] > 1 ? ` ${r.signaux[x.genre]}` : ""}
          </span>
        ))}
      </span>
    </button>
  );
  const mur = (m: "gauche" | "fond") => [
    ...vue.decor
      .filter((d) => d.mur === m)
      .map((d, i) => (
        <div
          key={`d${i}`}
          className={`st-decor t-${d.teinte}`}
          style={{ left: d.x, top: d.y, width: d.w, height: d.h }}
          aria-hidden="true"
        >
          {d.label}
        </div>
      )),
    ...vue.rangements.filter((r) => r.mur === m).map(meuble),
  ];
  const haut = Math.max(gauche.h, fond.h);
  return (
    <>
      <div
        className="st-plan"
        role="group"
        aria-label="Plan de la cuisine, touchez un rangement"
        style={{ width: gauche.w + fond.w, height: haut + 56 }}
      >
        <div className="st-sol" />
        <div className="st-mur gauche" style={{ width: gauche.w, height: gauche.h }}>
          {mur("gauche")}
        </div>
        <div className="st-mur fond" style={{ left: gauche.w, width: fond.w, height: fond.h }}>
          {mur("fond")}
        </div>
      </div>
      {vue.horsPlan.length ? (
        <div className="st-horsplan">
          {vue.horsPlan.map((r) => (
            <button
              key={r.id}
              className={`btn btn-secondary${r.id === sel ? " on" : ""}`}
              aria-label={r.aria}
              aria-pressed={r.id === sel}
              onClick={() => choisir(r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** L'encart vert du panneau : le conseil de rangement de ce qui est ici. */
function Conseil({ phrases }: { phrases: readonly string[] }) {
  if (!phrases.length) return null;
  return (
    <div className="st-conseil">
      {phrases.map((p) => (
        <p key={p}>{p}</p>
      ))}
    </div>
  );
}

/**
 * Le frigo ou le congélateur, touché sur le plan : les lots du DÉPÔT rangés là.
 *
 * CE N'EST PAS UNE ZONE DU GARDE-MANGER, et le panneau ne fait pas semblant :
 * pas de « Relever » (un lot se constate un par un), mais « Je n'en ai plus »
 * sur chaque lot constaté et, depuis T105, « tout est perdu » pour la porte
 * entière.
 */
function Appareil({
  nom,
  espace,
  vue,
  conseil,
  retirer,
  confirme,
  setConfirme,
  toutPerdre,
  depot,
  produits,
  ajouterIci,
}: {
  ajouterIci: ReactNode;
  nom: string;
  espace: Espace;
  vue: ReturnType<typeof vueDeLInventaire>;
  conseil: readonly string[];
  retirer: (ref: string) => Promise<void>;
  confirme: Espace | null;
  setConfirme: (e: Espace | null) => void;
  toutPerdre: (refs: readonly string[]) => Promise<void>;
  depot: Calcul;
  /** Les denrées achetées qui vivent ici : beurre, œufs, surgelés… */
  produits: readonly HorsReleve[];
}) {
  const ici = vue.lots.filter((l) => l.espace === espace);
  const cat = vue.categories.find((c) => c.espace === espace) ?? null;
  const p = perte(depot.depot, espace);
  return (
    <div className="co-espace st-panneau">
      <div className="nom">{nom}</div>
      {cat?.note ? <Note>{cat.note}</Note> : null}
      <Conseil phrases={conseil} />

      {ici.map((l) => (
        <Lot key={l.cle} lot={l} retirer={retirer} />
      ))}
      {produits.map((h) => (
        <Produit
          key={`${h.id}|${h.de ?? ""}|${h.variete}`}
          h={h}
          zones={ZONES_FROID.filter((z) => z.id !== espace).map((z) => ({ id: z.id, nom: z.label }))}
        />
      ))}
      {!ici.length && !produits.length ? <Vide>Rien ici.</Vide> : null}
      {ajouterIci}

      {/* T105 — UN GESTE PAR RANGEMENT, sous la liste qu'il vide : on voit ce
          qui part avant de le dire parti. */}
      {p ? (
        confirme === p.espace ? (
          <div className="st-gestes">
            <Note>{p.question}</Note>
            <Rangee>
              <Bouton onClick={() => void toutPerdre(p.refs)}>{p.confirmer}</Bouton>
              <Bouton variante="discret" onClick={() => setConfirme(null)}>
                Non
              </Bouton>
            </Rangee>
          </div>
        ) : (
          <Bouton variante="discret" onClick={() => setConfirme(p.espace)}>
            {p.bouton}
          </Bouton>
        )
      ) : null}

    </div>
  );
}

/* ──────────────────────────────────────────────────────────── les planchers */

/**
 * « Ce qu'on veut toujours avoir » — T34 à T38.
 *
 * L'APP PROPOSE, ELLE NE POSE PAS. Sur 48 types congelables, un réglage à la
 * main ne sera jamais fait ; mais poser un plancher d'office ferait réclamer un
 * dîner qu'on n'a peut-être cuisiné deux fois que par hasard. D'où les deux
 * boutons, et le second compte autant que le premier : « non merci » est une
 * DÉCISION qui s'écrit, sinon la proposition revient à chaque ouverture de
 * l'écran et finit par discréditer les autres.
 *
 * LE PLANCHER DE SECOURS EST EN TÊTE ET SANS BOUTON, parce qu'il ne se décide
 * pas : il vient du catalogue et vaut dès le premier jour. Ce n'est pas une
 * hypothèse sur des habitudes, c'est une propriété du foyer — dix-huit places
 * et un soir qui peut s'effondrer.
 */
function Planchers({ vue }: { vue: PlanchersVue | null }) {
  const [ouvert, setOuvert] = useState(false);
  if (!vue) return null;
  return (
    // LE BOUTON EST NOMMÉ PAR SON RANGEMENT, parce qu'il y en a deux : « En
    // ajouter » tout court ne dit pas lequel à qui n'entend que le bouton (T89).
    <Section
      titre="Plats d’avance au congélateur"
      geste={
        <Bouton
          variante="discret"
          nom="en ajouter un au congélateur"
          onClick={() => setOuvert(true)}
        >
          En ajouter
        </Bouton>
      }
    >
      <div className="co-espace">
        <div className="nom">Pour les soirs sans temps</div>
        <Note>{vue.secours}</Note>
        {vue.sous ? (
          <div className="geste">En dessous du minimum : « Repas » met en avant les plats qui le refont.</div>
        ) : null}
        {/* T38 — ce qui prend la place se NOMME. « Ça ne paie plus rien » sans
            raison est un silence, pas une explication. */}
        {vue.plein ? <div className="geste">{vue.plein}</div> : null}
      </div>

      {vue.poses.map((p) => (
        // LE « − » S'ARRÊTE À UN : retirer un plancher ici, c'est refuser
        // (`niveau: null`), et un bouton de réglage n'a pas à le décider.
        <Suivi
          key={p.type}
          nom={p.nom}
          detail={`${p.population === "apport" ? "de quoi accélérer un soir" : "un dîner d’avance"}${p.plats.length ? ` · se recharge en cuisinant ${p.plats.join(", ")}` : ""}`}
          a={p.a}
          niveau={p.niveau}
          etat={p.sous ? "à refaire" : "ok"}
          sous={p.sous}
          moins={baisserPlancher(p.niveau)}
          regler={(n) => void poserPlancher(base, p.type, n)}
          arreter={() => void poserPlancher(base, p.type, null)}
        />
      ))}

      {vue.propositions.map((p) => (
        <div key={p.type} className="co-lot">
          <span className="corps">
            <div className="nom">{p.nom}</div>
            <div className="ou">
              cuisiné {p.cuissons} fois
              {p.plats.length ? ` · ${p.plats.join(", ")}` : ""}
            </div>
            <Rangee>
              <Bouton onClick={() => void poserPlancher(base, p.type, p.niveau)}>En garder {p.niveau}</Bouton>
              <Bouton variante="discret" onClick={() => void poserPlancher(base, p.type, null)}>
                Non merci
              </Bouton>
            </Rangee>
          </span>
        </div>
      ))}

      {/* CE QUI N'EST PAS DANS LA LISTE NE VA PAS AU CONGÉLATEUR : un plancher
          compte des portions au tiroir. */}
      {ouvert ? (
        <SurQuoi
          titre="À garder au congélo"
          lignes={vue.libres.map((p) => ({
            cle: p.type,
            nom: p.nom,
            detail: `${p.a} en stock · ${p.refuse ? "déjà écarté · " : ""}${p.population === "apport" ? "de quoi accélérer un soir" : "un dîner d’avance"}${p.plats.length ? ` · ${p.plats.join(", ")}` : ""}`,
          }))}
          suivre={(type) => poserPlancher(base, type, 1)}
          onFerme={() => setOuvert(false)}
        />
      ) : null}
    </Section>
  );
}

/**
 * T230 — LES DENRÉES RACHETÉES « EN MOINS », ET LE GESTE POUR REVENIR AU `jusqua`.
 * La décision s'est prise au cockpit ; se défait ici, sur la ligne de la
 * denrée. Rien à montrer, rien à dire : la section n'existe qu'avec un réglage.
 */
function EnPrendreMoins({ jeu, journal }: { jeu: Jeu; journal: Evenement[] | undefined }) {
  const reglages = useMoins();
  if (!reglages?.actifs.size || !journal) return null;
  return (
    <Section titre="Rachetées en moins">
      {[...reglages.actifs].sort().map((ingredient) => (
        <div key={ingredient} className="co-lot">
          <span className="corps">
            <div className="nom">{nomDeLaDenree(ingredient)}</div>
            <div className="ou">Les courses visent le minimum.</div>
          </span>
          <Bouton
            onClick={() => void refuserMoins(base, ingredient, reponsesDe(jeu.catalogue, journal, ingredient))}
          >
            Racheter comme avant
          </Bouton>
        </div>
      ))}
    </Section>
  );
}

/**
 * « En ajouter » : choisir ce qu'on veut suivre.
 *
 * T238 — UNE FEUILLE, PAS UNE LISTE SOUS LA LISTE. Elle s'ouvrait après tout ce
 * qui est déjà suivi : avec quarante essentiels, plusieurs écrans plus bas, et le
 * bouton semblait ne rien faire.
 */
function SurQuoi({
  titre,
  lignes,
  suivre,
  note,
  onFerme,
}: {
  titre: string;
  lignes: readonly { cle: string; nom: string; detail: string }[];
  suivre: (cle: string) => Promise<void>;
  note?: string;
  onFerme: () => void;
}) {
  const [cherche, setCherche] = useState("");
  const [ajoute, setAjoute] = useState<string | null>(null);
  const vues = lignes.filter((l) => correspond([l.nom], cherche));
  return (
    <Feuille titre={titre} onFerme={onFerme}>
      <Pile>
        <Recherche nom="chercher quoi suivre" invite="Chercher…" valeur={cherche} onChange={setCherche} />
        <div role="status">{ajoute ? <Note>{ajoute} : suivi, à en garder 1.</Note> : null}</div>
        <div>
          {vues.map((l) => (
            <div key={l.cle} className="co-lot">
              <span className="corps">
                <div className="nom">{l.nom}</div>
                <div className="ou">{l.detail}</div>
              </span>
              <Bouton
                onClick={() => {
                  setAjoute(l.nom);
                  void suivre(l.cle);
                }}
              >
                En garder 1
              </Bouton>
            </div>
          ))}
        </div>
        {vues.length ? null : <Vide>{cherche ? "Rien de tel, ou c’est déjà suivi." : "Tout est déjà suivi."}</Vide>}
        {note ? <Note>{note}</Note> : null}
      </Pile>
    </Feuille>
  );
}

/** Une chose qu'on veut toujours avoir : combien il y en a, combien on en veut. */
function Suivi({
  nom,
  detail,
  a,
  niveau,
  etat,
  sous,
  moins,
  regler,
  arreter,
}: {
  nom: string;
  detail: string;
  a: number;
  niveau: number;
  etat: string;
  sous: boolean;
  /** Le niveau d'un cran plus bas : chaque rangement a sa règle. */
  moins: number;
  regler: (n: number) => void;
  arreter: () => void;
}) {
  return (
    <div className="co-lot">
      <span className="corps">
        <div className="nom">{nom}</div>
        {detail ? <div className="ou">{detail}</div> : null}
        <Rangee>
          {/* LE NIVEAU SE RÈGLE DEVANT LE TIROIR : « deux, finalement » se pense
              le soir où la dernière portion part. */}
          <Compteur
            nom={`combien en garder : ${nom}`}
            valeur={niveau}
            onChange={(n) => regler(n < niveau ? moins : n)}
          />
          <Bouton variante="discret" onClick={arreter}>
            Ne plus suivre
          </Bouton>
        </Rangee>
      </span>
      <span>
        <div className="q">
          {a} / {niveau}
        </div>
        <div className={`src ${sous ? "estime" : ""}`}>{etat}</div>
      </span>
    </div>
  );
}

/**
 * Le garde-manger — ce qui ne se lit pas rangement par rangement.
 *
 * T141 : LES ZONES ONT QUITTÉ CETTE SECTION POUR LE PLAN. Restent ici les
 * lectures transversales — ce qu'il en reste en une phrase, ce qui se mange en
 * premier, ce qui est mal rangé, ce qu'on veut toujours avoir —, parce qu'elles
 * traversent les placards et qu'aucun meuble ne les porte seul.
 *
 * LES ALERTES NE PARLENT PAS DE DONNÉES. Tout le reste de cet écran décrit un
 * état ; ces lignes-là demandent d'aller déplacer un sachet. Le plan les montre
 * déjà en ↔ ; la liste reste, parce qu'elle dit QUOI déplacer d'un seul regard.
 */
function GardeManger({
  vue,
  placard,
}: {
  vue: ReturnType<typeof vueDeLInventaire>["gardeManger"];
  placard: Rejeu | null;
}) {
  if (!vue.zones.length) return null;
  const presse = vue.aSauver.filter((s) => s.urgence === "haute");
  const ouverts = vue.aSauver.filter((s) => s.urgence !== "haute");
  return (
    <>
      {/* DEUX LISTES, DEUX GESTES, ET IL NE FAUT PAS LES CONFONDRE. « À
          déplacer » dit de ranger autrement — un sachet à mettre ailleurs.
          « À manger en premier » dit de cuisiner. Le même oignon peut être dans
          les deux, et ce n'est pas une redite : il est mal rangé ET il court. */}
      {/* CE QUI PRESSE, EN ENTIER ; CE QUI EST SEULEMENT OUVERT, EN UNE LIGNE.
          Neuf paquets de pâtes entamés listés comme neuf urgences noyaient la
          seule ligne qui comptait vraiment. */}
      {presse.length ? (
        <Section titre="À finir en premier">
          <div>
            {presse.map((s) => (
              <ASauver key={s.cle} s={s} placard={placard} />
            ))}
          </div>
        </Section>
      ) : null}
      {ouverts.length ? (
        <div className="st-ouverts">
          <Depliant titre={`${ouverts.length} paquets ouverts`} detail={ouverts.map((s) => s.nom).join(", ")}>
            {ouverts.map((s) => (
              <ASauver key={s.cle} s={s} placard={placard} />
            ))}
          </Depliant>
        </div>
      ) : null}

      {/* UNE ALERTE PAR LIGNE, PARCE QU'UNE ALERTE EST UN GESTE. Enfilées avec
          des points médians elles formaient un pavé de sept lignes qu'on ne lit
          pas — et une liste qu'on ne lit pas vaut une liste vide. */}
      {vue.alertes.length ? (
        <Section titre="À déplacer">
          <ul className="st-alertes">
            {vue.alertes.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

/** Une denrée achetée hors relevé — voir `horsDuReleve`. */
function Produit({ h, zones }: { h: HorsReleve; zones?: readonly { id: string; nom: string }[] }) {
  // T187 — CE QUI PRESSE SE VOIT : la viande et le poisson frais ont deux
  // jours devant eux, et c'est la ligne qui doit le dire, pas la mémoire.
  const presse = h.limite !== null && h.limite.jours <= 1;
  return (
    <Ligne
      nom={h.nom}
      quantite={h.quantite}
      detail={
        <>
          {h.variete ? <span className="ou">{h.variete}</span> : null}
          {h.limite ? <span className={`ou${presse ? " st-presse" : ""}`}>{phraseDeLimite(h.limite)}</span> : null}
        </>
      }
      precis={h}
      {...(presse ? { etat: "pressé" } : {})}
      ingredient={h.id}
      unites={h.unites}
      pieces={h.pieces}
      zone={null}
      {...(zones ? { bouger: { de: h.de, zones } } : {})}
      {...(h.congelable ? { congeler: h.de, vite: presse } : {})}
    />
  );
}

function Produits({
  titre,
  liste,
  zones,
}: {
  titre: string;
  liste: readonly HorsReleve[];
  /** T180 — présent, chaque ligne peut se ranger dans une de ces zones. */
  zones?: readonly { id: string; nom: string }[];
}) {
  if (!liste.length) return null;
  return (
    <Section titre={titre}>
      <div>
        {liste.map((h) => (
          <Produit key={`${h.id}|${h.de ?? ""}|${h.variete}`} h={h} {...(zones ? { zones } : {})} />
        ))}
      </div>
    </Section>
  );
}

/** Une denrée qui se perd : où elle est, comment la garder si elle presse. */
function ASauver({ s, placard }: { s: ReturnType<typeof vueDeLInventaire>["gardeManger"]["aSauver"][number]; placard: Rejeu | null }) {
  const presse = s.urgence === "haute";
  const unites = placard?.parIngredient.get(s.id)?.unites ?? 0;
  return (
    <Ligne
      nom={s.nom}
      detail={
        <>
          <span className="ou">
            {presse ? `${s.raison} · ` : ""}
            {s.ou}
          </span>
          {s.conserver && presse ? <span className="ou">ou&nbsp;: {s.conserver}</span> : null}
        </>
      }
      {...(presse ? { etat: "pressé" } : {})}
      {...(unites ? { quantite: String(unites) } : {})}
      ingredient={s.id}
      unites={unites}
      zone={null}
    />
  );
}

/**
 * « Ce qu'on veut toujours avoir » — côté placard, T39 à T46.
 *
 * ICI L'APP NE PROPOSE RIEN, ET C'EST LA DIFFÉRENCE AVEC LE CONGÉLATEUR. Là-bas
 * le journal des cuissons sait dire qu'un type est sorti deux fois d'une
 * casserole, donc l'app peut ouvrir la bouche la première. Ici la seule chose
 * qu'elle sache est combien il en reste — ce qui ne dit rien de combien on en
 * VEUT. Proposer « en garder 1 » sur les 41 denrées comptables reviendrait à
 * inventer 41 habitudes, et T37 a tranché la question dans l'autre sens : un
 * plancher est une hypothèse, elle se pose sur quelque chose. T45 rouvrira le
 * dossier, avec la seule mesure qui le permette — ce qui se consomme entre deux
 * grosses courses.
 *
 * D'OÙ UN SEUL GESTE, ET IL EST À L'ENVERS DU RESTE DE L'ÉCRAN : partout
 * ailleurs on constate, ici on décide. Le bouton est donc discret et la liste
 * des candidats fermée par défaut — un placard de 41 lignes ouvertes en
 * permanence noierait le relevé, qui est le vrai sujet de la section.
 */
function PlanchersDenrees({ vue }: { vue: PlanchersDenreesVue | null }) {
  const [ouvert, setOuvert] = useState(false);
  if (!vue) return null;
  const duFond = vue.libres.filter((p) => p.minimumDuFond);

  return (
    // PAS LE MÊME TITRE QUE LA SECTION DU CONGÉLATEUR : ce sont deux mécanismes —
    // l'un pousse un plat, l'autre une ligne de courses (T41).
    <Section
      titre="À toujours avoir au placard"
      geste={
        <Bouton
          variante="discret"
          nom="en ajouter un au placard"
          onClick={() => setOuvert(true)}
        >
          En ajouter
        </Bouton>
      }
    >
      {vue.poses.length === 0 && !ouvert && !duFond.length ? (
        <Note>Rien de suivi. Une denrée suivie revient toute seule dans les courses quand il en manque.</Note>
      ) : null}

      {/* T158 — LE FOND DE ROULEMENT SE PREND D'UN DOIGT. Ses minimums
          (`fond.yaml`) restent une proposition — on les règle ensuite ligne à
          ligne — mais trente-huit gestes pour la valider, c'était ne jamais la
          valider : le placard du foyer est resté sans plancher. */}
      {duFond.length ? (
        <div className="co-espace st-fond">
          <div className="nom">
            {vue.poses.length ? "Des essentiels ne sont pas encore suivis" : "Les essentiels du placard"}
          </div>
          <Note>
            {duFond.slice(0, 4).map((p) => `${p.nom} ×${p.minimumDuFond}`).join(", ")}
            {duFond.length > 4 ? ` et ${duFond.length - 4} autres` : ""}. Ils reviendront dans les courses quand il en
            manque.
          </Note>
          <Bouton
            variante="primaire"
            onClick={() =>
              void poserPlanchersDenrees(
                base,
                duFond.map((p) => ({ ingredient: p.ingredient, niveau: p.minimumDuFond ?? 1 })),
              )
            }
          >
            {vue.poses.length ? `Suivre les ${duFond.length} qui manquent` : `Suivre ces ${duFond.length} essentiels`}
          </Bouton>
        </div>
      ) : null}

      {vue.poses.map((p) => (
        <Suivi
          key={p.ingredient}
          nom={p.nom}
          detail={p.usage ?? ""}
          a={p.a}
          niveau={p.niveau}
          etat={p.sous ? "à racheter" : "ok"}
          sous={p.sous}
          moins={p.niveau - 1}
          regler={(n) => void poserPlancherDenree(base, p.ingredient, n)}
          arreter={() => void retirerPlancherDenree(base, p.ingredient)}
        />
      ))}

      {vue.manquent ? <div className="geste">{vue.manquent}</div> : null}

      {ouvert ? (
        // T46 — CE QUI EST INTERDIT SE NOMME. Un placard où quatre denrées
        // n'offrent pas le bouton, sans un mot, ressemble à une panne ; et la
        // raison est la partie intéressante, puisqu'elle vient de ce que l'app
        // peut honnêtement savoir.
        <SurQuoi
          titre="À garder au placard"
          lignes={vue.libres.map((p) => ({
            cle: p.ingredient,
            nom: p.nom,
            detail: `${p.usage === "apero" ? "pour l’apéro · " : ""}${p.a} en stock`,
          }))}
          suivre={(id) => poserPlancherDenree(base, id, 1)}
          onFerme={() => setOuvert(false)}
          {...(vue.ecartes ? { note: `Ne se suivent pas (l’app ne sait pas les compter) : ${vue.ecartes}.` } : {})}
        />
      ) : null}
    </Section>
  );
}

/* ─────────────────────────────────────────────────────────── une zone, relevée */


/**
 * Une zone du garde-manger, avec son relevé.
 *
 * LA ZONE EST LA CLÔTURE, donc il n'y a pas de bouton « terminé » à part :
 * valider le relevé d'une zone déclare du même geste ce qu'elle contient ET que
 * tout le reste n'y est plus. C'est le seul geste capable de dire « il n'y en a
 * plus » sans énumérer les absents.
 */
function Zone({
  z,
  placard,
  dedans,
  ajouterIci,
  poids,
  connus,
  conseil,
  toutes,
}: {
  z: ZoneVue;
  /** T180 — les zones où l'on peut déplacer une ligne. */
  toutes: readonly { id: string; nom: string }[];
  placard: Rejeu | null;
  /** Ce qui reste DANS cette zone, une ligne par ingrédient et par sorte —
   *  `null` tant que le journal n'a pas répondu. Voir `LigneZone`. */
  dedans: readonly LigneZone[] | null;
  ajouterIci: ReactNode;
  /** Le poids de ce qui y reste, pas celui du relevé. */
  poids: string;
  /** Ce que l'éditeur peut ajouter (T139). */
  connus: readonly { id: string; nom: string }[];
  /** L'encart vert : comment ranger ce qui est ici (T141). */
  conseil: readonly string[];
}) {
  const annoncer = useContext(Annoncer);
  const [releve, setReleve] = useState<Map<string, number> | null>(null);
  const [cherche, setCherche] = useState("");

  // LES LIGNES DE L'ÉDITEUR — T224 : ce que le relevé nomme ici (pour pouvoir y
  // remettre ce qui revient) et ce qui y est, chaque sorte une seule fois.
  const cleDe = (ingredient: string, variete: string) => `${ingredient}|${variete}`;
  const [extras, setExtras] = useState<string[]>([]);
  const editables = new Map<string, { ingredient: string; variete: string; nom: string }>();
  for (const d of [...z.denrees, ...(dedans ?? []), ...extras.map((id) => ({ ingredient: id, variete: "", nom: nomDeLaDenree(id) }))])
    if (!editables.has(cleDe(d.ingredient, d.variete)))
      editables.set(cleDe(d.ingredient, d.variete), { ingredient: d.ingredient, variete: d.variete, nom: d.nom });

  const ouvrir = () => {
    setExtras([]);
    setCherche("");
    setReleve(new Map((dedans ?? []).map((l): [string, number] => [cleDe(l.ingredient, l.variete), l.unites])));
  };

  const ajouter = (id: string) => {
    if (!releve) return;
    const cle = cleDe(id, "");
    if (!editables.has(cle)) setExtras([...extras, id]);
    setReleve(new Map(releve).set(cle, Math.max(1, releve.get(cle) ?? 0)));
    setCherche("");
  };
  // T181 — la même recherche que « + Ajouter », mot à mot.
  const { exacts, proches } = chercherIngredient(connus, cherche, 6);
  const trouves = cherche.trim().length < 2 ? [] : [...exacts, ...proches];

  const valider = async () => {
    if (!releve) return;
    // LES ZÉROS PARTENT AVEC LES AUTRES : c'est le relevé complet de la zone,
    // et « plus d'étoiles » se dit même quand il reste des spaghetti.
    const id = await releverZone(
      base,
      z.id,
      [...editables].map(([cle, { ingredient, variete }]) => ({ ingredient, variete, unites: releve.get(cle) ?? 0 })),
    );
    setReleve(null);
    annoncer({ texte: `${z.nom} : recompté`, annuler: () => annulerEvenement(base, id) });
  };

  return (
    <div className="co-espace st-panneau">
      <div className="nom">{z.nom}</div>
      {/* L'AMBIANCE ET LE POIDS, SANS LES COTES : les centimètres de l'étagère
          servent au plan, pas à la main qui range (T222). */}
      {z.ambiance || poids ? <Note>{[z.ambiance, poids].filter(Boolean).join(" · ")}</Note> : null}
      <Conseil phrases={conseil} />

      {releve ? (
        <>
          {[...editables].map(([cle, d]) => (
            <div key={cle} className="co-lot">
              <span className="corps">
                <div className="nom">{d.nom}</div>
                {d.variete ? <div className="ou">{d.variete}</div> : null}
              </span>
              <Compteur
                nom={`combien : ${nomEtSorte(d.nom, d.variete)}`}
                valeur={releve.get(cle) ?? 0}
                onChange={(n) => setReleve(new Map(releve).set(cle, n))}
              />
            </div>
          ))}
          {/* T139 — CE QUE LE RELEVÉ DU 26/08 NE CONNAÎT PAS. On choisit dans
              le catalogue, jamais en texte libre : un id qu'aucune recette ne
              lit ne retirerait aucune ligne de courses. */}
          <Recherche
            nom={`ajouter une denrée à ${z.nom}`}
            invite="Ajouter une denrée…"
            valeur={cherche}
            onChange={setCherche}
          />
          {trouves.length ? (
            <Rangee>
              {trouves.map((c) => (
                <Bouton key={c.id} onClick={() => ajouter(c.id)}>
                  + {c.nom}
                </Bouton>
              ))}
            </Rangee>
          ) : null}
          <div className="st-gestes">
            <Bouton variante="primaire" large onClick={() => void valider()}>
              Valider — ce qui est à 0 n’y est plus
            </Bouton>
            <Bouton variante="discret" large onClick={() => setReleve(null)}>
              Annuler
            </Bouton>
          </div>
        </>
      ) : !dedans ? null : dedans.length ? (
        // CE QUI RESTE ICI, ET RIEN D'AUTRE — T107, T224.
        dedans.map((l) => {
          const e = placard?.parIngredient.get(l.ingredient) ?? null;
          return (
            <Ligne
              key={cleDe(l.ingredient, l.variete)}
              nom={l.nom}
              quantite={l.quantite}
              detail={
                <>
                  {l.variete ? <span className="ou">{l.variete}</span> : null}
                  {l.aPreciser ? <span className="ou">sorte à préciser</span> : null}
                  {l.alerte ? <span className="ou">⚠ {l.alerte}</span> : null}
                  {/* T142 — on finit ce qu'on a, on ne le rachète pas. */}
                  {l.industriel ? <span className="ou industriel">{PHRASE_INDUSTRIEL}</span> : null}
                </>
              }
              {...(e && e.confiance !== "sur" ? { etat: "à vérifier" } : {})}
              ingredient={e?.ingredient ?? l.ingredient}
              unites={l.unites}
              zone={l.zone}
              pieces={l.pieces}
              precis={{ ...l, de: z.id }}
              bouger={{ de: z.id, zones: toutes }}
            />
          );
        })
      ) : (
        <Note>Rien de relevé ici.</Note>
      )}
      {/* SOUS LA LISTE QU'IL RECOMPTE, comme « Tout jeter » au frigo. */}
      {releve ? null : (
        <Rangee>
          {ajouterIci}
          <Bouton variante="discret" onClick={ouvrir}>
            Tout recompter
          </Bouton>
        </Rangee>
      )}
    </div>
  );
}

/**
 * Une denrée du stock, sur UNE ligne — T222.
 *
 * TROIS BOUTONS SOUS CHAQUE NOM FAISAIENT DEUX ÉCRANS D'UNE ÉTAGÈRE DE SEPT
 * LIGNES. Il en reste un, celui qu'on fait debout devant le placard : « Fini »
 * — ou « Ranger » tant que la course n'a pas de place, ou « Congeler » quand la
 * viande n'a plus qu'un jour. Toucher la ligne ouvre le reste : le compte,
 * déplacer.
 *
 * CHAQUE GESTE ÉCRIT UN ÉVÉNEMENT, ET UN SEUL (T139) : les autres denrées de la
 * zone ne bougent pas, et « Annuler » n'a qu'à retirer celui-là.
 */
function Ligne({
  nom,
  detail,
  quantite,
  etat,
  ingredient,
  unites,
  zone,
  pieces = null,
  bouger,
  congeler,
  vite = false,
  precis,
}: {
  nom: string;
  detail?: ReactNode;
  quantite?: string;
  /** Un mot sous la quantité, quand il y a quelque chose à dire. */
  etat?: string;
  ingredient: string;
  unites: number;
  zone: string | null;
  /** T182 — présent, le compte se fait en pièces (des œufs), pas en boîtes. */
  pieces?: number | null;
  /** T180 — d'où la ligne se déplace (`null` : « à ranger »), et vers quoi. */
  bouger?: { de: string | null; zones: readonly { id: string; nom: string }[] };
  /** T187 — d'où elle part vers le congélateur ; absent, elle n'y va pas. */
  congeler?: string | null;
  /** Congeler presse : le bouton passe devant « Fini ». */
  vite?: boolean;
  /** T224 — la ligne d'UNE sorte, et où elle est. Absent, la ligne parle de
   *  l'ingrédient entier : ses gestes portent sur toutes les sortes. */
  precis?: { variete: string; mot: string | undefined; parUnite: Quantite | null; de: string | null };
}) {
  const annoncer = useContext(Annoncer);
  const variete = precis?.variete;
  const dit = nomEtSorte(nom, variete ?? "");
  const [precise, setPrecise] = useState(false);
  const auPoids = precis?.mot === "";
  const depart = pieces ?? unites;
  // Le compte en cours, ou combien on déplace ; un seul des deux est ouvert.
  const [n, setN] = useState<number | null>(null);
  const [vers, setVers] = useState<number | null>(null);

  const faire = async (texte: string, ecriture: Promise<number>) => {
    const id = await ecriture;
    setN(null);
    setVers(null);
    annoncer({ texte, annuler: () => annulerEvenement(base, id) });
  };
  const finir = () => void faire(`${dit} : il n’y en a plus`, corrigerLigne(base, ingredient, 0, zone, variete));
  const compter = (v: number) => {
    if (v === 0) return finir();
    if (v === depart) return setN(null);
    void faire(
      `${dit} : ${v} au lieu de ${depart}`,
      (pieces === null ? corrigerLigne : corrigerPieces)(base, ingredient, v, zone, variete),
    );
  };

  const aRanger = bouger?.de === null;
  const verbe = aRanger ? "Ranger" : "Déplacer";
  const fini = (
    <Bouton variante="discret" nom={`je n’en ai plus : ${dit}`} onClick={finir}>
      Fini
    </Bouton>
  );
  const deplacement = bouger ? (
    <Bouton
      variante={aRanger ? "secondaire" : "discret"}
      nom={`${verbe.toLowerCase()} : ${dit}`}
      onClick={() => {
        setN(null);
        setVers(Math.max(1, unites));
      }}
    >
      {verbe}
    </Bouton>
  ) : null;
  const auFroid =
    congeler !== undefined ? (
      <Bouton
        variante={vite ? "secondaire" : "discret"}
        nom={`congeler : ${dit}`}
        onClick={() => void faire(`${dit} au congélateur`, deplacer(base, ingredient, congeler, CONGELO, null, variete))}
      >
        Congeler
      </Bouton>
    ) : null;
  const devant = aRanger ? "ranger" : vite && auFroid ? "congeler" : "fini";

  return (
    <div className="co-lot st-ligne">
      <div className="tete">
        <button
          className="ouvre"
          aria-expanded={n !== null}
          aria-label={`corriger : ${dit}${quantite ? `, ${quantite}` : ""}`}
          onClick={() => {
            setVers(null);
            setN(n === null ? depart : null);
          }}
        >
          <span className="corps">
            <span className="nom">{nom}</span>
            {detail}
          </span>
          <span>
            {quantite ? <span className="q">{quantite}</span> : null}
            {etat ? <span className="src estime">{etat}</span> : null}
          </span>
        </button>
        {devant === "ranger" ? deplacement : devant === "congeler" ? auFroid : fini}
      </div>
      {bouger && vers !== null ? (
        <Bouger
          nom={dit}
          verbe={verbe}
          n={vers}
          max={unites}
          setN={setVers}
          zones={bouger.zones.filter((z) => z.id !== bouger.de)}
          aller={(z) =>
            // Tout ce qui est là, et pas « n unités » : ce qui part doit être
            // exactement ce que la ligne montrait, entamé compris.
            void faire(
              `${dit} → ${z.nom}`,
              deplacer(base, ingredient, bouger.de, z.id, vers >= unites ? null : vers, variete),
            )
          }
          annuler={() => setVers(null)}
        />
      ) : n !== null ? (
        <div className="st-gestes">
          <Rangee>
            {/* AU POIDS, il n'y a pas de paquets à compter : « Préciser » pèse. */}
            {auPoids ? null : (
              <>
                <Compteur nom={`combien : ${dit}`} valeur={n} onChange={setN} />
                <Bouton onClick={() => compter(n)}>OK</Bouton>
              </>
            )}
            {precis ? (
              <Bouton variante="discret" nom={`préciser : ${dit}`} onClick={() => setPrecise(true)}>
                {auPoids ? "Repeser" : "Sorte, unité"}
              </Bouton>
            ) : null}
            {devant === "ranger" ? null : deplacement}
            {devant === "congeler" ? null : auFroid}
            {devant === "fini" ? null : fini}
          </Rangee>
        </div>
      ) : null}
      {precis && precise ? (
        <Preciser
          nom={nom}
          ingredient={ingredient}
          precis={precis}
          n={unites}
          pieces={pieces}
          onFerme={() => setPrecise(false)}
          onPrecise={(devient) => {
            setPrecise(false);
            void faire(
              `${nomEtSorte(nom, devient.variete)} : c’est noté`,
              preciser(base, { ingredient, de: precis.de, variete: precis.variete }, devient),
            );
          }}
        />
      ) : null}
    </div>
  );
}

/** Dire mieux ce qu'on a — T224 : la sorte, l'emballage, son contenu. */
function Preciser({
  nom,
  ingredient,
  precis,
  n,
  pieces,
  onFerme,
  onPrecise,
}: {
  nom: string;
  ingredient: string;
  precis: { variete: string; mot: string | undefined; parUnite: Quantite | null };
  n: number;
  pieces: number | null;
  onFerme: () => void;
  onPrecise: (devient: { variete: string; mot?: string; parUnite?: Quantite | null; unites?: number }) => void;
}) {
  const { catalogue } = useCatalogue();
  const journal = useJournal();
  const s = useSaisie(catalogue ?? null, journal, ingredient, precis);
  // UN PACK QUI DEVIENT DES POTS SE RECOMPTE : on part de ce que l'app en sait.
  const [compte, setCompte] = useState<number | null>(null);
  const change = s.saisie.mot !== precis.mot || s.saisie.contenu !== contenuDit(precis.mot === undefined ? null : precis.parUnite);
  const recompter = s.alUnite && (change || precis.mot === undefined);
  const total = compte ?? pieces ?? n * s.usuel.parAchat;
  return (
    <Feuille titre={nom} nom={`préciser : ${nom}`} onFerme={onFerme}>
      <Pile espace="m">
      {catalogue && journal ? (
        <SorteEtUnite catalogue={catalogue} journal={journal} id={ingredient} s={s} n={recompter ? total : n} contenuDepart={precis.parUnite} />
      ) : null}
      {recompter ? <Compteur nom="combien en tout" grand min={1} valeur={total} onChange={setCompte} /> : null}
      <Bouton
        variante="primaire"
        large
        inactif={!s.pret}
        onClick={() => {
          const { variete, mot, parUnite } = s.compte();
          onPrecise({
            variete,
            // Rien n'a bougé dans l'unité : seule la sorte s'écrit.
            ...(mot === undefined || (!change && !recompter)
              ? {}
              : { mot, parUnite, ...(recompter ? { unites: total } : s.poids ? { unites: 1 } : {}) }),
          });
        }}
      >
        Enregistrer
      </Bouton>
      </Pile>
    </Feuille>
  );
}

/**
 * Le stock en texte — T224 : la feuille de partage du téléphone, sinon la copie.
 * Rien ne part sans qu'on ait choisi où.
 */
function Partager({ texte }: { texte: string }) {
  const [etat, setEtat] = useState<"copie" | "echec" | null>(null);
  const partager = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: "Mon stock", text: texte });
      await navigator.clipboard.writeText(texte);
      setEtat("copie");
    } catch (e) {
      // La feuille refermée sans choisir n'est pas une panne.
      if ((e as Error)?.name !== "AbortError") setEtat("echec");
    }
  };
  return (
    <>
      <Bouton variante="discret" onClick={() => void partager()}>
        Partager mon stock avec Claude
      </Bouton>
      {etat === "copie" ? (
        <div role="status">
          <Note>Copié. Il reste à le coller dans la conversation.</Note>
        </div>
      ) : null}
      {etat === "echec" ? (
        <TexteACopier nom="mon stock" texte={texte} />
      ) : null}
    </>
  );
}

/**
 * Ranger ou déplacer une ligne — T180 : combien (quand il y en a plusieurs),
 * puis où. Toucher la zone suffit : c'est le geste qui valide.
 */
function Bouger({
  nom,
  verbe,
  n,
  max,
  setN,
  zones,
  aller,
  annuler,
}: {
  nom: string;
  verbe: string;
  n: number;
  max: number;
  setN: (n: number) => void;
  zones: readonly { id: string; nom: string }[];
  aller: (zone: { id: string; nom: string }) => void;
  annuler: () => void;
}) {
  return (
    <div className="st-gestes" role="group" aria-label={`${verbe.toLowerCase()} : ${nom}`}>
      {max > 1 ? (
        <Rangee>
          <Compteur nom="combien" valeur={n} min={1} max={max} onChange={setN} />
          <Note>sur {max}</Note>
        </Rangee>
      ) : null}
      <Note>{verbe === "Ranger" ? "Rangé où ?" : "Vers où ?"}</Note>
      <Rangee>
        {zones.map((z) => (
          <Bouton key={z.id} onClick={() => aller(z)}>
            {z.nom}
          </Bouton>
        ))}
      </Rangee>
      <Rangee>
        <Bouton variante="discret" onClick={annuler}>
          Annuler
        </Bouton>
      </Rangee>
    </div>
  );
}

function Lot({ lot, retirer }: { lot: LotVue; retirer: (ref: string) => Promise<void> }) {
  const ref = lot.ref;
  return (
    <div className={`co-lot${lot.epuise ? " mange" : ""}`}>
      <span className="icone">
        <Icone nom={iconeEspace(lot.espace)} />
      </span>
      <span className="corps">
        <div className="nom">{lot.nom}</div>
        <div className="ou">{lot.ou}</div>
        {/* L'HORLOGE NE PARLE QUE QUAND ELLE A QUELQUE CHOSE À DIRE, c'est-à-dire
            sur un lot congelé au-delà de son forfait. Il reste servi — son mode
            d'échec est la qualité et non la sécurité — donc la phrase informe :
            elle ne barre pas la ligne et n'offre aucun geste. Le reste de frigo
            périmé parle à droite, à la place de la marque (T103). */}
        {lot.horloge ? <div className="ou">{lot.horloge}</div> : null}
      </span>
      <span>
        <div className="q">{lot.quantite}</div>
        {/* LES DEUX MOTS DE L'AXE — T57. Sous la fiabilité, parce que ce sont
            deux lectures du même lot et qu'elles se répondent : « compté » dit
            ce que l'app SAIT, « urgent » dit où le lot EN EST. Rien ne s'affiche
            tant que le lot va bien, et c'est le cas de la plupart : un mot
            permanent ne se remarque plus le jour où il change. */}
        {lot.perime ? (
          // À LA PLACE DE LA MARQUE, PAS EN PLUS : les deux répondent « où en
          // est-il », et un lot passé n'est plus sur l'axe. Sans la couleur
          // d'« urgent » — ce n'est pas à manger vite, c'est à ne pas manger.
          <div className="src">{PERIME}</div>
        ) : lot.marque ? (
          <div className={`src ${lot.marque === "urgent" ? "estime" : ""}`}>{lot.marque}</div>
        ) : null}
      </span>
      {ref ? (
        <Bouton variante="discret" onClick={() => void retirer(ref)}>
          Fini
        </Bouton>
      ) : null}
    </div>
  );
}
