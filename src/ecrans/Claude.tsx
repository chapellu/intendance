// Écran « Claude » — T216. La boîte aux lettres vue du foyer : l'interrupteur,
// ce que Claude a déposé, et le doigt qui accepte.
//
// UNE CARTE PAR PROPOSITION, EN CLAIR. La phrase entendue (`dit`) est sous le
// titre : c'est elle qui permet de juger une proposition mal comprise — « des
// pattes » devenu « pâtes » se voit, « pattes » aussi.
//
// TOUTE LA CUISINE, PAS SEULEMENT LES COURSES (T228). Le stock, le menu, une
// cuisson, un reste fini : chaque carte dit ce qu'elle changera et l'écrit d'un
// doigt, par les gestes qui existent déjà ailleurs dans l'app
// (`CartesDeClaude.tsx`, `claude.vue.ts`).

import { useMemo, useState } from "react";
import { jourISO } from "../db";
import {
  activerClaude,
  allumerAvecCle,
  deconnecterClaude,
  eteindreClaude,
  relever,
  useClaude,
  type EtatClaude,
  type IssueBoite,
} from "../db/boite";
import { useCatalogue, useJournal, usePlacard, useSemaine, useStock } from "../db/hooks";
import { heureDe, resoudre } from "../model/boite";
import { CleDuTelephone } from "../ui/CleDuTelephone";
import { Corps } from "../ui/Coquille";
import { Annulable, Bouton, Depliant, Note, Pile, Rangee, Titre, Vide, type Fait } from "../ui/kit";
import { nomLisible } from "../ui/noms";
import { Carte, type Cuisine } from "./CartesDeClaude";
import { sorteDite } from "./claude.vue";
import { chercherIngredient, idDuNom, ingredientsConnus, pluriel, sortesDe } from "./stock.vue";

export function Claude() {
  const { catalogue } = useCatalogue();
  const etat = useClaude();
  const evts = useJournal();
  const { jeu, calc, cuisines } = useSemaine(catalogue);
  const rejeu = usePlacard(catalogue);
  const stock = useStock();
  // Ce que l'app sait nommer, plus ce que le journal a déjà vu rentrer — la
  // même liste que « + Ajouter » (T181).
  const connus = useMemo(() => {
    if (!catalogue || !evts) return [];
    const ids = new Set(ingredientsConnus(catalogue).map((c) => c.id));
    for (const e of evts) if (e.sorte === "entree") for (const l of e.lignes) ids.add(l.ingredient);
    return [...ids].map((id) => ({ id, nom: nomLisible(catalogue, id) }));
  }, [catalogue, evts]);
  // « Spaghetti » trouve les pâtes, comme au stock (T224).
  const sortes = useMemo(
    () =>
      catalogue && evts
        ? connus.flatMap((c) => sortesDe(catalogue, evts, c.id).map((v) => ({ id: c.id, nom: `${c.nom} ${v}` })))
        : [],
    [catalogue, evts, connus],
  );
  if (!catalogue || !etat || !evts || !jeu || !calc || !cuisines || !rejeu || !stock) return null;
  return (
    <Contenu
      etat={etat}
      cuisine={{
        jeu,
        calc,
        rejeu,
        evts,
        cuisines,
        stock,
        aujourdhui: jourISO(new Date()),
        resolu: (a) => {
          const r = resoudre(a, connus, (q) => chercherIngredient([...connus, ...sortes], q), catalogue.rayons.aliases, idDuNom);
          return { ...r, nom: a.nom, variete: r.nouveau ? undefined : sorteDite(sortesDe(catalogue, evts, r.ingredient), a.nom) };
        },
      }}
    />
  );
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

function Contenu({ etat, cuisine: base }: { etat: EtatClaude; cuisine: Cuisine }) {
  // Une carte rangée emporte son annonce : l'écran la garde, avec son « Annuler ».
  const [fait, setFait] = useState<Fait | null>(null);
  const cuisine = { ...base, annonce: setFait };
  return (
    <Corps plat>
      <Pile>
        <Titre>Claude</Titre>
        {etat.actif ? (
          <>
            <Releve etat={etat} />
            {etat.enAttente.length === 0 ? (
              <Vide>
                Rien en attente. Dites à Claude « il reste trois œufs », « qu’est-ce qu’on mange demain soir ? » ou « ce midi
                on a fait une omelette ».
              </Vide>
            ) : (
              etat.enAttente.map((p) => <Carte key={p.id} p={p} c={cuisine} />)
            )}
            <Reglages />
            <Annulable fait={fait} onFini={() => setFait(null)} />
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
        Claude lit votre liste de courses, votre stock et votre menu, et propose ce qu’il entend : « ajoute des pâtes »,
        « il reste trois œufs », « on a fait une omelette ». Rien ne change sans votre doigt.
      </Note>
      <Note>
        <b>Ce qui quitte ce téléphone :</b> la liste, le stock, les plats prêts, le menu de la semaine et ce qu’il permet
        de cuisiner. Ils vont sur votre serveur, et de là dans les conversations qui les demandent. Jamais les prix, ni
        les parts de chacun.
      </Note>
      <Note>
        <b>Une seule boîte pour le foyer :</b> toute conversation connectée voit tout cela, et les propositions des
        autres. Allumez Claude sur un seul appareil, celui où vous tenez la cuisine.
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

function phraseDesEnvois({ envoi, envoiCuisine }: EtatClaude): string {
  if (!envoi && !envoiCuisine) return "rien d’envoyé encore";
  const quand = (e: EtatClaude["envoi"]) => (e ? `envoyée à ${heureDe(e.le)}` : "pas encore envoyée");
  return `liste ${quand(envoi)}, cuisine ${quand(envoiCuisine)}`;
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
          {phraseDesEnvois(etat)}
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
