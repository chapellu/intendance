// Les cartes de l'écran « Claude » — T216, T228. Une par sorte de proposition.
//
// UN DOIGT, ET C'EST ÉCRIT. Chaque carte dit d'abord ce qui changera (« œufs :
// 12 œufs → 3 œufs »), d'après les plans de `claude.vue.ts` ; le bouton exécute
// ce plan-là. Quand rien ne peut s'écrire, elle dit pourquoi, et « C'est noté »
// la range.

import { useState, type ReactNode } from "react";
import {
  accepterALaListe,
  accepterAchats,
  accepterCuisson,
  accepterMenu,
  accepterPasCeMidi,
  accepterPlusDe,
  accepterSansRecette,
  accepterRestesFinis,
  accepterStock,
  noterFait,
  refuser,
} from "../db/boite";
import { annulerEvenement } from "../db/journal";
import { base, type LotStock } from "../db/schema";
import { REPAS_DIT, ditLe, jourDit, titreDe, type ArticlePropose, type Proposition } from "../model/boite";
import type { Calcul } from "../model/calcul";
import type { Jeu } from "../model/jeu";
import type { Evenement, Rejeu } from "../model/journal";
import { chemin } from "../nav/routes";
import { Bouton, Choix, LienBouton, Note, Pile, Puce, Recherche, Rangee, type Fait } from "../ui/kit";
import { nomLisible } from "../ui/noms";
import {
  chercherAuStock,
  denreesDites,
  denreesDuPlatDit,
  denreesDuStock,
  lignesDArticles,
  lotsFinis,
  nomEtDose,
  phraseDesRestes,
  planDeCuisson,
  planDuMenu,
  planDuMidiSaute,
  planDuPlusDe,
  planDuStock,
  phraseDesPrises,
  repasHorsCatalogue,
  type DenreeDuStock,
  type LigneDArticle,
  type OuVaLeReste,
  type PlanDeCuisson,
  type Resolu,
} from "./claude.vue";
import { pluriel } from "./stock.vue";

/** La cuisine telle que l'app la tient, contre quoi chaque carte se lit. */
export interface Cuisine {
  jeu: Jeu;
  calc: Calcul;
  rejeu: Rejeu;
  evts: readonly Evenement[];
  cuisines: ReadonlySet<string>;
  stock: readonly LotStock[];
  resolu: (a: { nom: string; ingredient?: string }) => Resolu;
  aujourdhui: string;
  /** Dit ce qui vient d'être écrit, et le défait : la carte, elle, a disparu. */
  annonce?: (fait: Fait) => void;
}

type De<T extends Proposition["type"]> = Extract<Proposition, { type: T }>;
interface Geste {
  occupe: boolean;
  agir: (geste: () => Promise<boolean>) => void;
}

export function Carte({ p, c }: { p: Proposition; c: Cuisine }) {
  const [occupe, setOccupe] = useState(false);
  const [echec, setEchec] = useState(false);
  // L'accusé part de `db/boite` — et seulement si CE geste a été écrit. La
  // carte disparaît d'elle-même : la marque « traitée » la retire de la liste.
  const agir = (geste: () => Promise<boolean>) => {
    if (occupe) return;
    setOccupe(true);
    setEchec(false);
    void geste()
      .catch(() => setEchec(true))
      .finally(() => setOccupe(false));
  };
  const g: Geste = { occupe, agir };
  return (
    <div className="cl-carte" data-testid="claude-carte">
      <div className="cl-titre">{titreDe(p, c.aujourdhui, (id) => c.jeu.plats[id]?.titre ?? null)}</div>
      {p.dit ? <div className="cl-dit">« {p.dit} »</div> : null}
      <Pile espace="s">
        <Corps p={p} c={c} g={g} />
        {echec ? (
          <div role="alert">
            <Note>Rien n’a pu s’écrire sur cet appareil. La carte reste.</Note>
          </div>
        ) : null}
      </Pile>
      <div className="cl-pied">
        <span className="co-note">
          {p.par} · {ditLe(p.creeeLe, c.aujourdhui)}
        </span>
      </div>
    </div>
  );
}

function Corps({ p, c, g }: { p: Proposition; c: Cuisine; g: Geste }) {
  switch (p.type) {
    case "a-la-liste":
      return <CarteListe p={p} c={c} g={g} />;
    case "achats":
      return <CarteAchats p={p} c={c} g={g} />;
    case "stock":
      return <CarteStock p={p} c={c} g={g} />;
    case "plus-de":
      return <CartePlusDe p={p} c={c} g={g} />;
    case "menu":
      return <CarteMenu p={p} c={c} g={g} />;
    case "pas-ce-midi":
      return <CarteMidi p={p} c={c} g={g} />;
    case "restes-finis":
      return <CarteRestes p={p} c={c} g={g} />;
    case "cuisson":
      return <CarteCuisson p={p} c={c} g={g} />;
  }
}

/** Les gestes d'une carte. Sans `faire`, rien ne s'écrit : on la range. */
function Gestes({ p, g, faire, nom, children }: { p: Proposition; g: Geste; faire?: () => Promise<boolean>; nom?: string; children?: ReactNode }) {
  return (
    <Rangee>
      {faire ? (
        <Bouton variante="primaire" inactif={g.occupe} onClick={() => g.agir(faire)}>
          {nom}
        </Bouton>
      ) : (
        <Bouton inactif={g.occupe} onClick={() => g.agir(() => noterFait(p.id))}>
          C’est noté
        </Bouton>
      )}
      {children}
      <Bouton variante="discret" inactif={g.occupe} onClick={() => g.agir(() => refuser(p.id))}>
        Non
      </Bouton>
    </Rangee>
  );
}

const Lignes = ({ children }: { children: ReactNode }) => <ul className="cl-articles">{children}</ul>;
/** Une précision au bout d'une ligne. */
const Mention = ({ children }: { children: ReactNode }) => <span className="cl-nouveau"> · {children}</span>;

const Articles = ({ lignes }: { lignes: readonly LigneDArticle[] }) => (
  <Lignes>
    {lignes.map((l, i) => (
      <li key={i}>
        {l.nom}
        {l.dit ? ` — ${l.dit}` : ""}
        {l.compte ? <Mention>compté {l.compte}</Mention> : null}
        {l.nouveau ? <Mention>nouveau produit</Mention> : null}
      </li>
    ))}
  </Lignes>
);

const resolus = <A extends ArticlePropose>(c: Cuisine, articles: readonly A[]) => articles.map((a) => ({ a, r: c.resolu(a) }));

function CarteListe({ p, c, g }: { p: De<"a-la-liste">; c: Cuisine; g: Geste }) {
  const lignes = lignesDArticles(c.jeu.catalogue, resolus(c, p.articles), "liste");
  return (
    <>
      <Articles lignes={lignes} />
      <Gestes p={p} g={g} nom="Ajouter à la liste" faire={() => accepterALaListe(p.id, lignes.map((l) => l.aLister))} />
    </>
  );
}

function CarteAchats({ p, c, g }: { p: De<"achats">; c: Cuisine; g: Geste }) {
  const lignes = lignesDArticles(c.jeu.catalogue, resolus(c, p.articles), "stock");
  return (
    <>
      <Articles lignes={lignes} />
      <Gestes p={p} g={g} nom="Noter au stock" faire={() => accepterAchats(p, lignes.map((l) => l.auStock))} />
    </>
  );
}

function CarteStock({ p, c, g }: { p: De<"stock">; c: Cuisine; g: Geste }) {
  const lignes = planDuStock(c.jeu.catalogue, c.rejeu, resolus(c, p.constats));
  const ecrites = lignes.flatMap((l) => (l.correction ? [{ ingredient: l.ingredient, variete: l.variete, correction: l.correction }] : []));
  return (
    <>
      <Lignes>
        {lignes.map((l, i) => (
          <li key={i}>
            {l.nom} : {l.apres ? `${l.avant} → ${l.apres}` : `« ${l.dit} », l’app ne sait pas le compter`}
            {l.apres ? null : <Mention>à corriger dans Stock</Mention>}
            {l.nouveau ? <Mention>nouveau produit</Mention> : null}
          </li>
        ))}
      </Lignes>
      <Gestes p={p} g={g} {...(ecrites.length ? { nom: "Corriger le stock", faire: () => accepterStock(p, ecrites) } : {})} />
    </>
  );
}

function CartePlusDe({ p, c, g }: { p: De<"plus-de">; c: Cuisine; g: Geste }) {
  const { retires, inconnus, absents } = planDuPlusDe(c.rejeu, p.ingredients.map((a) => c.resolu(a)));
  return (
    <>
      {inconnus.length ? <Note>L’app ne connaît pas : {inconnus.join(", ")}. Rien à y retirer.</Note> : null}
      {absents.length ? <Note>Déjà absent du stock : {absents.join(", ")}. Rien à y retirer.</Note> : null}
      {retires.length ? <Note>Le stock tombe à zéro ; la liste le reprend si le calcul le demande.</Note> : null}
      <Gestes p={p} g={g} {...(retires.length ? { nom: "Plus au stock", faire: () => accepterPlusDe(p, retires) } : {})} />
    </>
  );
}

function CarteMenu({ p, c, g }: { p: De<"menu">; c: Cuisine; g: Geste }) {
  const lignes = planDuMenu(c.jeu, c.cuisines, p.repas, c.aujourdhui, c.rejeu);
  const ecrites = lignes.filter((l) => !l.refus).map((l) => l.cas);
  return (
    <>
      <Lignes>
        {lignes.map((l, i) => (
          <li key={i}>
            {l.quand} : {l.quoi}
            {l.remplace ? <Mention>à la place de {l.remplace}</Mention> : null}
            {l.refus ? <Mention>{l.refus}, laissé tel quel</Mention> : null}
          </li>
        ))}
      </Lignes>
      <Gestes p={p} g={g} {...(ecrites.length ? { nom: "Mettre au menu", faire: () => accepterMenu(p.id, c.jeu.catalogue, ecrites) } : {})} />
    </>
  );
}

function CarteMidi({ p, c, g }: { p: De<"pas-ce-midi">; c: Cuisine; g: Geste }) {
  const { deja, remplace } = planDuMidiSaute(c.jeu, c.cuisines, p.jour);
  return (
    <>
      {deja ? (
        <Note>Un repas est déjà noté comme cuisiné ce midi-là.</Note>
      ) : (
        <Note>
          Pas de repas à la maison {jourDit(p.jour, c.aujourdhui)} midi. Rien ne sort du stock pour ce repas.{remplace ? ` ${remplace} s’enlève du menu.` : ""}
        </Note>
      )}
      <Gestes p={p} g={g} {...(deja ? {} : { nom: "Pas ce midi", faire: () => accepterPasCeMidi(p.id, c.jeu.catalogue, p.jour) })} />
    </>
  );
}

function CarteRestes({ p, c, g }: { p: De<"restes-finis">; c: Cuisine; g: Geste }) {
  const restes = lotsFinis(c.stock, p.restes);
  const ids = restes.flatMap((r) => (r.id == null ? [] : [r.id]));
  const partis = restes.filter((r) => r.id == null).map((r) => r.nom);
  return (
    <>
      {partis.length ? <Note>Déjà sorti de l’app : {partis.join(", ")}.</Note> : null}
      <Gestes p={p} g={g} {...(ids.length ? { nom: "Retirer", faire: () => accepterRestesFinis(p.id, ids) } : {})} />
    </>
  );
}

const OU_VA_LE_RESTE: readonly { valeur: OuVaLeReste; nom: string }[] = [
  { valeur: "propose", nom: "Comme prévu" },
  { valeur: "frigo", nom: "Frigo" },
  { valeur: "congelo", nom: "Congélo" },
  { valeur: "rien", nom: "Rien" },
];

function CarteCuisson({ p, c, g }: { p: De<"cuisson">; c: Cuisine; g: Geste }) {
  const maintenant = new Date();
  const plan = planDeCuisson(p, { ...c, maintenant });
  return (
    <>
      {p.note ? <Note>{p.note}</Note> : null}
      {plan && !plan.deja ? (
        <Cuisson p={p} plan={plan} c={c} g={g} />
      ) : !plan ? (
        <CuissonLibre p={p} c={c} g={g} maintenant={maintenant} />
      ) : (
        <>
          <Note>Déjà noté {jourDit(plan.jour, c.aujourdhui)}.</Note>
          <Gestes p={p} g={g} />
        </>
      )}
    </>
  );
}

function Cuisson({ p, plan, c, g }: { p: De<"cuisson">; plan: PlanDeCuisson; c: Cuisine; g: Geste }) {
  const [ou, setOu] = useState<OuVaLeReste>(p.reste ?? "propose");
  const remplaces = Object.keys(plan.remplacements).length;
  return (
    <>
      <Note>
        {pluriel(plan.parts, "part")} {REPAS_DIT[plan.repas]}. Les ingrédients sortent du stock
        {remplaces ? `, avec ${p.remplacements!.filter((r) => !plan.ignores.includes(`${r.par} au lieu de ${r.de}`)).map((r) => `${r.par} au lieu de ${r.de}`).join(", ")}` : ""}.
        {plan.resteAuMenu ? ` ${plan.resteAuMenu} reste au menu.` : ""}
      </Note>
      {plan.ignores.length ? (
        <Note>Pas compté, la recette ne le prévoit pas : {plan.ignores.join(", ")}. À corriger dans Stock.</Note>
      ) : null}
      {plan.lots.length ? (
        <>
          <Choix nom="Où va le reste" valeur={ou} choix={OU_VA_LE_RESTE} onChange={setOu} />
          <Note>{phraseDesRestes(plan, ou)}</Note>
        </>
      ) : p.reste && p.reste !== "rien" ? (
        // Un reste dit que la recette ne prévoit pas : le taire le perdrait.
        <Note>Pour {pluriel(plan.parts, "part")}, la recette ne laisse rien : ce reste ne sera pas compté, il s’ajoute dans Stock.</Note>
      ) : null}
      <Gestes p={p} g={g} nom="Noter la cuisson" faire={() => accepterCuisson(p.id, plan.pour(ou))}>
        <LienBouton href={chemin({ ecran: "cuisiner", creneau: { jour: plan.jour >= c.aujourdhui ? plan.jour : c.aujourdhui, repas: plan.repas }, plat: plan.plat.id })}>
          Recette
        </LienBouton>
      </Gestes>
    </>
  );
}

/**
 * Un plat qui n'est pas une recette de l'app : on touche ce qui a servi, et le
 * repas se note comme « On mange ça » — il occupe son créneau et décompte le
 * stock. Ce que le foyer a nommé (`avec`) arrive coché, avec la quantité dite, à
 * décocher d'un doigt ; sinon les mots du plat proposent des denrées, sans les cocher.
 */
function CuissonLibre({ p, c, g, maintenant }: { p: De<"cuisson">; c: Cuisine; g: Geste; maintenant: Date }) {
  const { catalogue } = c.jeu;
  const quand = repasHorsCatalogue(p, { catalogue, evts: c.evts, maintenant });
  const stock = denreesDuStock(catalogue, c.evts, c.rejeu, c.aujourdhui);
  // Ce que le foyer a nommé arrive coché ; sans `avec`, les mots du plat proposent seulement.
  const dites = denreesDites(catalogue, stock, p.avec ?? [], c.rejeu);
  const aPreciser = dites.aPreciser.flatMap((x) => x.denrees);
  const doses = new Map([...aPreciser, ...dites.trouvees].map((d) => [d.id, d.dose]));
  // LE DOIGT SEUL SE RETIENT. Des œufs notés au stock par la carte d'à côté
  // arrivent après celle-ci : nommés, ils se cochent aussi.
  const [touchees, setTouchees] = useState<ReadonlyMap<string, boolean>>(new Map());
  const choisie = (id: string): boolean => touchees.get(id) ?? dites.trouvees.some((d) => d.id === id);
  const [q, setQ] = useState("");
  if (quand.deja)
    return (
      <>
        <Note>Déjà noté {jourDit(quand.jour, c.aujourdhui)}, {REPAS_DIT[quand.repas]}.</Note>
        <Gestes p={p} g={g} />
      </>
    );
  const proposees = p.avec?.length ? [...dites.trouvees, ...aPreciser] : denreesDuPlatDit(stock, p.plat);
  const trouvees = chercherAuStock(stock, q);
  const vues = new Map<string, DenreeDuStock>();
  const prises = stock.filter((d) => choisie(d.id));
  for (const d of [...proposees, ...prises, ...trouvees]) vues.set(d.id, d);
  const bascule = (id: string) => setTouchees(new Map(touchees).set(id, !choisie(id)));
  return (
    <>
      <Note>Qu’est-ce qui a servi ?</Note>
      {dites.aPreciser.length ? <Note>À préciser d’un doigt : {dites.aPreciser.map((x) => x.dit).join(", ")}.</Note> : null}
      {dites.absentes.length ? <Note>Pas au stock : {dites.absentes.join(", ")}.</Note> : null}
      {vues.size ? (
        <Rangee>
          {[...vues.values()].map((d) => (
            <Puce key={d.id} allumee={choisie(d.id)} onClick={() => bascule(d.id)}>
              {nomEtDose(d.nom, doses.get(d.id))}
            </Puce>
          ))}
        </Rangee>
      ) : null}
      <Recherche nom="Chercher au stock" invite="Chercher une denrée du stock" valeur={q} onChange={setQ} />
      <Note>
        {prises.length
          ? `${pluriel(quand.parts, "part")} ${REPAS_DIT[quand.repas]} : ${prises.map((d) => nomEtDose(d.nom, doses.get(d.id))).join(", ")} sortent du stock.`
          : "Rien ne sortira du stock : le repas occupe son créneau, sans rien débiter."}
      </Note>
      <Gestes
        p={p}
        g={g}
        nom="Noter le repas"
        faire={async () => {
          const denrees = prises.map(({ id, nom }) => {
            const dite = doses.get(id);
            return { id, nom, ...(dite ? { dite } : {}) };
          });
          const r = await accepterSansRecette(p.id, catalogue, { denrees }, quand);
          if (!r) return false;
          c.annonce?.({
            texte: `Noté : ${p.plat} — ${phraseDesPrises(r.prises, (id) => nomLisible(catalogue, id))}`,
            annuler: () => annulerEvenement(base, r.id),
          });
          return true;
        }}
      />
    </>
  );
}
