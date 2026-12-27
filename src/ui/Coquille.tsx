// La coquille — ce qui ne change jamais d'un écran à l'autre.
//
// La direction « Le comptoir » lui donne un rôle précis : la barre du bas
// appartient à la COQUILLE, pas à la facette. C'est la seule chose qui ne bouge
// jamais, et c'est tout ce qu'on lui demande. Une facette en sommeil (le jardin
// en janvier) y reste listée, sans chiffre — on ne la désinstalle pas.
//
// La sous-navigation de cuisine, elle, appartient à la facette : elle n'existe
// que dans ses quatre vues courtes, et disparaît au cockpit comme au jardin.

import { useEffect, useRef, type ReactNode } from "react";
import { JOURS_VISIBLES } from "../nav/jours";
import { chemin, dansBudget, dansCuisine, ENTREE_CUISINE, type Route } from "../nav/routes";
import { aller } from "../nav/useRoute";
import { MiseAJour } from "./MiseAJour";

interface Onglet {
  route: Route;
  nom: string;
  pastille?: number;
}

/** Les écrans qui sont encore « Proposer », vus de la sous-navigation.
 *  « Ce soir » en est (T128) : c'est la même question — qu'est-ce qu'on fait —
 *  posée pour un seul dîner, et l'ouverture du fil la pose en premier. */
const EN_PASSE: ReadonlySet<Route["ecran"]> = new Set<Route["ecran"]>(["poser", "parts", "ce-soir"]);

/**
 * Le répertoire — T81. LE MÊME ONGLET DANS LES DEUX SOUS-NAVIGATIONS, ET
 * TOUJOURS LE DERNIER.
 *
 * T81 refusait d'en faire « un cinquième onglet par défaut » au motif qu'un
 * onglet annonce un MODE, et c'est vrai : celui-ci annonce le seul mode de la
 * cuisine qui ne décide rien. La demande du 16/10 a tranché pour la
 * sous-navigation, pas pour la barre du bas — une facette de plus aurait mis le
 * répertoire au rang du jardin, alors qu'il n'est qu'une autre façon de
 * regarder les plats de la cuisine.
 *
 * DERNIER, parce que les quatre autres sont une BOUCLE — on propose, on relit
 * ce qu'on a posé, on regarde le stock, on fait les courses — et que celui-ci
 * n'en fait pas partie. Le glisser au milieu couperait le geste en deux ; en
 * bout de rangée, il se lit comme ce qu'il est : à côté.
 *
 * « RECETTES » ET PAS « RÉPERTOIRE » : c'est le mot de la demande (« a summary
 * view of recipes »), et c'est le plus court des deux dans une rangée qui
 * défile déjà sur 390 px. Le ticket garde son nom ; l'onglet prend celui du
 * foyer.
 */
const REPERTOIRE: { route: Route; nom: string } = { route: { ecran: "repertoire" }, nom: "Recettes" };

/** Les vues de la cuisine quand les jours sont là : trois lectures du calendrier
 *  et la liste qui en tombe. */
const SOUS_NAV_JOURS: { route: Route; nom: string }[] = [
  { route: { ecran: "aujourdhui" }, nom: "Aujourd’hui" },
  { route: { ecran: "semaine" }, nom: "La semaine" },
  { route: { ecran: "prevoir" }, nom: "À prévoir" },
  { route: { ecran: "courses" }, nom: "Courses" },
  REPERTOIRE,
];

/**
 * Les vues de la cuisine sans les jours — voir `nav/jours.ts`.
 *
 * UNE BOUCLE PLUTÔT QU'UN CALENDRIER : ce qu'on a (Stock), ce qu'on peut en
 * faire (Proposer), ce qu'on a décidé (Posés), ce qu'il faut aller chercher
 * (Courses). L'inventaire n'était jusqu'ici atteignable que par le lien « à
 * vérifier » d'une carte, c'est-à-dire seulement quand l'app avait un doute —
 * alors que c'est l'écran autour duquel le foyer veut tourner.
 *
 * « POSÉS » EST ARRIVÉ QUATRIÈME, LE 21/09, ET IL MANQUAIT DEPUIS T88. Trois
 * onglets disaient ce qu'on a, ce qu'on peut faire et ce qu'il faut acheter —
 * aucun ne disait ce qu'on a DÉCIDÉ. En éteignant l'agenda on avait éteint le
 * seul écran qui nommait les plats posés, et ce qui restait les comptait sans
 * jamais les dire : « 2/14 répondus », « 12 repas à poser ». D'où le retour,
 * mot pour mot : « I've selected 3 recipes but I have nowhere to check them. »
 *
 * IL SE PLACE APRÈS « PROPOSER », parce que c'est l'ordre du geste : on
 * propose, puis on relit ce qu'on a posé. Le mettre en tête ouvrirait la
 * cuisine sur une liste vide tant qu'on n'a rien décidé.
 */
const SOUS_NAV_STOCK: { route: Route; nom: string }[] = [
  { route: { ecran: "fil" }, nom: "Repas" },
  { route: { ecran: "poses" }, nom: "Prévus" },
  { route: { ecran: "stock" }, nom: "Stock" },
  { route: { ecran: "courses" }, nom: "Courses" },
  REPERTOIRE,
];

const SOUS_NAV = JOURS_VISIBLES ? SOUS_NAV_JOURS : SOUS_NAV_STOCK;

/**
 * Les vues du budget. « LE MOIS » D'ABORD : c'est la question qu'on vient
 * poser — combien reste-t-il pour épargner — et les deux autres sont les
 * lignes qui la remplissent. Les provisions avant les enveloppes, parce que
 * c'est ce qu'aucune appli bancaire ne fait, et la raison d'être de la facette.
 */
const SOUS_NAV_BUDGET: { route: Route; nom: string }[] = [
  { route: { ecran: "budget" }, nom: "Le mois" },
  { route: { ecran: "provisions" }, nom: "Provisions" },
  { route: { ecran: "enveloppes" }, nom: "Enveloppes" },
  // L'ÉPARGNE APRÈS CE QU'ON DÉPENSE : elle reçoit ce que les trois premières
  // laissent — le stock qui dort, et la capacité de chaque mois.
  { route: { ecran: "epargne" }, nom: "Épargne" },
  // LE RÉEL EN DERNIER : les trois premiers disent le budget qu'on ÉCRIT, celui-ci
  // le confronte à ce qui s'est passé. Il n'a de sens qu'une fois les autres
  // remplis.
  { route: { ecran: "releves" }, nom: "Relevés" },
];

export interface Pastilles {
  /** Ce qui attend une réponse côté cuisine : offres et gamelles. */
  cuisine: number;
  /** Ce que la journée réclame, toutes facettes confondues. */
  cockpit: number;
}

export function Coquille({
  route,
  titre,
  sous,
  pastilles,
  children,
}: {
  route: Route;
  /** Le titre de la facette, quand elle en a un. */
  titre?: string;
  sous?: string;
  pastilles: Pastilles;
  children: ReactNode;
}) {
  const cuisine = dansCuisine(route);

  return (
    <div className="coquille">
      {cuisine && titre ? (
        <>
          {/* Le sous-titre EST un agenda : « semaine du 17 au 23 septembre »
              n'a pas d'autre contenu que la fenêtre de sept jours. Il part
              avec elle, et la tête avec lui : « Cuisine » et « Cockpit » sont
              déjà dans la barre du bas, allumés. */}
          {sous && JOURS_VISIBLES ? (
            <div className="co-tete">
              <div>
                <div className="titre">{titre}</div>
                <div className="sous">{sous}</div>
              </div>
            </div>
          ) : null}
          <nav className="co-sousnav" aria-label="Vues de la cuisine">
            {SOUS_NAV.map((o) => (
              <Lien
                key={o.route.ecran}
                onglet={{ ...o, ...(o.route.ecran === "prevoir" ? { pastille: pastilles.cuisine } : {}) }}
                // « Proposer » reste allumé pendant toute la passe, pas
                // seulement sur son ouverture : `poser` et `parts` sont des
                // détours du même geste, et un onglet qui s'éteint sous le doigt
                // fait croire qu'on a quitté ce qu'on était en train de faire.
                actif={
                  route.ecran === o.route.ecran ||
                  (o.route.ecran === "fil" && EN_PASSE.has(route.ecran)) ||
                  // T216 — la boîte aux lettres s'ouvre depuis les courses.
                  (o.route.ecran === "courses" && route.ecran === "claude") ||
                  // Ce qu'on sait faire s'ouvre depuis le répertoire.
                  (o.route.ecran === "repertoire" && route.ecran === "savoir-faire")
                }
              />
            ))}
          </nav>
        </>
      ) : null}

      {dansBudget(route) ? (
        <>
          <nav className="co-sousnav bu-sousnav" aria-label="Vues du budget">
            {SOUS_NAV_BUDGET.map((o) => (
              <Lien
                key={o.route.ecran}
                onglet={o}
                // UN PROJET DÉTAILLÉ EST UNE PAGE DE L'ÉPARGNE : l'onglet reste allumé.
                actif={route.ecran === o.route.ecran || (route.ecran === "projet" && o.route.ecran === "epargne")}
              />
            ))}
          </nav>
        </>
      ) : null}

      {children}

      <MiseAJour />

      <nav className="co-barre" aria-label="Rubriques">
        <Facette
          nom="Cockpit"
          couleur="var(--color-neutral-500)"
          actif={route.ecran === "cockpit"}
          pastille={pastilles.cockpit}
          onClick={() => aller({ ecran: "cockpit" })}
        />
        <Facette
          nom="Cuisine"
          couleur="var(--color-accent)"
          actif={cuisine}
          // SANS LES JOURS, LA PASTILLE NE COMPTE PLUS RIEN D'ATTEIGNABLE. Elle
          // annonçait les offres et les gamelles d'« À prévoir », qui sont des
          // objets de calendrier — une gamelle est le midi de demain pris sur le
          // dîner de ce soir. L'écran étant éteint, le chiffre n'ouvrirait plus
          // rien, ce qui est pire que de compter faux.
          pastille={JOURS_VISIBLES ? pastilles.cuisine : 0}
          onClick={() => aller(ENTREE_CUISINE)}
        />
        <Facette
          nom="Jardin"
          couleur="var(--color-accent-2)"
          actif={route.ecran === "jardin"}
          pastille={0}
          onClick={() => aller({ ecran: "jardin" })}
        />
        {/* LE BUDGET N'A PAS D'ACCENT À LUI. Le système de design n'en porte
            que deux, et ils sont pris ; on n'en invente pas un ici (voir l'en-tête
            d'`organic.css`). Il prend le neutre le plus sombre : c'est la
            facette des chiffres, pas celle de la saison. */}
        <Facette
          nom="Budget"
          couleur="var(--color-neutral-800)"
          actif={dansBudget(route)}
          pastille={0}
          onClick={() => aller({ ecran: "budget" })}
        />
      </nav>
    </div>
  );
}

/** Un onglet de sous-navigation. C'est une VRAIE ancre : le pouce peut la
 *  garder appuyée pour copier le lien, et le geste de retour d'iOS la connaît. */
function Lien({ onglet, actif }: { onglet: Onglet; actif: boolean }) {
  const lien = useRef<HTMLAnchorElement>(null);
  // Les cinq vues du budget débordent : l'onglet allumé ne reste pas coupé au bord.
  useEffect(() => {
    if (actif) lien.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [actif]);
  return (
    <a
      ref={lien}
      href={chemin(onglet.route)}
      className={actif ? "actif" : ""}
      aria-current={actif ? "page" : undefined}
    >
      <span>{onglet.nom}</span>
      {onglet.pastille ? <span className="co-pastille">{onglet.pastille}</span> : null}
    </a>
  );
}

function Facette({
  nom,
  couleur,
  actif,
  pastille,
  onClick,
}: {
  nom: string;
  couleur: string;
  actif: boolean;
  pastille: number;
  onClick: () => void;
}) {
  return (
    <button className={actif ? "actif" : ""} onClick={onClick} aria-current={actif ? "page" : undefined}>
      <span className="point" style={{ background: couleur }} />
      <span>{nom}</span>
      {pastille ? <span className="co-pastille">{pastille}</span> : null}
    </button>
  );
}

/** Le corps d'un écran : la seule zone qui défile. */
export const Corps = ({ plat = false, children }: { plat?: boolean; children: ReactNode }) => (
  <div className={`co-corps${plat ? " plat" : ""}`}>{children}</div>
);
