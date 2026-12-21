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

import { useEffect, useMemo, useState } from "react";
import { ajouterAuStock, annulerAjout, base } from "../db";
import { ajouterALaListe, remettreALaListe } from "../db/aAcheter";
import { useJournal, usePlacard } from "../db/hooks";
import { poidsConnu } from "../db/journal";
import { chercherIngredient, idDuNom, ingredientsConnus } from "../ecrans/stock.vue";
import { placesDuReleve } from "../model/journal";
import type { LigneAAcheter } from "../model/aAcheter";
import { porteDuRayon, ZONES_FROID } from "../model/froid";
import type { Catalogue } from "../model/types";
import { nomLisible, pourChercher } from "./noms";

export interface Suggestion {
  id: string;
  /** Combien en proposer d'office — la quantité de la liste, quand elle compte. */
  unites?: number;
}

export interface Ajout {
  texte: string;
  /** Défaire exactement ce qui vient d'être fait — l'entrée au stock, ou la
   *  ligne de liste (remise telle qu'elle était). */
  annuler: () => Promise<void>;
}

export function AjouterAuStock({
  catalogue,
  panier,
  suggestions = [],
  titreSuggestions = "Sur la liste de courses",
  ouvrirSur,
  nomDepart,
  onFerme,
  libelle = "+ Ajouter",
  className = "btn btn-primary",
  vers = "stock",
  aLaMain = [],
  voulues = [],
  onAjoute,
}: {
  catalogue: Catalogue;
  /** Les clés de la liste en cours : ce qu'on ajoute y passe « rangé ». */
  panier?: ReadonlyMap<string, unknown>;
  suggestions?: readonly Suggestion[];
  titreSuggestions?: string;
  /** Ouvre directement le panneau sur cet ingrédient (« J'en ai »). */
  ouvrirSur?: string | null;
  /** Le nom de la ligne de recette qui a ouvert le panneau : « farine T110 »
   *  se reconnaît mieux que l'id d'achat qu'elle porte. */
  nomDepart?: string | undefined;
  onFerme?: () => void;
  libelle?: string;
  className?: string;
  /** T215 — où va ce qu'on ajoute : au stock (c'est rangé), ou sur la liste. */
  vers?: "stock" | "liste";
  /** Les lignes à la main encore à acheter : « Déjà sur la liste : 2 ». */
  aLaMain?: readonly LigneAAcheter[];
  /** Toutes celles jamais demandées, achetées comprises : redemander du papier
   *  toilette repart de la quantité de la dernière fois, pas de 1. */
  voulues?: readonly LigneAAcheter[];
  /** Quand l'écran tient son propre « Annuler » : UN toast par écran, pas un
   *  par bouton, sans quoi deux se posent au même endroit. */
  onAjoute?: (a: Ajout) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [dernier, setDernier] = useState<Ajout | null>(null);

  useEffect(() => {
    if (ouvrirSur) setOuvert(true);
  }, [ouvrirSur]);

  useEffect(() => {
    if (!dernier) return;
    const t = setTimeout(() => setDernier(null), 6000);
    return () => clearTimeout(t);
  }, [dernier]);

  const fermer = () => {
    setOuvert(false);
    onFerme?.();
  };

  return (
    <>
      {ouvrirSur === undefined ? (
        <button className={className} onClick={() => setOuvert(true)}>
          {libelle}
        </button>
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
          onFerme={fermer}
          onAjoute={(a) => {
            if (onAjoute) onAjoute(a);
            else setDernier(a);
            fermer();
          }}
        />
      ) : null}
      {dernier ? (
        <div className="aj-toast" role="status">
          <span>{dernier.texte}</span>
          <button
            className="btn btn-ghost"
            onClick={() => {
              void dernier.annuler();
              setDernier(null);
            }}
          >
            Annuler
          </button>
        </div>
      ) : null}
    </>
  );
}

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
  onFerme,
  onAjoute,
}: {
  catalogue: Catalogue;
  panier: ReadonlyMap<string, unknown> | undefined;
  suggestions: readonly Suggestion[];
  titreSuggestions: string;
  depart: string | null;
  nomDepart?: string | undefined;
  vers: "stock" | "liste";
  aLaMain: readonly LigneAAcheter[];
  voulues: readonly LigneAAcheter[];
  onFerme: () => void;
  onAjoute: (a: Ajout) => void;
}) {
  const liste = vers === "liste";
  const journal = useJournal();
  const placard = usePlacard(catalogue);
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
  const dejaSurLaListe = (id: string | null) => (liste && id ? aLaMain.find((l) => l.ingredient === id) : undefined);
  const depuisLaListe = (id: string | null) =>
    dejaSurLaListe(id)?.unites ??
    (liste ? voulues.find((l) => l.ingredient === id)?.unites : undefined) ??
    suggestions.find((s) => s.id === id)?.unites ??
    1;
  const [n, setN] = useState(() => depuisLaListe(depart));

  // T180 — RANGÉ OÙ ? La place que le relevé donne à l'ingrédient est proposée
  // d'office : des tomates pelées vont sur l'étagère où sont les autres, sans un
  // tap de plus. Sans place connue, rien n'est choisi, et la course attend sous
  // « Rentrés, à ranger » comme avant.
  // T187 — LE FROID D'ABORD : un poulet, un colin surgelé se rangent au frigo
  // ou au congélateur, que le relevé des placards ne connaît pas.
  const zones = [...ZONES_FROID, ...catalogue.gardeManger.zones];
  const places = useMemo(() => placesDuReleve(catalogue), [catalogue]);
  const placeDe = (id: string | null): string | null =>
    id ? (places.get(catalogue.rayons.aliases[id] ?? id)?.[0] ?? porteDuRayon(catalogue, id)) : null;
  const [zone, setZone] = useState<string | null>(() => placeDe(depart));

  // T181 — ce que le journal a déjà vu rentrer compte aussi : un produit créé
  // une fois se retrouve la fois suivante.
  const connus = useMemo(() => {
    const ids = new Set(ingredientsConnus(catalogue).map((c) => c.id));
    for (const e of journal ?? []) if (e.sorte === "entree") for (const l of e.lignes) ids.add(l.ingredient);
    return [...ids].map((id) => ({ id, nom: nomLisible(catalogue, id) })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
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

  const q = pourChercher(cherche);
  const { exacts: trouves, proches } = chercherIngredient(connus, cherche);
  // T181 — CE QUE LE CATALOGUE NE CONNAÎT PAS S'AJOUTE QUAND MÊME. La levure
  // chimique n'est dans aucune recette ; elle est pourtant dans le placard, et
  // un stock qui refuse de la compter est un stock faux. Son id se tire du nom.
  const nouveau = idDuNom(cherche);
  const existe = connus.some((c) => c.id === nouveau || pourChercher(c.nom) === q);

  const choisir = (id: string) => {
    setChoisi(id);
    setN(depuisLaListe(id));
    setZone(placeDe(id));
  };

  const ajouter = async () => {
    if (!choisi) return;
    if (liste) {
      // L'id d'achat, alias résolu : c'est celui de la semaine et des
      // planchers, avec lesquels la ligne doit se fondre.
      const ingredient = catalogue.rayons.aliases[choisi] ?? choisi;
      const avant = await ajouterALaListe(base, { ingredient, nom: nom(choisi), unites: n });
      onAjoute({
        texte: `${nom(choisi)} × ${n} sur la liste`,
        annuler: () => remettreALaListe(base, ingredient, avant),
      });
      return;
    }
    if (!journal) return;
    const cles = panier ? [...panier.keys()].filter((k) => k.startsWith(`${choisi}|`)) : [];
    const r = await ajouterAuStock(
      base,
      { ingredient: choisi, unites: n, parUnite: poidsConnu(catalogue, journal, choisi), zone },
      cles,
    );
    const ou = zones.find((z) => z.id === zone)?.label;
    onAjoute({
      texte: `${nom(choisi)} × ${n} ajouté au stock${ou ? ` — ${ou}` : ""}`,
      annuler: () => annulerAjout(base, r),
    });
  };

  const deja = choisi ? (placard?.parIngredient.get(choisi)?.unites ?? 0) : 0;
  const poids = choisi && journal ? poidsConnu(catalogue, journal, choisi) : null;

  const puces = (titre: string, ids: readonly string[]) =>
    ids.length ? (
      <>
        <div className="co-kicker" style={{ margin: "var(--space-3) 0 var(--space-1)" }}>
          {titre}
        </div>
        <div className="aj-puces">
          {ids.map((id) => (
            <button key={id} className="aj-puce" onClick={() => choisir(id)}>
              {nomLisible(catalogue, id)}
            </button>
          ))}
        </div>
      </>
    ) : null;

  return (
    <div className="aj-fond" onClick={onFerme}>
      <div
        className="aj-feuille"
        role="dialog"
        aria-modal="true"
        aria-label={liste ? "Ajouter à la liste" : "Ajouter au stock"}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="aj-tete">
          <div className="aj-titre">{choisi ? nom(choisi) : liste ? "Ajouter à la liste" : "Ajouter au stock"}</div>
          <button className="btn btn-ghost" onClick={onFerme} aria-label="Fermer">
            Fermer
          </button>
        </div>

        {choisi ? (
          <>
            <div className="co-note">
              {dejaSurLaListe(choisi) ? `Déjà sur la liste : ${dejaSurLaListe(choisi)!.unites}. ` : ""}
              {deja > 0 ? `Vous en avez déjà ${deja}.` : "Vous n’en avez pas en ce moment."}
              {poids && !liste ? ` Compté par ${poids.amount} ${poids.unit}.` : ""}
            </div>
            <div className="aj-compte">
              <button className="aj-rond" aria-label="un de moins" onClick={() => setN(Math.max(1, n - 1))}>
                −
              </button>
              <span className="aj-n" aria-live="polite">
                {n}
              </span>
              <button className="aj-rond" aria-label="un de plus" onClick={() => setN(n + 1)}>
                +
              </button>
            </div>
            <div className="co-note" style={{ textAlign: "center" }}>
              paquets, boîtes ou pièces
            </div>
            {zones.length && !liste ? (
              <>
                <div className="co-kicker" style={{ margin: "var(--space-3) 0 var(--space-1)" }}>
                  Rangé où ?
                </div>
                <div className="aj-puces" role="radiogroup" aria-label="Rangé où ?">
                  {[...zones.map((z) => ({ id: z.id as string | null, label: z.label })), { id: null, label: "Pas encore rangé" }].map(
                    (z) => (
                      <button
                        key={z.id ?? "-"}
                        role="radio"
                        aria-checked={zone === z.id}
                        className={`aj-puce${zone === z.id ? " on" : ""}`}
                        onClick={() => setZone(z.id)}
                      >
                        {z.label}
                      </button>
                    ),
                  )}
                </div>
              </>
            ) : null}
            <button className="btn btn-primary btn-block aj-go" onClick={() => void ajouter()}>
              {liste ? `Mettre ${n} sur la liste` : `Ajouter ${n} au stock`}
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
                autoFocus
                aria-label="Quoi ?"
                placeholder="Beurre, pâtes, œufs…"
                value={cherche}
                onChange={(e) => setCherche(e.target.value)}
              />
            </div>
            {q ? (
              <div className="aj-liste">
                {trouves.map((c) => (
                  <button key={c.id} className="aj-ligne" onClick={() => choisir(c.id)}>
                    {c.nom}
                  </button>
                ))}
                {proches.length ? (
                  <>
                    <div className="co-kicker" style={{ margin: "var(--space-3) 0 var(--space-1)" }}>
                      {trouves.length ? "Proches" : "Rien sous ce nom exact — peut-être :"}
                    </div>
                    {proches.map((c) => (
                      <button key={c.id} className="aj-ligne" onClick={() => choisir(c.id)}>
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
                {puces(titreSuggestions, suggestions.map((s) => s.id))}
                {puces(
                  "Achetés récemment",
                  recents.filter((id) => !suggestions.some((s) => s.id === id)),
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
