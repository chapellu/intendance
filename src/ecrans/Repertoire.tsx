// Écran « Le répertoire » — T81.
//
// Les 138 plats, d'un coup d'œil, sans rien planifier. Ce que chaque ligne dit
// et l'ordre dans lequel elles viennent sont décidés dans `repertoire.vue.ts` ;
// cet écran ne fait que les poser et ouvrir la fiche de lecture de T91.
//
// UNE LIGNE EST UN LIEN, PAS UN BOUTON. Une vraie ancre, comme les onglets :
// elle pousse une entrée dans l'histoire, et c'est ce dont « ‹ Revenir » a
// besoin — `sortir()` revient en arrière, donc ici. Le pouce peut aussi la
// garder appuyée pour copier l'adresse d'une recette.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useCatalogue, useSemaine } from "../db/hooks";
import { chemin } from "../nav/routes";
import { duree, fmt } from "../ui/format";
import { Bouton, LienBouton, Recherche, Segments, Vide } from "../ui/kit";
import {
  creneauDeLecture,
  lexiqueDesIngredients,
  premieresLignes,
  vueDuRepertoire,
  type LigneRepertoire,
  type ModeRecherche,
} from "./repertoire.vue";
import type { Jeu } from "../model/jeu";
import { outilsQuiManquent } from "../model/acquisitions";

/** Une quarantaine de plats : ce qu'on feuillette avant de se dire qu'il faut chercher. */
const PAGE = 40;

/**
 * CE QU'ON REGARDAIT SURVIT À L'ALLER-RETOUR VERS LA FICHE, ET RIEN DE PLUS.
 *
 * La fiche sort de la coquille, donc cet écran se démonte quand on l'ouvre :
 * sans cette mémoire, « ‹ Revenir » ramènerait en haut d'une liste de 138 avec
 * le champ vidé — et le geste qu'on fait le plus ici, lire trois fiches de
 * suite, recommencerait trois fois la recherche. Une variable de module et pas
 * un réglage en base : c'est un REGARD, pas une décision (même partage que
 * l'en-tête de `Cuisiner.tsx`), et rouvrir l'app demain doit rouvrir le
 * répertoire en entier.
 */
const regard: { requete: string; defilement: number; mode: ModeRecherche; combien: number } = {
  requete: "",
  defilement: 0,
  mode: "nom",
  combien: PAGE,
};

export function Repertoire() {
  const { catalogue } = useCatalogue();
  const { jeu } = useSemaine(catalogue);
  const [requete, setRequete] = useState(regard.requete);
  const [mode, setMode] = useState<ModeRecherche>(regard.mode);
  const [combien, setCombien] = useState(regard.combien);
  const corps = useRef<HTMLDivElement>(null);

  const lexique = useMemo(() => (catalogue ? lexiqueDesIngredients(catalogue.plats) : null), [catalogue]);
  const vue = useMemo(
    () => (catalogue && lexique ? vueDuRepertoire(catalogue.plats, requete, mode, lexique, outilsQuiManquent(catalogue)) : null),
    [catalogue, lexique, requete, mode],
  );

  // Le défilement se rend AVANT la peinture, sinon on voit le haut de la liste
  // un instant, puis un saut.
  useLayoutEffect(() => {
    if (corps.current) corps.current.scrollTop = regard.defilement;
    // Une seule fois par montage, une fois la liste là : la rejouer à chaque
    // frappe ramènerait le doigt à une position que la liste n'a plus.
    // `jeu` compte aussi : tant qu'il manque, l'écran ne rend rien à faire défiler.
  }, [!!vue && !!jeu]);

  if (!vue || !jeu) return null;

  const montrer = (n: number) => {
    regard.combien = n;
    setCombien(n);
  };
  const changer = (q: string) => {
    montrer(PAGE);
    regard.requete = q;
    // Une autre frappe, une autre liste : la position d'avant ne désigne plus
    // rien.
    regard.defilement = 0;
    setRequete(q);
  };
  const basculer = (m: ModeRecherche) => {
    montrer(PAGE);
    regard.mode = m;
    regard.defilement = 0;
    setMode(m);
  };

  return (
    // `.co-corps` À LA MAIN, ET PAS `<Corps>` : c'est la seule zone qui
    // défile, et il faut sa référence pour y revenir. Même classe, même rôle.
    <div
      className="co-corps"
      ref={corps}
      onScroll={(e) => (regard.defilement = e.currentTarget.scrollTop)}
    >
      <LienBouton variante="discret" large href={chemin({ ecran: "savoir-faire" })}>
        Ce qu’on sait faire
      </LienBouton>

      <div className="co-kicker">
        {vue.montres === vue.total ? `${vue.total} plats` : `${vue.montres} sur ${vue.total} plats`}
      </div>

      {/* LE CHAMP DE T80, À L'IDENTIQUE — même classe, même libellé pour les
          lecteurs d'écran, même « Effacer ». Ce qu'il fait diffère, et c'est
          dit dans `vueDuRepertoire` : il amincit la liste, il ne la trie pas. */}
      <Recherche
        nom={mode === "nom" ? "chercher un plat par son nom" : "chercher un plat par ingrédient"}
        invite={mode === "nom" ? "Chercher un plat…" : "Un ingrédient à finir : butternut, poireaux…"}
        valeur={requete}
        onChange={changer}
      />

      {/* PAR INGRÉDIENT — demandé le 12/12 : « j'ai des butternuts à manger,
          qu'est-ce que j'en fais ». Même champ, autre question. */}
      <Segments
        nom="chercher par"
        valeur={mode}
        choix={[
          { valeur: "nom", nom: "Par nom" },
          { valeur: "ingredient", nom: "Par ingrédient" },
        ]}
        onChange={basculer}
      />

      {vue.groupes.length ? null : (
        <Vide>{mode === "nom" ? "Aucun plat ne porte ce nom." : "Aucune recette n’emploie cet ingrédient."}</Vide>
      )}

      {premieresLignes(vue.groupes, combien).map((g) => (
        <section key={g.cle} className="co-rep-groupe" aria-label={g.nom}>
          <div className="co-kicker">
            {g.nom} · {g.total}
          </div>
          {g.lignes.map((l) => (
            <Ligne key={l.plat.id} l={l} jeu={jeu} detail={requete.trim() !== ""} />
          ))}
        </section>
      ))}
      {vue.montres > combien ? (
        <Bouton large onClick={() => montrer(combien + PAGE)}>
          Voir la suite — encore {vue.montres - combien}
        </Bouton>
      ) : null}
    </div>
  );
}

/**
 * `detail` : les familles et le chaînage ne se lisent qu'en cherchant. En
 * feuilletant, cinq rangs par plat faisaient 86 écrans à faire défiler.
 */
function Ligne({ l, jeu, detail }: { l: LigneRepertoire; jeu: Jeu; detail: boolean }) {
  const creneau = creneauDeLecture(jeu, l.plat.id);
  const contenu = (
    <>
      <span className="corps">
        <div className="nom">{l.plat.titre}</div>
        <div className="ou">
          {fmt(l.portions)} part{l.portions > 1 ? "s" : ""}{l.ustensile ? ` · ${l.ustensile}` : ""}
          {l.sansRecette ? (
            <>
              {" · "}
              <span className="co-muet">{l.sansRecette}</span>
            </>
          ) : null}
          {l.outil ? (
            <>
              {" · "}
              <span className="co-muet">{l.outil}</span>
            </>
          ) : null}
        </div>
        {l.avec ? <div className="ou co-rep-avec">avec : {l.avec}</div> : null}
        {detail && l.apports ? <div className="ou">{l.apports}</div> : null}
        {/* CE QUI SE CHAÎNE, DANS LES DEUX SENS. C'est ce que le répertoire
            sait dire et qu'aucun livre ne dit : la bolognaise DONNE la sauce
            que les lasagnes PRENNENT. « (ou sans) » quand le plat se fait aussi
            sans elle — `requis: false`. */}
        {detail && l.donne.length ? <div className="ou">donne : {l.donne.join(", ")}</div> : null}
        {detail && l.prend.length ? (
          <div className="ou">
            prend : {l.prend.map((x) => (x.requis ? x.texte : `${x.texte} (ou sans)`)).join(", ")}
          </div>
        ) : null}
      </span>
      <span className="temps">
        <div className="q">{duree(l.temps.total)}</div>
        {/* CE QUI DEMANDE QUELQU'UN DEVANT. Le total d'une recette qui mijote
            se lit comme un refus ; sa part active est souvent un quart. Muet
            quand c'est tout le temps — la ligne du dessus l'a déjà dit. */}
        {l.temps.actif !== null ? <div className="actif">{duree(l.temps.actif)} actives</div> : null}
      </span>
    </>
  );

  // Sans créneau qui ne porte PAS ce plat, pas de lien : mieux vaut une ligne
  // qu'on lit qu'une ligne qui ouvrirait le guide. Voir `creneauDeLecture`.
  return creneau ? (
    <a className="co-lot co-rep" href={chemin({ ecran: "cuisiner", creneau, plat: l.plat.id })}>
      {contenu}
    </a>
  ) : (
    <div className="co-lot co-rep">{contenu}</div>
  );
}
