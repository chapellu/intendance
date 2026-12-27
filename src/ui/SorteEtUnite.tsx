// LA SORTE ET L'UNITÉ — T224.
//
// « J'ai ajouté des spaghetti et je me retrouve avec un doublon ; je ne peux ni
// choisir l'unité ni la sorte » (27/12). Les deux questions se posent au même
// endroit, à l'ajout comme sur une ligne déjà là, donc par le même composant.
//
// AUCUNE DES DEUX N'EST OBLIGATOIRE : l'emballage habituel est déjà choisi, et
// « Peu importe » est une réponse. Ajouter un paquet reste deux gestes.

import { useMemo, useState } from "react";
import { poidsConnu } from "../db/journal";
import { contenuDit, EMBALLAGES, lireContenu, motDuPaquet, sortesDe, unParUn } from "../ecrans/stock.vue";
import { contexte, type Evenement } from "../model/journal";
import { pluriel } from "../model/paquet";
import type { Catalogue, Quantite } from "../model/types";
import { Champ, Choix, Depliant, Note, Pile, Section } from "./kit";

const AUTRE = "autre…";
const SANS = "-";
const POIDS = "vrac (kg, L)";
const UN: Quantite = { amount: 1, unit: "pièce" };

export interface Saisie {
  /** `""` : peu importe. */
  variete: string;
  autre: boolean;
  /** `undefined` : l'emballage habituel ; `""` : au poids. */
  mot: string | undefined;
  contenu: string;
}

export interface Compte {
  variete: string;
  mot?: string;
  parUnite: Quantite | null;
}

/** L'unité et la sorte d'où l'on part : celles d'une ligne déjà là. */
interface Depart {
  variete?: string;
  mot?: string | undefined;
  parUnite?: Quantite | null;
}

/**
 * L'unité habituelle. LE POT ET LA TRANCHE D'ABORD : un pack de seize yaourts
 * comptait pour 1, et le jambon par paquets, quand on les mange un par un.
 *
 * Ce que l'app compte d'office pour cet ingrédient. */
function habitude(catalogue: Catalogue, journal: readonly Evenement[], id: string, liste: boolean) {
  const alias = catalogue.rayons.aliases[id] ?? id;
  const achat = poidsConnu(catalogue, journal, id) ?? contexte(catalogue).contenu(id);
  const piece = catalogue.rayons.pieces?.[alias];
  // T225 — SUR LA LISTE, ON ACHÈTE : le jambon pesé reste une barquette, le
  // pack de yaourts se dit en pots.
  if (piece && !(liste && achat?.unit === "g")) {
    const parAchat = achat?.unit === "g" ? Math.round(achat.amount / piece.grammes) : (achat?.amount ?? 1);
    return { mot: piece.mot, parUnite: UN, parAchat: Math.max(1, parAchat) };
  }
  return { mot: motDuPaquet(catalogue, alias) ?? undefined, parUnite: achat, parAchat: 1 };
}

export function useSaisie(
  catalogue: Catalogue | null,
  journal: readonly Evenement[] | null | undefined,
  id: string | null,
  depart: Depart = {},
  /** T225 — pour la liste de courses : l'unité habituelle est celle d'achat. */
  liste = false,
) {
  const usuel = useMemo(
    () => (id && catalogue && journal ? habitude(catalogue, journal, id, liste) : { mot: undefined, parUnite: null, parAchat: 1 }),
    [catalogue, journal, id, liste],
  );
  const neuve = (variete: string, depart: Depart): Saisie => ({
    variete,
    autre: false,
    mot: depart.mot,
    contenu: depart.mot === undefined ? "" : contenuDit(depart.parUnite ?? null),
  });
  const [saisie, setSaisie] = useState<Saisie>(() => neuve(depart.variete ?? "", depart));

  const lu = lireContenu(saisie.contenu);
  const poids = saisie.mot === "";
  const mot = saisie.mot ?? usuel.mot;
  // UN PAR UN : le pot, la tranche, la pièce n'ont pas de contenu à dire.
  const alUnite = !!catalogue && !!id && unParUn(catalogue, catalogue.rayons.aliases[id] ?? id, mot);
  const pese = lu?.unit === "g" || lu?.unit === "ml";
  // UN CONTENU ILLISIBLE NE S'ENREGISTRE PAS EN SILENCE : « une poignée » ferait
  // un paquet sans poids que personne n'a voulu.
  const pret = alUnite || (poids ? pese : !saisie.contenu.trim() || lu !== null);
  const compte = (): Compte => {
    const variete = saisie.variete.trim();
    if (alUnite) return { variete, mot: mot!, parUnite: UN };
    if (saisie.mot === undefined && !lu) return { variete, parUnite: null };
    return { variete, mot: mot ?? "paquet", parUnite: lu };
  };
  return {
    saisie,
    setSaisie,
    usuel,
    poids,
    alUnite,
    pret,
    compte,
    recommencer: (variete = "", avec: Depart = depart) => setSaisie(neuve(variete, avec)),
  };
}

export function SorteEtUnite({
  catalogue,
  journal,
  id,
  s,
  n,
  contenuDepart = null,
  sansMot = "Sans unité",
}: {
  catalogue: Catalogue;
  journal: readonly Evenement[];
  id: string;
  s: ReturnType<typeof useSaisie>;
  /** Combien on en compte : « 2 paquets ». */
  n: number;
  /** Ce que contient l'emballage d'aujourd'hui, repris dans le nouveau. */
  contenuDepart?: Quantite | null;
  /** Le nom de l'habitude sans emballage : « 2 kg », « paquets, boîtes ou pièces ». */
  sansMot?: string;
}) {
  const { saisie, setSaisie, usuel } = s;
  const connues = useMemo(() => sortesDe(catalogue, journal, id), [catalogue, journal, id]);
  const mot = saisie.mot ?? usuel.mot;
  const habituel = saisie.mot === undefined;
  const contenu = habituel && !saisie.contenu ? contenuDit(usuel.parUnite) : saisie.contenu;
  const unite = s.poids
    ? "En vrac"
    : !mot
      ? sansMot
      : `${pluriel(mot, n)}${!s.alUnite && contenu ? ` de ${contenu}` : ""}`;
  const motsProposes = [...new Set<string>([...(usuel.mot ? [usuel.mot] : []), POIDS, ...EMBALLAGES])];

  return (
    <Pile espace="m">
      <Depliant titre={unite} detail="Changer d’unité" force={s.poids}>
        <Choix
          nom="Compté en"
          valeur={s.poids ? POIDS : (mot ?? null)}
          choix={motsProposes.map((m) => ({ valeur: m, nom: m }))}
          // Revenir à l'habitude, c'est retrouver son contenu ; un autre
          // emballage n'a aucune raison de contenir autant.
          onChange={(v) => setSaisie({ ...saisie, mot: v === POIDS ? "" : v === usuel.mot ? undefined : v, contenu: v === POIDS || v === usuel.mot ? "" : contenuDit(contenuDepart) })}
        />
        {s.alUnite ? null : (
          <Section titre={s.poids ? "Combien en tout ?" : `Dans ${mot && FEMININS.has(mot) ? "une" : "un"} ${mot ?? "paquet"}`}>
            <Champ
              nom={s.poids ? "le poids en tout" : "le contenu"}
              invite={s.poids ? "350 g, 1,5 kg, 1 L" : (usuel.parUnite !== UN && contenuDit(usuel.parUnite)) || (usuel.mot === "pot" ? "16 pots" : usuel.mot === "tranche" ? "4 tranches" : "500 g, 1 L, 6 pièces")}
              valeur={saisie.contenu}
              onChange={(c) => setSaisie({ ...saisie, contenu: c })}
            />
            {!s.pret && saisie.contenu.trim() ? <Note>À écrire comme « 500 g » ou « 1 L ».</Note> : null}
          </Section>
        )}
      </Depliant>

      <QuelleSorte
        connues={connues}
        variete={saisie.variete}
        autre={saisie.autre}
        onChange={(variete, autre) => setSaisie({ ...saisie, variete, autre })}
      />
    </Pile>
  );
}

/** « Quelle sorte ? » — au stock, sur la liste, et devant un ticket (T226). */
export function QuelleSorte({
  connues,
  variete,
  autre,
  onChange,
}: {
  connues: readonly string[];
  variete: string;
  /** « autre… » est choisi : la sorte s'écrit. */
  autre: boolean;
  onChange: (variete: string, autre: boolean) => void;
}) {
  const sortes = variete && !autre && !connues.includes(variete) ? [variete, ...connues] : connues;
  const laquelle = (
    <Champ nom="la sorte ou la marque" invite="complètes, une marque…" valeur={variete} onChange={(v) => onChange(v, true)} />
  );
  if (!sortes.length)
    return (
      <Depliant titre="Préciser la sorte ou la marque" discret>
        {laquelle}
      </Depliant>
    );
  return (
    <Section titre="Quelle sorte ?">
      <Choix
        nom="Quelle sorte ?"
        valeur={autre ? AUTRE : variete || SANS}
        choix={[
          { valeur: SANS, nom: "Peu importe" },
          ...sortes.map((v) => ({ valeur: v, nom: v })),
          { valeur: AUTRE, nom: AUTRE },
        ]}
        onChange={(v) => onChange(v === SANS || v === AUTRE ? "" : v, v === AUTRE)}
      />
      {autre ? laquelle : null}
    </Section>
  );
}

const FEMININS = new Set(["boîte", "bouteille", "brique", "plaquette", "barquette", "tablette", "conserve", "botte", "tête"]);
