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
  allumerAvecCle,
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
import { CleDuTelephone } from "../ui/CleDuTelephone";
import { Corps } from "../ui/Coquille";
import { Bouton, Depliant, LienBouton, Note, Pile, Rangee, Titre, Vide } from "../ui/kit";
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
      return "Pas de clé sur ce téléphone.";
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
      <Pile>
        <Titre>Claude</Titre>
        {etat.actif ? (
          <>
            <Releve etat={etat} />
            {etat.enAttente.length === 0 ? (
              <Vide>
                Rien en attente. Dites à Claude « ajoute du lait à la liste » ou « ce midi on a fait une omelette ».
              </Vide>
            ) : (
              etat.enAttente.map((p) => (
                <Carte key={p.id} p={p} aujourdhui={aujourdhui} resolu={resolu} nomDuPlat={nomDuPlat} />
              ))
            )}
            <Reglages />
          </>
        ) : (
          <Allumer aUneCle={etat.aUneCle} />
        )}
      </Pile>
    </Corps>
  );
}

/**
 * Safari et l'icône de l'écran d'accueil ne partagent rien sur iPhone : ni la
 * clé, ni le stock. `standalone` n'existe que là ; ailleurs, on ne dit rien.
 */
const dansSafari = (): boolean => (navigator as Navigator & { standalone?: boolean }).standalone === false;

/** Ce qui accroche, dit une fois. Un succès se lit déjà dans « Relevé à … ». */
function usePhrase() {
  const [phrase, setPhrase] = useState<string | null>(null);
  return {
    dire: (i: IssueBoite) => setPhrase(i.sorte === "ok" ? null : phraseDeLaBoite(i) || null),
    accroc: phrase ? (
      <div role="status">
        <Note>{phrase}</Note>
      </div>
    ) : null,
  };
}

function CleDeLaBoite({ geste }: { geste: string }) {
  const { dire, accroc } = usePhrase();
  return (
    <>
      <CleDuTelephone
        nom="Clé de ce téléphone"
        geste={geste}
        primaire
        onCle={async (cle) => {
          const i = await allumerAvecCle(cle);
          dire(i);
          if (i.sorte !== "ok") return false;
          void relever();
          return true;
        }}
      />
      {accroc}
    </>
  );
}

function Allumer({ aUneCle }: { aUneCle: boolean }) {
  return (
    <Pile espace="s">
      <Note>
        Claude lit la liste de courses et propose ce qu’il entend, « ajoute des pâtes », « on a fait une omelette », dans
        une boîte aux lettres que l’app relève. Rien n’entre sans votre doigt.
      </Note>
      <Note>
        <b>Une seule boîte pour le foyer :</b> toute conversation connectée voit la liste et les propositions des autres.
        Allumez Claude sur un seul appareil, celui où vous tenez la cuisine.
      </Note>
      {dansSafari() ? (
        <Note>
          <b>Vous êtes dans Safari.</b> L’icône de l’écran d’accueil garde sa cuisine à part : si vous l’utilisez, ouvrez
          l’app par elle et allumez Claude là.
        </Note>
      ) : null}
      {aUneCle ? (
        <Bouton variante="primaire" onClick={() => void activerClaude(true).then(() => relever())}>
          Allumer Claude
        </Bouton>
      ) : (
        <CleDeLaBoite geste="Allumer Claude" />
      )}
    </Pile>
  );
}

function Releve({ etat }: { etat: EtatClaude }) {
  const { dire, accroc } = usePhrase();
  const sansCle = !etat.aUneCle || etat.derniere?.sorte === "refusee";
  const derniere = etat.derniere && etat.derniere.sorte !== "ok" ? phraseDeLaBoite(etat.derniere) : "";
  return (
    <Pile espace="s">
      {sansCle ? (
        // Allumé, mais la clé manque ou ne passe plus : le relais s'est tu, on
        // le dit, et on la redemande ici.
        <>
          <div role="alert">
            <Note>{derniere || "Pas de clé sur ce téléphone."} Rien ne se relève.</Note>
          </div>
          <CleDeLaBoite geste="Enregistrer la clé" />
        </>
      ) : null}
      <div data-testid="claude-etat">
        <Note>
          {etat.releve ? `Relevé à ${heureDe(etat.releve.le)}` : "Pas encore relevé"}
          {" · "}
          {etat.envoi ? `liste envoyée à ${heureDe(etat.envoi.le)}` : "liste pas encore envoyée"}
          {derniere && !sansCle ? ` · ${derniere}` : ""}
          {etat.releve?.ecartees ? ` · ${pluriel(etat.releve.ecartees, "proposition illisible")} écartée(s)` : ""}
        </Note>
      </div>
      {sansCle ? null : (
        <Rangee>
          <Bouton onClick={() => void relever().then(dire)}>Relever</Bouton>
        </Rangee>
      )}
      {sansCle ? null : accroc}
    </Pile>
  );
}

function Reglages() {
  const [confirmer, setConfirmer] = useState(false);
  const { dire, accroc } = usePhrase();
  return (
    <Depliant titre="Réglages">
      <Pile espace="s">
        <Note>
          Pour brancher une conversation : sur claude.ai, ajoutez un connecteur personnalisé à l’adresse{" "}
          <code className="cl-adresse">{`${location.origin}/mcp`}</code>, puis collez la clé de ce téléphone quand la page
          la demande. L’app Claude du téléphone, sur le même compte, le trouve alors toute seule.
        </Note>
        <Bouton variante="discret" onClick={() => void deconnecterClaude().then(dire)}>
          Déconnecter les conversations
        </Bouton>
        <Bouton variante="discret" onClick={() => void activerClaude(false)}>
          Éteindre sur ce téléphone
        </Bouton>
        <Bouton
          variante="discret"
          onClick={() => {
            if (!confirmer) return setConfirmer(true);
            setConfirmer(false);
            void eteindreClaude().then(dire);
          }}
        >
          {confirmer ? "Vraiment ? Toucher encore pour tout effacer" : "Vider la boîte et couper Claude"}
        </Bouton>
        {accroc}
      </Pile>
    </Depliant>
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
    <Bouton variante="discret" inactif={occupe} onClick={() => agir(() => refuser(p.id))}>
      Non
    </Bouton>
  );
  const fait = (libelle = "C’est noté") => (
    <Bouton inactif={occupe} onClick={() => agir(() => noterFait(p.id))}>
      {libelle}
    </Bouton>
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
          <Bouton variante="primaire" inactif={occupe} onClick={() => agir(() => accepterALaListe(p.id, liste))}>
            Ajouter à la liste
          </Bouton>
        ) : (
          <Bouton variante="primaire" inactif={occupe} onClick={() => agir(() => accepterAchats(p.id, liste))}>
            Noter au stock
          </Bouton>
        );
      break;
    }
    case "plus-de": {
      const liste = p.ingredients.map((a) => resolu(a));
      corps = <Note>Le stock se corrige dans Stock ; ici, on peut les remettre sur la liste.</Note>;
      gestes = (
        <>
          <Bouton variante="primaire" inactif={occupe} onClick={() => agir(() => accepterALaListe(p.id, liste))}>
            Mettre sur la liste
          </Bouton>
          {fait()}
        </>
      );
      break;
    }
    case "pas-ce-midi":
      corps = <Note>À dire dans l’app sur le repas du midi ; « C’est noté » range la carte.</Note>;
      gestes = fait();
      break;
    case "cuisson": {
      const recette = p.recette && nomDuPlat(p.recette) ? p.recette : null;
      corps = (
        <>
          {p.parts ? <Note>{pluriel(p.parts, "part")}</Note> : null}
          {p.remplacements?.length ? (
            <Note>
              {p.remplacements.map((r) => `${r.par} au lieu de ${r.de}`).join(" · ")}
            </Note>
          ) : null}
          {p.note ? <Note>{p.note}</Note> : null}
          <Note>
            La cuisson se note dans la recette, où l’on dit ce qui reste.
          </Note>
        </>
      );
      gestes = (
        <>
          {recette ? (
            <LienBouton
              variante="primaire"
              href={chemin({
                ecran: "cuisiner",
                creneau: { jour: p.jour >= aujourdhui ? p.jour : aujourdhui, repas: p.repas ?? "diner" },
                plat: recette,
              })}
            >
              Ouvrir la recette
            </LienBouton>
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
        <Rangee>
          {gestes}
          {non}
        </Rangee>
      </div>
    </div>
  );
}
