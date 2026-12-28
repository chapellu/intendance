// Le relais de la boîte aux lettres — T216. Monté une fois, sous la coquille ;
// il ne rend rien.
//
// QUAND RELEVER. À l'ouverture et au retour au premier plan — c'est ce qui
// marche sur un iPhone, où une app de l'écran d'accueil suspendue ne relève
// rien —, et chaque minute tant que l'app est visible. Aucune promesse de
// notification : l'écran des propositions dit l'heure de la dernière relève.
//
// QUAND ENVOYER. La liste, et la cuisine (le stock, le menu, ce qui se cuisine
// — T228), quand elles changent, une fois par minute au plus, et au retour au
// premier plan si le dernier envoi n'est pas passé. Une version déjà reçue par
// la boîte ne repart pas (`db/boite.envoyer`).
//
// ÉTEINT, IL NE CALCULE RIEN ; allumé, LA CUISINE SE CALCULE À L'ENVOI, pas au
// rendu : noter tout le corpus prend un quart de seconde, et personne ne
// regarde ce résultat-là.

import { useCallback, useEffect, useMemo, useRef } from "react";
import { jourISO } from "../db";
import { envoyerLaCuisine, envoyerLaListe, relever, useClaude, type IssueBoite } from "../db/boite";
import { useReferences } from "../db/references";
import { useMidiCompte } from "../db/routines";
import { proposerDepuis, useMatiereDuSoir } from "../ecrans/CeSoir";
import { cuisineAEnvoyer } from "../ecrans/claude.vue";
import { aAcheterEncore, quantiteDeLArticle, texteDeLaListe } from "../ecrans/courses.vue";
import { useListeDeCourses } from "../ecrans/useListe";
import { cuisinePourLaBoite, listePourLaBoite, type ListeEnvoyee } from "../model/boite";
import type { Calcul } from "../model/calcul";
import type { Jeu } from "../model/jeu";

const MINUTE = 60_000;
/** Une cuisson écrit plusieurs fois de suite : on attend qu'elle ait fini. */
const REPIT = 2_000;

const visible = (): boolean => document.visibilityState === "visible";

/**
 * Envoyer ce que `partir` fabrique quand `cle` change : au plus une fois par
 * minute, et de nouveau tant que ce n'est pas passé — au retour au premier
 * plan, ou la minute d'après si la boîte n'a pas répondu.
 */
function useEnvoi(cle: unknown, partir: () => Promise<IssueBoite>): void {
  const courant = useRef({ cle, partir });
  courant.current = { cle, partir };
  const dernier = useRef(0);
  /** Ce qui est arrivé : la clé, et le jour (la fenêtre de la semaine glisse). */
  const passe = useRef<{ cle: unknown; jour: string } | null>(null);
  const reprise = useRef<ReturnType<typeof setTimeout>>();
  /** Claude éteint : plus rien ne se reprend. */
  const parti = useRef(false);

  const envoyer = useCallback(() => {
    const { cle, partir } = courant.current;
    const jour = jourISO(new Date());
    if (cle == null || (passe.current?.cle === cle && passe.current.jour === jour)) return;
    dernier.current = Date.now();
    clearTimeout(reprise.current);
    void partir().then((i) => {
      if (i.sorte === "ok" || i.sorte === "inchangee") passe.current = { cle, jour };
      // Une clé refusée ou une route absente ne s'arrangent pas en une minute.
      else if (i.sorte === "hors-ligne" && !parti.current) {
        clearTimeout(reprise.current);
        reprise.current = setTimeout(() => {
          if (visible()) envoyer();
        }, MINUTE);
      }
    });
  }, []);

  useEffect(() => {
    parti.current = false;
    return () => {
      parti.current = true;
      clearTimeout(reprise.current);
    };
  }, []);

  useEffect(() => {
    if (cle == null) return;
    const t = setTimeout(envoyer, Math.max(REPIT, dernier.current + MINUTE - Date.now()));
    return () => clearTimeout(t);
  }, [cle, envoyer]);

  useEffect(() => {
    const auRetour = () => {
      if (visible()) envoyer();
    };
    document.addEventListener("visibilitychange", auRetour);
    return () => document.removeEventListener("visibilitychange", auRetour);
  }, [envoyer]);
}

export function RelaisClaude({ jeu, calc }: { jeu: Jeu; calc: Calcul }) {
  const etat = useClaude();
  if (!etat?.actif || !etat.aUneCle) return null;
  return (
    <>
      <Releve />
      <EnvoiDeLaListe jeu={jeu} calc={calc} />
      <EnvoiDeLaCuisine jeu={jeu} calc={calc} />
    </>
  );
}

function Releve() {
  useEffect(() => {
    const releve = () => {
      if (visible()) void relever();
    };
    releve();
    const t = setInterval(releve, MINUTE);
    document.addEventListener("visibilitychange", releve);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", releve);
    };
  }, []);
  return null;
}

function EnvoiDeLaListe({ jeu, calc }: { jeu: Jeu; calc: Calcul }) {
  const liste = useListeDeCourses(jeu, calc);
  const refs = useReferences()?.copie?.refs ?? null;
  const envoi = useMemo((): ListeEnvoyee | null => {
    if (!liste) return null;
    const restants = aAcheterEncore(liste.vue);
    return listePourLaBoite(
      restants.map(({ article: a, rayon }) => ({
        id: a.ligne.id,
        nom: a.ligne.nom,
        quantite: `${quantiteDeLArticle(a.ligne)}${a.aVerifier ? " (à vérifier : il en reste peut-être)" : ""}`,
        rayon,
      })),
      texteDeLaListe(
        restants.map((r) => r.article),
        refs,
        jourISO(new Date()),
      ),
    );
  }, [liste, refs]);
  useEnvoi(envoi?.version ?? null, () => envoyerLaListe(envoi!));
  return null;
}

function EnvoiDeLaCuisine({ jeu, calc }: { jeu: Jeu; calc: Calcul }) {
  const matiere = useMatiereDuSoir(jeu);
  const midi = useMidiCompte(jeu.catalogue, jourISO(new Date()));
  const fabriquer = useMemo(() => {
    if (!matiere || !midi) return null;
    return () => {
      const maintenant = new Date();
      const p = proposerDepuis(matiere, "diner", maintenant);
      return cuisinePourLaBoite(
        cuisineAEnvoyer({
          jeu,
          calc,
          rejeu: matiere.savoir.rejeu,
          evts: matiere.evts,
          cartes: [...p.cartes, ...p.presque, ...p.plus],
          pasCeMidi: midi.pasCeMidi,
          maintenant,
        }),
      );
    };
  }, [matiere, midi, jeu, calc]);
  useEnvoi(fabriquer, () => envoyerLaCuisine(fabriquer!()));
  return null;
}
