// « + Ajouter » — dire à l'app ce qu'on vient de ranger.
//
// Un bouton, un panneau qui monte du bas : on cherche, on compte, on ajoute.
// C'est le geste qui manquait : deux plaquettes de beurre achetées en passant
// n'avaient aucun chemin vers le stock, sauf à relever tout le frigo.
//
// T215 — LE MÊME PANNEAU MET SUR LA LISTE (`vers="liste"`). Chercher, compter,
// créer un produit que le catalogue ne connaît pas : c'est le même geste,
// seule la destination change — et le rangement, qui n'a pas de sens pour ce
// qu'on n'a pas encore acheté.

import { useEffect, useMemo, useRef, useState } from "react";
import { ajouterAuStock, annulerAjout, base } from "../db";
import { ajouterALaListe, remettreALaListe } from "../db/aAcheter";
import { useJournal, usePlacard } from "../db/hooks";
import { memeSorte } from "../model/aAcheter";
import { chercherIngredient, correspond, enPaquets, motDuPaquet, motDUnePiece, idDuNom, ingredientsConnus, motsDe, nomEtSorte, sortesDe } from "../ecrans/stock.vue";
import { placesDuReleve } from "../model/journal";
import type { LigneAAcheter } from "../model/aAcheter";
import type { LignePanier, UniteChoisie } from "../model/calcul";
import { enUnitesDAchat, unitesDAchat } from "../model/plancherGardeManger";
import { enUnitesChoisies } from "../ecrans/courses.vue";
import { porteDuRayon, ZONES_FROID } from "../model/froid";
import type { Catalogue } from "../model/types";
import { Annulable, Bouton, Choix, Compteur, Depliant, Pile, Section, Feuille as FeuilleDuKit, type Fait, type VarianteBouton } from "./kit";
import { nomLisible, pourChercher } from "./noms";
import { SorteEtUnite, useSaisie } from "./SorteEtUnite";

/** Le choix « Pas encore rangé » : aucune zone, donc un nom qu'aucune ne porte. */
const PAS_RANGE = "-";

export interface Suggestion {
  id: string;
  /** T225 — sa sorte et son unité, quand la ligne en dit. */
  variete?: string;
  compte?: UniteChoisie;
  /** Combien en proposer d'office — la quantité de la liste, quand elle compte. */
  unites?: number;
}

/** Défaire exactement ce qui vient d'être fait — l'entrée au stock, ou la ligne
 *  de liste (remise telle qu'elle était). */
export type Ajout = Fait;

export function AjouterAuStock({
  catalogue,
  panier,
  suggestions = [],
  titreSuggestions = "Sur la liste de courses",
  ouvrirSur,
  nomDepart,
  onFerme,
  libelle = "+ Ajouter",
  variante = "primaire",
  vers = "stock",
  aLaMain = [],
  voulues = [],
  ici = null,
  onAjoute,
}: {
  catalogue: Catalogue;
  /** Les clés de la liste en cours : ce qu'on ajoute y passe « rangé ». */
  panier?: ReadonlyMap<string, Pick<LignePanier, "variete">>;
  suggestions?: readonly Suggestion[];
  titreSuggestions?: string;
  /** Ouvre directement le panneau sur cet ingrédient (« J'en ai »). */
  ouvrirSur?: string | null;
  /** Le nom de la ligne de recette qui a ouvert le panneau : « farine T110 »
   *  se reconnaît mieux que l'id d'achat qu'elle porte. */
  nomDepart?: string | undefined;
  onFerme?: () => void;
  libelle?: string;
  variante?: VarianteBouton;
  /** T215 — où va ce qu'on ajoute : au stock (c'est rangé), ou sur la liste. */
  vers?: "stock" | "liste";
  /** Les lignes à la main encore à acheter : « Déjà sur la liste : 2 ». */
  aLaMain?: readonly LigneAAcheter[];
  /** Toutes celles jamais demandées, achetées comprises : redemander du papier
   *  toilette repart de la quantité de la dernière fois, pas de 1. */
  voulues?: readonly LigneAAcheter[];
  /** T224 — l'étagère ouverte : ce qu'on ajoute s'y range, sauf avis contraire. */
  ici?: string | null;
  /** Quand l'écran tient son propre « Annuler » : UN toast par écran, pas un
   *  par bouton, sans quoi deux se posent au même endroit. */
  onAjoute?: (a: Ajout) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [dernier, setDernier] = useState<Ajout | null>(null);

  useEffect(() => {
    if (ouvrirSur) setOuvert(true);
  }, [ouvrirSur]);

  const fermer = () => {
    setOuvert(false);
    onFerme?.();
  };

  return (
    <>
      {ouvrirSur === undefined ? (
        <Bouton variante={variante} onClick={() => setOuvert(true)}>
          {libelle}
        </Bouton>
      ) : null}
      {ouvert ? (
        <Feuille
          catalogue={catalogue}
          panier={panier}
          suggestions={suggestions}
          titreSuggestions={titreSuggestions}
          depart={ouvrirSur ?? null}
          nomDepart={nomDepart}
          vers={vers}
          aLaMain={aLaMain}
          voulues={voulues}
          ici={ici}
          onFerme={fermer}
          onAjoute={(a) => {
            if (onAjoute) onAjoute(a);
            else setDernier(a);
            fermer();
          }}
        />
      ) : null}
      <Annulable fait={dernier} onFini={() => setDernier(null)} />
    </>
  );
}

/** Deux lignes de la semaine (g et pièces) font une seule puce. */
const uniques = (s: readonly Suggestion[]): Suggestion[] =>
  s.filter((x, i) => s.findIndex((y) => y.id === x.id && (y.variete ?? "") === (x.variete ?? "")) === i);

/** « 2 kg » de pommes : ce que l'achat habituel fait au rayon. */
const auRayon = (catalogue: Catalogue, id: string, n: number): string => {
  const achat = unitesDAchat(catalogue).get(id);
  return achat ? enUnitesDAchat(n, achat) : "paquets, boîtes ou pièces";
};

function Feuille({
  catalogue,
  panier,
  suggestions,
  titreSuggestions,
  depart,
  nomDepart,
  vers,
  aLaMain,
  voulues,
  ici,
  onFerme,
  onAjoute,
}: {
  catalogue: Catalogue;
  panier: ReadonlyMap<string, Pick<LignePanier, "variete">> | undefined;
  suggestions: readonly Suggestion[];
  titreSuggestions: string;
  depart: string | null;
  nomDepart?: string | undefined;
  vers: "stock" | "liste";
  aLaMain: readonly LigneAAcheter[];
  voulues: readonly LigneAAcheter[];
  ici: string | null;
  onFerme: () => void;
  onAjoute: (a: Ajout) => void;
}) {
  const liste = vers === "liste";
  const journal = useJournal();
  const placard = usePlacard(catalogue);
  const champ = useRef<HTMLInputElement>(null);
  const [cherche, setCherche] = useState("");
  const [choisi, setChoisi] = useState<string | null>(depart);
  // Le nom TAPÉ d'un produit nouveau : son id perd les accents (`idDuNom`), la
  // ligne de liste doit les garder — « pâtes fraîches », pas « pates fraiches ».
  const [tape, setTape] = useState<{ id: string; nom: string } | null>(null);
  const nom = (id: string) =>
    id === depart && nomDepart
      ? nomDepart
      : tape?.id === id
        ? tape.nom
        : (voulues.find((l) => l.ingredient === id)?.nom ?? nomLisible(catalogue, id));
  // T225 — LA MÊME SORTE : deux spaghetti demandés ne disent rien des penne.
  const achatDe = (id: string) => catalogue.rayons.aliases[id] ?? id;
  const memeLigne = (id: string, variete: string) => (l: LigneAAcheter) =>
    l.ingredient === achatDe(id) && (l.variete ?? "") === variete;
  const demandee = (id: string | null, variete: string) =>
    liste && id ? (aLaMain.find(memeLigne(id, variete)) ?? voulues.find(memeLigne(id, variete))) : undefined;
  // La suggestion touchée : deux sortes de la même liste ont le même id.
  const [suggeree, setSuggeree] = useState<Suggestion | undefined>(() => suggestions.find((s) => s.id === depart));
  // `null` : le compte proposé — la liste compte des packs, l'étagère des pots.
  const [saisi, setSaisi] = useState<number | null>(null);

  // T180 — RANGÉ OÙ ? La place que le relevé donne à l'ingrédient est proposée
  // d'office : des tomates pelées vont sur l'étagère où sont les autres, sans un
  // tap de plus. Sans place connue, rien n'est choisi, et la course attend sous
  // « Rentrés, à ranger » comme avant.
  // T187 — LE FROID D'ABORD : un poulet, un colin surgelé se rangent au frigo
  // ou au congélateur, que le relevé des placards ne connaît pas.
  const zones = [...ZONES_FROID, ...catalogue.gardeManger.zones];
  const places = useMemo(() => placesDuReleve(catalogue), [catalogue]);
  const placeDe = (id: string | null): string | null =>
    id ? ici ?? (places.get(catalogue.rayons.aliases[id] ?? id)?.[0] ?? porteDuRayon(catalogue, id)) : null;
  const [zone, setZone] = useState<string | null>(() => placeDe(depart));
  const saisie = useSaisie(catalogue, journal, choisi, demandee(depart, "") ?? suggeree?.compte, liste);
  const variete = saisie.saisie.variete.trim();
  const surLaListe = liste && choisi ? aLaMain.find(memeLigne(choisi, variete)) : undefined;
  const depuisLaListe = demandee(choisi, variete)?.unites ?? suggeree?.unites;
  // Un compte déjà dit dans une unité choisie est le bon ; sinon il est en
  // paquets, et l'habitude dit combien de pots ils font.
  const n = saisi ?? (saisie.saisie.mot !== undefined ? (depuisLaListe ?? 1) : (depuisLaListe ?? 1) * saisie.usuel.parAchat);

  // T181 — ce que le journal a déjà vu rentrer compte aussi : un produit créé
  // une fois se retrouve la fois suivante.
  const connus = useMemo(() => {
    const ids = new Set(ingredientsConnus(catalogue).map((c) => c.id));
    for (const e of journal ?? []) if (e.sorte === "entree") for (const l of e.lignes) ids.add(l.ingredient);
    return [...ids].map((id) => ({ id, nom: nomLisible(catalogue, id), variete: "" })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }, [catalogue, journal]);

  // Ce qu'on a rentré dernièrement : les rachats habituels, à un doigt.
  const recents = useMemo(() => {
    if (!journal) return [];
    const vus: string[] = [];
    for (let i = journal.length - 1; i >= 0 && vus.length < 8; i--) {
      const e = journal[i]!;
      if (e.sorte !== "entree") continue;
      for (const l of e.lignes) if (!vus.includes(l.ingredient)) vus.push(l.ingredient);
    }
    return vus.slice(0, 8);
  }, [journal]);

  // T224 — « SPAGHETTI » TROUVE LES PÂTES. Une sorte ne se montre que si c'est
  // elle qu'on a tapée : « pâtes » ne doit pas rendre huit lignes de pâtes.
  const sortes = useMemo(
    () =>
      connus.flatMap((c) =>
        sortesDe(catalogue, journal ?? [], c.id).map((variete) => ({ id: c.id, nom: `${c.nom} · ${variete}`, variete })),
      ),
    [catalogue, connus, journal],
  );
  const q = pourChercher(cherche);
  const { exacts: trouves, proches } = chercherIngredient(
    [...connus, ...sortes.filter((x) => motsDe(cherche).some((m) => correspond(x.variete, m)))],
    cherche,
  );
  // T181 — CE QUE LE CATALOGUE NE CONNAÎT PAS S'AJOUTE QUAND MÊME. La levure
  // chimique n'est dans aucune recette ; elle est pourtant dans le placard, et
  // un stock qui refuse de la compter est un stock faux. Son id se tire du nom.
  const nouveau = idDuNom(cherche);
  // Une sorte connue n'est pas un nouveau produit : « spaghetti » sont des pâtes.
  const existe =
    connus.some((c) => c.id === nouveau || pourChercher(c.nom) === q) || sortes.some((x) => pourChercher(x.variete) === q);

  const choisir = (id: string, variete = "", s?: Suggestion) => {
    setChoisi(id);
    setSuggeree(s ?? suggestions.find((x) => x.id === id && (x.variete ?? "") === variete));
    saisie.recommencer(variete, demandee(id, variete) ?? s?.compte ?? {});
    setSaisi(null);
    setZone(placeDe(id));
  };

  const ajouter = async () => {
    if (!choisi || !journal || !saisie.pret) return;
    const compte = saisie.compte();
    if (liste) {
      // L'id d'achat, alias résolu : c'est celui de la semaine et des
      // planchers, avec lesquels la ligne doit se fondre.
      const quoi = {
        ingredient: achatDe(choisi),
        nom: nom(choisi),
        unites: saisie.poids ? 1 : n,
        variete: compte.variete,
        ...(compte.mot !== undefined ? { mot: compte.mot, parUnite: compte.parUnite } : {}),
      };
      const avant = await ajouterALaListe(base, quoi);
      onAjoute({
        texte: `${nomEtSorte(quoi.nom, compte.variete)}${saisie.poids ? "" : ` × ${n}`} sur la liste`,
        annuler: () => remettreALaListe(base, quoi, avant),
      });
      return;
    }
    // T225 — des penne achetées ne rangent pas la ligne des spaghetti.
    const cles = panier
      ? [...panier].filter(([k, l]) => k.startsWith(`${choisi}|`) && memeSorte(l.variete, compte.variete)).map(([k]) => k)
      : [];
    const r = await ajouterAuStock(
      base,
      {
        ingredient: choisi,
        // Au poids, il n'y a pas de paquets à multiplier.
        unites: saisie.poids ? 1 : n,
        zone,
        ...compte,
        ...(compte.mot === undefined ? { parUnite: saisie.usuel.parUnite } : {}),
      },
      cles,
    );
    const ou = zones.find((z) => z.id === zone)?.label;
    onAjoute({
      texte: `${nomEtSorte(nom(choisi), compte.variete)}${saisie.poids ? "" : ` × ${n}`} ajouté au stock${ou ? ` — ${ou}` : ""}`,
      annuler: () => annulerAjout(base, r),
    });
  };

  const lotsLa = choisi ? (placard?.parIngredient.get(choisi)?.lots ?? []) : [];
  const deja = choisi && lotsLa.length ? enPaquets(lotsLa, motDuPaquet(catalogue, choisi), motDUnePiece(catalogue, choisi)) : "";

  const puces = (titre: string, quoi: readonly Suggestion[]) =>
    quoi.length ? (
      <>
        <div className="co-kicker" style={{ margin: "var(--space-3) 0 var(--space-1)" }}>
          {titre}
        </div>
        <div className="aj-puces">
          {quoi.map((s) => (
            <button key={`${s.id}|${s.variete ?? ""}`} className="aj-puce" onClick={() => choisir(s.id, s.variete, s)}>
              {nomEtSorte(nomLisible(catalogue, s.id), s.variete ?? "")}
            </button>
          ))}
        </div>
      </>
    ) : null;

  const ou = (
    <Choix
      nom="Rangé où ?"
      valeur={zone ?? PAS_RANGE}
      choix={[...zones.map((z) => ({ valeur: z.id, nom: z.label })), { valeur: PAS_RANGE, nom: "Pas encore rangé" }]}
      onChange={(v) => setZone(v === PAS_RANGE ? null : v)}
    />
  );

  return (
    <FeuilleDuKit
      titre={choisi ? nom(choisi) : liste ? "Ajouter à la liste" : "Ajouter au stock"}
      nom={liste ? "Ajouter à la liste" : "Ajouter au stock"}
      focus={champ}
      onFerme={onFerme}
    >
        {choisi ? (
          <>
            <div className="co-note">
              {surLaListe ? `Déjà sur la liste : ${surLaListe.mot === undefined ? surLaListe.unites : enUnitesChoisies(surLaListe.unites, { mot: surLaListe.mot, parUnite: surLaListe.parUnite ?? null })}. ` : ""}
              {deja ? `Vous en avez déjà : ${deja}.` : "Vous n’en avez pas en ce moment."}
            </div>
            {saisie.poids ? null : <Compteur nom="combien" grand min={1} valeur={n} onChange={setSaisi} />}
            <Pile espace="m">
            {journal ? (
              <SorteEtUnite
                catalogue={catalogue}
                journal={journal}
                id={choisi}
                s={saisie}
                n={n}
                {...(liste ? { sansMot: auRayon(catalogue, achatDe(choisi), n) } : {})}
              />
            ) : null}
            {!zones.length || liste ? null : ici ? (
              // L'ÉTAGÈRE EST DÉJÀ DITE : une ligne, pour garder « Ajouter » sous
              // le pouce. Elle se rouvre si l'on change d'avis.
              <Depliant titre={zones.find((z) => z.id === zone)?.label ?? "Pas encore rangé"} detail="Ranger ailleurs">
                {ou}
              </Depliant>
            ) : (
              <Section titre="Rangé où ?">{ou}</Section>
            )}
            </Pile>
            <button className="btn btn-primary btn-block aj-go" disabled={!saisie.pret} onClick={() => void ajouter()}>
              {liste ? (saisie.poids ? "Mettre sur la liste" : `Mettre ${n} sur la liste`) : saisie.poids ? "Ajouter au stock" : `Ajouter ${n} au stock`}
            </button>
            {depart === null ? (
              <button className="btn btn-ghost btn-block" onClick={() => setChoisi(null)}>
                Choisir autre chose
              </button>
            ) : null}
          </>
        ) : (
          <>
            <div className="co-chercher" style={{ margin: "var(--space-2) 0 0" }}>
              <input
                type="search"
                ref={champ}
                aria-label="Quoi ?"
                placeholder="Beurre, pâtes, œufs…"
                value={cherche}
                onChange={(e) => setCherche(e.target.value)}
              />
            </div>
            {q ? (
              <div className="aj-liste">
                {trouves.map((c) => (
                  <button key={`${c.id}|${c.variete}`} className="aj-ligne" onClick={() => choisir(c.id, c.variete)}>
                    {c.nom}
                  </button>
                ))}
                {proches.length ? (
                  <>
                    <div className="co-kicker" style={{ margin: "var(--space-3) 0 var(--space-1)" }}>
                      {trouves.length ? "Proches" : "Rien sous ce nom exact — peut-être :"}
                    </div>
                    {proches.map((c) => (
                      <button key={`${c.id}|${c.variete}`} className="aj-ligne" onClick={() => choisir(c.id, c.variete)}>
                        {c.nom}
                      </button>
                    ))}
                  </>
                ) : null}
                {nouveau && !existe ? (
                  <button
                    className="aj-ligne aj-nouveau"
                    onClick={() => {
                      setTape({ id: nouveau, nom: cherche.trim() });
                      choisir(nouveau);
                    }}
                  >
                    + Nouveau produit : « {cherche.trim()} »
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                {puces(titreSuggestions, uniques(suggestions))}
                {puces(
                  "Achetés récemment",
                  recents.filter((id) => !suggestions.some((s) => s.id === id)).map((id) => ({ id })),
                )}
              </>
            )}
          </>
        )}
    </FeuilleDuKit>
  );
}
