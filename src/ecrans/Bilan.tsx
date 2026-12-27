// Écran « Le mois » — lecture seule : ce qui a été jeté, les repas qu'un
// reste a servis, la part de légumes et de saison, le coût par part, contre les 30 jours d'avant. Voir `bilan.vue.ts`.
//
// Rien n'est demandé et rien n'est écrit : des phrases, ni graphique, ni score.

import { jourISO } from "../db";
import { useCatalogue, useJournal, usePlacard, useSemaine } from "../db/hooks";
import { useReferences } from "../db/references";
import { tableDesPrix } from "../model/cout";
import { sansLuiPasDePlat } from "../model/pause";
import { Corps } from "../ui/Coquille";
import { Note, Pile, Section, Titre, Vide } from "../ui/kit";
import { lotsQuiServent } from "../model/bilan";
import { vueDuBilan, type PhraseDeStat } from "./bilan.vue";

export function Bilan() {
  const { catalogue } = useCatalogue();
  const { calc } = useSemaine(catalogue);
  const journal = useJournal();
  const rejeu = usePlacard(catalogue);
  const references = useReferences();
  // Les références ont fini de charger (`undefined` avant) : sans cela, la ligne
  // du coût clignoterait au premier rendu.
  if (!catalogue || !journal || !calc || !rejeu || !references) return null;
  const maintenant = new Date();
  // Ce qui est périmé ne se met pas au menu : la suggestion ne le compte pas.
  const frais = calc.depot.initiales.filter((l) => !calc.depot.perime(l, maintenant));
  const prix = tableDesPrix(references.copie?.refs, journal, catalogue);
  const enStock = new Set([...rejeu.parIngredient].filter(([, e]) => e.lots.length > 0).map(([id]) => id));
  const vue = vueDuBilan(journal, catalogue, jourISO(maintenant), lotsQuiServent(frais, catalogue), {
    prix,
    central: sansLuiPasDePlat(catalogue),
    enStock,
  });
  return (
    <Corps plat>
      <Pile>
        <Titre>Le mois</Titre>
        {vue.vide ? (
          <Vide>{vue.phraseVide}</Vide>
        ) : (
          <>
            {vue.jete ? <Stat s={vue.jete} /> : null}
            {vue.restes ? <Stat s={vue.restes} /> : null}
            {vue.legumes ? <Stat s={vue.legumes} /> : null}
            {vue.saison ? <Stat s={vue.saison} /> : null}
            {vue.cout ? <Stat s={vue.cout} /> : null}
            {vue.suggestions.length ? (
              <Section titre="À essayer">
                <Pile espace="s">
                  {vue.suggestions.map((t) => (
                    <Note key={t}>{t}</Note>
                  ))}
                </Pile>
              </Section>
            ) : null}
          </>
        )}
      </Pile>
    </Corps>
  );
}

function Stat({ s }: { s: PhraseDeStat }) {
  return (
    <Section titre={s.titre}>
      <Pile espace="s">
        <Note>{s.constat}</Note>
        <Note>{s.comparaison}</Note>
      </Pile>
    </Section>
  );
}
