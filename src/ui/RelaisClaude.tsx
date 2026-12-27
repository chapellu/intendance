// Le relais de la boîte aux lettres — T216. Monté une fois, sous la coquille ;
// il ne rend rien.
//
// QUAND RELEVER. À l'ouverture et au retour au premier plan — c'est ce qui
// marche sur un iPhone, où une app de l'écran d'accueil suspendue ne relève
// rien —, et chaque minute tant que l'app est visible. Aucune promesse de
// notification : l'écran des propositions dit l'heure de la dernière relève.
//
// QUAND ENVOYER LA LISTE. Quand elle change, une fois par minute au plus, et
// au retour au premier plan si le dernier envoi n'est pas passé. Une version
// déjà reçue par la boîte ne repart pas (`envoyerLaListe`).
//
// ÉTEINT, IL NE CALCULE RIEN : la liste n'est calculée ici que si
// l'interrupteur est allumé et qu'une clé est là.

import { useEffect, useMemo, useRef } from "react";
import { jourISO } from "../db";
import { envoyerLaListe, relever, useClaude } from "../db/boite";
import { useReferences } from "../db/references";
import { aAcheterEncore, nomDeLArticle, quantiteDeLArticle, texteDeLaListe } from "../ecrans/courses.vue";
import { useListeDeCourses } from "../ecrans/useListe";
import { listePourLaBoite, type ListeEnvoyee } from "../model/boite";
import type { Calcul } from "../model/calcul";
import type { Jeu } from "../model/jeu";

const MINUTE = 60_000;

export function RelaisClaude({ jeu, calc }: { jeu: Jeu; calc: Calcul }) {
  const etat = useClaude();
  if (!etat?.actif || !etat.aUneCle) return null;
  return <Relais jeu={jeu} calc={calc} />;
}

function Relais({ jeu, calc }: { jeu: Jeu; calc: Calcul }) {
  const liste = useListeDeCourses(jeu, calc);
  const refs = useReferences()?.copie?.refs ?? null;
  const envoi = useMemo((): ListeEnvoyee | null => {
    if (!liste) return null;
    const restants = aAcheterEncore(liste.vue);
    return listePourLaBoite(
      restants.map(({ article: a, rayon }) => ({
        id: a.ligne.id,
        nom: nomDeLArticle(a),
        quantite: quantiteDeLArticle(a.ligne),
        rayon,
      })),
      texteDeLaListe(
        restants.map((r) => r.article),
        refs,
        jourISO(new Date()),
      ),
    );
  }, [liste, refs]);

  // La dernière liste calculée, pour le retour au premier plan.
  const courante = useRef<ListeEnvoyee | null>(null);
  courante.current = envoi;
  const dernierEnvoi = useRef(0);

  useEffect(() => {
    const visible = () => document.visibilityState === "visible";
    const releve = () => {
      if (visible()) void relever();
    };
    const auRetour = () => {
      if (!visible()) return;
      void relever();
      if (courante.current) void envoyerLaListe(courante.current);
    };
    releve();
    const t = setInterval(releve, MINUTE);
    document.addEventListener("visibilitychange", auRetour);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", auRetour);
    };
  }, []);

  const version = envoi?.version;
  useEffect(() => {
    if (!version) return;
    const attente = Math.max(0, dernierEnvoi.current + MINUTE - Date.now());
    const t = setTimeout(() => {
      dernierEnvoi.current = Date.now();
      if (courante.current) void envoyerLaListe(courante.current);
    }, attente);
    return () => clearTimeout(t);
  }, [version]);

  return null;
}
