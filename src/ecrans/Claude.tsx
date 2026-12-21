// Écran « Claude » — T216. La boîte aux lettres vue du foyer : l'interrupteur,
// ce que Claude a déposé, et le doigt qui accepte.
//
// UNE CARTE PAR PROPOSITION, EN CLAIR. La phrase entendue (`dit`) est sous le
// titre : c'est elle qui permet de juger une proposition mal comprise — « des
// pattes » devenu « pâtes » se voit, « pattes » aussi.
//
// ACCEPTER APPELLE LES GESTES QUI EXISTENT. « À la liste » pose des lignes
// à la main signées « Claude » (T215) ; « Acheté » entre au stock comme un
// ticket. Une cuisson s'ouvre dans la recette, où l'on dit ce qui reste ; et
// « pas ce midi », « plus de » attendent leurs gestes (T206, T207) : la carte
// le dit, et « C'est noté » la range quand c'est fait à la main.

import { useMemo, useState } from "react";
import { jourISO } from "../db";
import {
  accepterALaListe,
  accepterAchats,
  activerClaude,
  deconnecterClaude,
  eteindreClaude,
  noterFait,
  refuser,
  relever,
  useClaude,
  type ArticleResolu,
  type EtatClaude,
  type IssueBoite,
} from "../db/boite";
import { useCatalogue, useJournal } from "../db/hooks";
import {
  compteAutrement,
  heureDe,
  quantiteDite,
  resoudre,
  titreDe,
  unitesDe,
  type ArticlePropose,
  type Proposition,
} from "../model/boite";
import type { Evenement } from "../model/journal";
import type { Catalogue } from "../model/types";
import { chemin } from "../nav/routes";
import { Corps } from "../ui/Coquille";
import { nomLisible } from "../ui/noms";
import { chercherIngredient, idDuNom, ingredientsConnus, pluriel } from "./stock.vue";

export function Claude() {
  const { catalogue } = useCatalogue();
  const etat = useClaude();
  const journal = useJournal();
  if (!catalogue || !etat || !journal) return null;
  return <Contenu catalogue={catalogue} etat={etat} journal={journal} />;
}

/** Ce que l'écran dit d'une issue, en une phrase. */
export function phraseDeLaBoite(i: IssueBoite): string {
  switch (i.sorte) {
    case "ok":
      return `Boîte jointe à ${heureDe(i.le)}.`;
    case "inchangee":
    case "eteint":
      return "";
    case "sans-cle":
      return "Pas de clé sur ce téléphone : collez-la dans Courses › Références du magasin.";
    case "refusee":
      return "La boîte refuse la clé de ce téléphone.";
    case "absente":
      return "La boîte n’est pas installée sur le serveur.";
    case "hors-ligne":
      return "La boîte ne répond pas : la dernière relève reste.";
    case "illisible":
      return `Réponse illisible — ${i.raison}`;
  }
}

function Contenu({ catalogue, etat, journal }: { catalogue: Catalogue; etat: EtatClaude; journal: Evenement[] }) {
  const aujourdhui = jourISO(new Date());
  // Ce que l'app sait nommer, plus ce que le journal a déjà vu rentrer — la
  // même liste que « + Ajouter » (T181).
  const connus = useMemo(() => {
    const ids = new Set(ingredientsConnus(catalogue).map((c) => c.id));
    for (const e of journal) if (e.sorte === "entree") for (const l of e.lignes) ids.add(l.ingredient);
    return [...ids].map((id) => ({ id, nom: nomLisible(catalogue, id) }));
  }, [catalogue, journal]);
  const resolu = (a: ArticlePropose): ArticleResolu & { nouveau: boolean } => {
    const r = resoudre(a, connus, (q) => chercherIngredient(connus, q), catalogue.rayons.aliases, idDuNom);
    return { ...r, nom: a.nom, unites: unitesDe(a) };
  };
  const nomDuPlat = (id: string) => catalogue.plats.find((p) => p.id === id)?.titre ?? null;

  return (
    <Corps plat>
      <div className="st-tete">
        <div className="co-h">Claude</div>
      </div>
      <Reglage etat={etat} />
      {etat.actif ? (
        <>
          {etat.enAttente.length === 0 ? (
            <div className="co-vide" style={{ marginTop: "var(--space-3)" }}>
              Rien en attente. Dites à Claude « ajoute du lait à la liste » ou « ce midi on a fait une omelette ».
            </div>
          ) : (
            <div style={{ display: "grid", gap: "var(--space-2)", marginTop: "var(--space-3)" }}>
              {etat.enAttente.map((p) => (
                <Carte key={p.id} p={p} aujourdhui={aujourdhui} resolu={resolu} nomDuPlat={nomDuPlat} />
              ))}
            </div>
          )}
        </>
      ) : null}
    </Corps>
  );
}

function Reglage({ etat }: { etat: EtatClaude }) {
  const [confirmer, setConfirmer] = useState(false);
  const [phrase, setPhrase] = useState<string | null>(null);
  // Un succès se lit déjà dans « Relevé à … » : on ne dit que ce qui accroche.
  const dire = (i: IssueBoite) => setPhrase(i.sorte === "ok" ? null : phraseDeLaBoite(i) || null);
  const adresse = `${location.origin}/mcp`;

  if (!etat.actif) {
    return (
      <div className="co-note" style={{ display: "grid", gap: "var(--space-2)" }}>
        <p style={{ margin: 0 }}>
          Claude lit la liste de courses et propose ce qu’il entend — « ajoute des pâtes », « on a fait une omelette » —
          dans une boîte aux lettres que l’app relève. Rien n’entre sans votre doigt.
        </p>
        <p style={{ margin: 0 }}>
          <b>Une seule boîte pour le foyer :</b> toute conversation connectée voit la liste et les propositions des
          autres.
        </p>
        {etat.aUneCle ? (
          <button className="btn btn-primary" onClick={() => void activerClaude(true).then(() => relever()).then(dire)}>
            Allumer Claude
          </button>
        ) : (
          <p style={{ margin: 0 }}>
            Il faut d’abord la clé de ce téléphone :{" "}
            <a href={chemin({ ecran: "courses" })}>Courses › Références du magasin</a>.
          </p>
        )}
      </div>
    );
  }

  const derniere = etat.derniere ? phraseDeLaBoite(etat.derniere) : "";
  return (
    <div style={{ display: "grid", gap: "var(--space-2)" }}>
      {!etat.aUneCle ? (
        // Allumé, mais la clé a été retirée : le relais s'est tu, on le dit.
        <div className="co-note" role="alert">
          La clé de ce téléphone a disparu : rien ne se relève. Collez-la dans{" "}
          <a href={chemin({ ecran: "courses" })}>Courses › Références du magasin</a>.
        </div>
      ) : null}
      <div className="co-note" data-testid="claude-etat">
        {etat.releve ? `Relevé à ${heureDe(etat.releve.le)}` : "Pas encore relevé"}
        {" · "}
        {etat.envoi ? `liste envoyée à ${heureDe(etat.envoi.le)}` : "liste pas encore envoyée"}
        {etat.derniere && etat.derniere.sorte !== "ok" ? ` · ${derniere}` : ""}
        {etat.releve?.ecartees ? ` · ${pluriel(etat.releve.ecartees, "proposition illisible")} écartée(s)` : ""}
      </div>
      <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
        <button className="btn btn-secondary" onClick={() => void relever().then(dire)}>
          Relever
        </button>
        <details className="cl-reglages">
          <summary className="btn btn-ghost">Réglages</summary>
          <div className="co-note" style={{ display: "grid", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
            <p style={{ margin: 0 }}>
              Pour brancher une conversation : dans l’app Claude, ajoutez un connecteur personnalisé à l’adresse{" "}
              <code>{adresse}</code>, puis collez la clé de ce téléphone quand la page la demande.
            </p>
            <button className="btn btn-ghost" onClick={() => void deconnecterClaude().then(dire)}>
              Déconnecter les conversations
            </button>
            <button className="btn btn-ghost" onClick={() => void activerClaude(false)}>
              Éteindre sur ce téléphone
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => {
                if (!confirmer) return setConfirmer(true);
                setConfirmer(false);
                void eteindreClaude().then(dire);
              }}
            >
              {confirmer ? "Vraiment ? Toucher encore pour tout effacer" : "Vider la boîte et couper Claude"}
            </button>
          </div>
        </details>
      </div>
      {phrase ? (
        <div className="co-note" role="status">
          {phrase}
        </div>
      ) : null}
    </div>
  );
}

function Carte({
  p,
  aujourdhui,
  resolu,
  nomDuPlat,
}: {
  p: Proposition;
  aujourdhui: string;
  resolu: (a: ArticlePropose) => ArticleResolu & { nouveau: boolean };
  nomDuPlat: (id: string) => string | null;
}) {
  const [occupe, setOccupe] = useState(false);
  // L'accusé part de `db/boite` — et seulement si CE geste a été écrit. La
  // carte disparaît d'elle-même : la marque « traitée » la retire de la liste.
  const agir = (geste: () => Promise<boolean>) => {
    if (occupe) return;
    setOccupe(true);
    void geste().finally(() => setOccupe(false));
  };
  const non = (
    <button className="btn btn-ghost" disabled={occupe} onClick={() => agir(() => refuser(p.id))}>
      Non
    </button>
  );
  const fait = (libelle = "C’est noté") => (
    <button className="btn btn-secondary" disabled={occupe} onClick={() => agir(() => noterFait(p.id))}>
      {libelle}
    </button>
  );

  let corps: React.ReactNode = null;
  let gestes: React.ReactNode;
  switch (p.type) {
    case "a-la-liste":
    case "achats": {
      const articles = p.articles.map((a) => ({ a, r: resolu(a) }));
      corps = (
        <ul className="cl-articles">
          {articles.map(({ a, r }, i) => (
            <li key={i}>
              {a.nom}
              {quantiteDite(a) ? ` — ${quantiteDite(a)}` : ""}
              {/* Ce qui sera ÉCRIT, quand ce n'est pas ce qui a été dit :
                  « 500 g » devient un paquet, « 1000 » est plafonné. */}
              {compteAutrement(a) ? (
                <span className="cl-nouveau"> · compté {r.unites}</span>
              ) : null}
              {r.nouveau ? <span className="cl-nouveau"> · nouveau produit</span> : null}
            </li>
          ))}
        </ul>
      );
      const liste = articles.map(({ r }) => r);
      gestes =
        p.type === "a-la-liste" ? (
          <button
            className="btn btn-primary"
            disabled={occupe}
            onClick={() => agir(() => accepterALaListe(p.id, liste))}
          >
            Ajouter à la liste
          </button>
        ) : (
          <button
            className="btn btn-primary"
            disabled={occupe}
            onClick={() => agir(() => accepterAchats(p.id, liste))}
          >
            Noter au stock
          </button>
        );
      break;
    }
    case "plus-de": {
      const liste = p.ingredients.map((a) => resolu(a));
      corps = <div className="co-note">Le stock se corrige dans Stock ; ici, on peut les remettre sur la liste.</div>;
      gestes = (
        <>
          <button
            className="btn btn-primary"
            disabled={occupe}
            onClick={() => agir(() => accepterALaListe(p.id, liste))}
          >
            Mettre sur la liste
          </button>
          {fait()}
        </>
      );
      break;
    }
    case "pas-ce-midi":
      corps = <div className="co-note">À dire dans l’app sur le créneau du midi ; « C’est noté » range la carte.</div>;
      gestes = fait();
      break;
    case "cuisson": {
      const recette = p.recette && nomDuPlat(p.recette) ? p.recette : null;
      corps = (
        <>
          {p.parts ? <div className="co-note">{pluriel(p.parts, "part")}</div> : null}
          {p.remplacements?.length ? (
            <div className="co-note">
              {p.remplacements.map((r) => `${r.par} au lieu de ${r.de}`).join(" · ")}
            </div>
          ) : null}
          {p.note ? <div className="co-note">{p.note}</div> : null}
          <div className="co-note">
            La cuisson se note dans la recette, où l’on dit ce qui reste.
          </div>
        </>
      );
      gestes = (
        <>
          {recette ? (
            <a
              className="btn btn-primary"
              href={chemin({
                ecran: "cuisiner",
                creneau: { jour: p.jour >= aujourdhui ? p.jour : aujourdhui, repas: p.repas ?? "diner" },
                plat: recette,
              })}
            >
              Ouvrir la recette
            </a>
          ) : null}
          {fait()}
        </>
      );
      break;
    }
  }

  return (
    <div className="cl-carte" data-testid="claude-carte">
      <div className="cl-titre">{titreDe(p, aujourdhui, nomDuPlat)}</div>
      {p.dit ? <div className="cl-dit">« {p.dit} »</div> : null}
      {corps}
      <div className="cl-pied">
        <span className="co-note">
          {p.par} · {heureDe(p.creeeLe)}
        </span>
        <span style={{ display: "flex", gap: "var(--space-1)", flexWrap: "wrap", justifyContent: "flex-end" }}>
          {gestes}
          {non}
        </span>
      </div>
    </div>
  );
}
