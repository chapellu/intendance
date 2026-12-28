// Les écrans du budget — « Le mois », « Provisions », « Enveloppes ». L'épargne
// a son fichier (`Epargne.tsx`), les relevés le leur.
//
// CE QUE CETTE PREMIÈRE VERSION NE FAIT PAS, et il faut le lire avant de la
// compléter : elle ne lit AUCUN relevé bancaire. Tout ce qu'elle montre est le
// budget tel qu'on l'a ÉCRIT — le mois type — et non le mois tel qu'il s'est
// passé. L'import des relevés bancaires viendra le comparer ; il n'a pas
// besoin d'exister pour que la question « combien puis-je épargner ? » se pose.
//
// Tout ce que les écrans DISENT vit dans `budget.vue.ts` ; ce fichier dessine
// et saisit.

import { useState, type ReactNode } from "react";
import {
  CATEGORIES,
  DIT_NATURE,
  enSaisie,
  estProvision,
  euros,
  FREQUENCES,
  lireMontant,
  NATURES,
  NOM_CATEGORIE,
  NOM_FREQUENCE,
  NOM_NATURE,
  NATURE_PROPOSEE,
  parMois,
  prochaine,
  type Categorie,
  type Echeance,
  type Enveloppe,
  type Frequence,
  type Nature,
  type Revenu,
} from "../model/budget";
import { useLiveQuery } from "dexie-react-hooks";
import { base, jourISO } from "../db";
import { lireAchatsTickets } from "../db/achatsTickets";
import {
  nouvelId,
  poserEcheance,
  poserEnveloppe,
  poserRevenus,
  poserDepart,
  poserLieu,
  releverSolde,
  retirerEcheance,
  retirerEnveloppe,
  useBudget,
  type DonneesBudget,
  type Lieu,
} from "../db/budget";
import { chemin } from "../nav/routes";
import { Corps } from "../ui/Coquille";
import { Bouton, Feuille as FeuilleDuKit, Note, Pile, Vide } from "../ui/kit";
import { dans, dateCourte, MOT_ETAT, nomDuMois, vueDesCourses, vueDesProvisions, vueDuMois } from "./budget.vue";

const aujourdhui = (): string => jourISO(new Date());

/** Les trois écrans attendent la base de la même façon : rien plutôt qu'un
 *  zéro provisoire. */
function AvecBudget({ children }: { children: (d: DonneesBudget) => ReactNode }) {
  const d = useBudget();
  if (!d) return <Corps plat><div className="co-note">chargement…</div></Corps>;
  return <Corps plat>{children(d)}</Corps>;
}

/* ═════════════════════════════════════════════════════════════════ LE MOIS */

export function BudgetMois() {
  return <AvecBudget>{(d) => <Mois d={d} />}</AvecBudget>;
}

function Mois({ d }: { d: DonneesBudget }) {
  const jour = aujourdhui();
  const v = vueDuMois(d, jour);
  const [revenu, setRevenu] = useState<Revenu | "nouveau" | null>(null);

  return (
    <>
      <div className="co-kicker">Le mois type</div>
      <div className={`bu-capacite${v.mois.capacite < 0 ? " negatif" : ""}`}>
        <div className="k">Reste pour épargner</div>
        <div className="n" data-test="capacite">{euros(v.mois.capacite)}</div>
        {v.pctCapacite !== null ? <div className="k">{v.pctCapacite} % des revenus</div> : null}
      </div>
      <p className="co-note">{v.phrase}</p>

      {/* LA BARRE EST UNE PART DES REVENUS, PAS DES DÉPENSES. C'est la seule
          lecture qui fasse apparaître l'épargne comme un poste à part entière,
          à côté des trois autres, au lieu d'un reste qu'on découvre à la fin. */}
      {v.mois.revenus > 0 ? <Barre v={v} /> : null}

      <Section titre="Revenus" action="+ Revenu" onAction={() => setRevenu("nouveau")}>
        {d.revenus.length ? (
          d.revenus.map((r) => (
            <Ligne key={r.id} nom={r.nom} montant={euros(r.montant)} onClick={() => setRevenu(r)} />
          ))
        ) : (
          <div className="co-vide">Salaires, allocations, loyers perçus : ce qui rentre chaque mois, net.</div>
        )}
      </Section>

      {/* LA PART DES DÉPENSES D'ABORD, ET ELLE FAIT 100 : c'est la question
          « quelle part de ce que je dépense est contrainte, réglable, choisie ».
          La part des revenus suit, en petit — c'est elle que la barre du haut
          dessine, avec l'épargne. */}
      <Section titre="Dépenses, par nature">
        {v.parts.map((p) => {
          const poste = v.mois.postes[p.nature];
          return (
            <div key={p.nature} className={`bu-poste ${p.nature}`}>
              <div className="tete">
                <span className="nom">{NOM_NATURE[p.nature]}</span>
                <span className="v">
                  {euros(p.total)}
                  {p.pctDepenses !== null ? <span className="pct"> · {p.pctDepenses} %</span> : null}
                </span>
              </div>
              {p.pctDepenses !== null ? (
                <div className="parts">
                  {p.pctDepenses} % des dépenses{p.pct !== null ? ` · ${p.pct} % des revenus` : ""}
                </div>
              ) : null}
              <div className="detail">
                {[
                  poste.fixes ? `${euros(poste.fixes)} de charges fixes` : null,
                  poste.provisions ? `${euros(poste.provisions)} de provisions` : null,
                  poste.enveloppes ? `${euros(poste.enveloppes)} d’enveloppes` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || DIT_NATURE[p.nature]}
              </div>
            </div>
          );
        })}
      </Section>

      {v.mois.categories.length ? (
        <Section titre="Par catégorie">
          {v.mois.categories.map((c) => (
            <Ligne key={c.categorie} nom={NOM_CATEGORIE[c.categorie]} montant={euros(c.total)} />
          ))}
        </Section>
      ) : null}

      {v.prov.lignes.length ? (
        <a className="co-appel" href={chemin({ ecran: "provisions" })}>
          {/* SUR LE COMPTE COURANT, ON NE VIRE RIEN : on garde. */}
          {d.lieu === "courant"
            ? `Provisions : ${euros(v.prov.conseille)} à garder sur le compte ce mois-ci.`
            : v.rattrapage > 0
              ? `Provisions : ${euros(v.prov.conseille)} à virer ce mois-ci (${euros(v.prov.regime)} en régime).`
              : `Provisions : ${euros(v.prov.regime)} à virer chaque mois sur le compte dédié.`}
        </a>
      ) : null}

      {/* CE QUI RESTE N'EST PAS ENCORE DE L'ÉPARGNE : sans destination, il reste
          sur le compte courant. L'écran Épargne lui en donne une. */}
      {v.mois.capacite > 0 ? (
        <a className="co-appel" href={chemin({ ecran: "epargne" })}>
          Où vont ces {euros(v.mois.capacite)} ? Les projets et ce qui dort sur le compte →
        </a>
      ) : null}

      {revenu ? (
        <FeuilleRevenu
          revenu={revenu === "nouveau" ? null : revenu}
          tous={d.revenus}
          onFerme={() => setRevenu(null)}
        />
      ) : null}
    </>
  );
}

function Barre({ v }: { v: ReturnType<typeof vueDuMois> }) {
  const sur = Math.max(v.mois.revenus, v.mois.depenses);
  const largeur = (x: number) => `${Math.max(0, (x * 100) / sur)}%`;
  return (
    <div className="bu-barre" aria-hidden="true">
      {v.parts.map((p) => (p.total > 0 ? <span key={p.nature} className={p.nature} style={{ width: largeur(p.total) }} /> : null))}
      {v.mois.capacite > 0 ? <span className="epargne" style={{ width: largeur(v.mois.capacite) }} /> : null}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════ PROVISIONS */

export function BudgetProvisions() {
  return <AvecBudget>{(d) => <ProvisionsEcran d={d} />}</AvecBudget>;
}

function ProvisionsEcran({ d }: { d: DonneesBudget }) {
  const jour = aujourdhui();
  const v = vueDesProvisions(d, jour);
  const [edite, setEdite] = useState<Echeance | "nouvelle" | null>(null);
  const [releve, setReleve] = useState(false);
  const mensuelles = d.echeances.filter((e) => !estProvision(e));

  return (
    <>
      <div className="co-kicker">{v.lieu === "courant" ? "Sur le compte courant" : "Le compte des provisions"}</div>
      {/* PAS DE CHIFFRES AVANT D'AVOIR COMMENCÉ : ils parleraient d'un livret ou
          d'un compte qu'on n'a pas encore choisi. Le mode d'emploi les remplace. */}
      {!d.solde && v.prov.lignes.length ? null : v.lieu === "courant" ? (
        // SUR LE COMPTE COURANT, ON NE VIRE RIEN : on réserve. La case qui
        // compte est la troisième — ce qu'on peut dépenser sans toucher à
        // l'argent des factures à venir.
        <div className="bu-chiffres">
          <button className="bu-chiffre" onClick={() => setReleve(true)}>
            <span className="k">Sur le compte</span>
            <span className="n">{d.solde ? euros(v.releve.montant) : "—"}</span>
            <span className={`q${v.releve.perime ? " perime" : ""}`}>{v.releve.quand ?? "toucher pour relever"}</span>
          </button>
          <div className="bu-chiffre">
            <span className="k">Réservé</span>
            <span className="n" data-test="reserve">{euros(v.prov.requis)}</span>
            <span className="q">aux factures à venir</span>
          </div>
          <div className={`bu-chiffre fort${v.disponible !== null && v.disponible < 0 ? " negatif" : ""}`}>
            <span className="k">Vraiment disponible</span>
            <span className="n" data-test="disponible">{v.disponible === null ? "—" : euros(v.disponible)}</span>
            <span className="q">à garder ce mois-ci : {euros(v.prov.conseille)}</span>
          </div>
        </div>
      ) : (
      <div className="bu-chiffres">
        <button className="bu-chiffre" onClick={() => setReleve(true)}>
          <span className="k">Solde relevé</span>
          <span className="n">{d.solde ? euros(v.releve.montant) : "—"}</span>
          <span className={`q${v.releve.perime ? " perime" : ""}`}>{v.releve.quand ?? "toucher pour relever"}</span>
        </button>
        <div className="bu-chiffre">
          <span className="k">Devrait y avoir</span>
          <span className="n">{euros(v.prov.requis)}</span>
          <span className="q">aujourd’hui</span>
        </div>
        <div className="bu-chiffre fort">
          <span className="k">À virer ce mois-ci</span>
          <span className="n" data-test="conseille">{euros(v.prov.conseille)}</span>
          <span className="q">régime : {euros(v.prov.regime)}/mois</span>
        </div>
      </div>
      )}
      <p className="co-note">
        {v.phrase}
        {v.releve.perime ? " Le relevé date : mets-le à jour avant de te fier à l’écart." : ""}
      </p>

      {/* LE MODE D'EMPLOI, TANT QU'ON N'A PAS COMMENCÉ. Ajouter des échéances
          ne suffit pas : sans livret ni virement, l'app n'a rien à suivre — et
          c'est précisément la question qui revenait, « j'ai ajouté les
          échéances, et maintenant ? ». */}
      {!d.solde && v.prov.lignes.length ? (
        <ModeEmploi
          regime={v.prov.regime}
          conseille={v.prov.conseille}
          lieu={d.lieu ?? "courant"}
          onCommencer={(lieu) => void poserLieu(lieu).then(() => setReleve(true))}
        />
      ) : null}

      <Section titre="Échéances" action="+ Échéance" onAction={() => setEdite("nouvelle")}>
        {v.prov.lignes.length ? (
          v.prov.lignes.map((l) => (
            <button key={l.echeance.id} className={`bu-provision ${l.etat}`} onClick={() => setEdite(l.echeance)}>
              <div className="tete">
                <span className="nom">{l.echeance.nom}</span>
                <span className="v">{euros(l.echeance.montant)}</span>
              </div>
              <div className="quand">
                {dateCourte(l.prochaine, jour)}, {dans(l.dans)} · {NOM_FREQUENCE[l.echeance.tousLes].toLowerCase()}
              </div>
              {l.horsProvision ? (
                <div className="hors">
                  Trop proche pour être mise de côté : celle-ci se paie comme d’habitude. On prépare celle du{" "}
                  {dateCourte(l.cible, jour)}.
                </div>
              ) : null}
              <div className="jauge" aria-hidden="true">
                <span style={{ width: `${Math.min(100, (l.couvert * 100) / l.echeance.montant)}%` }} />
                <i style={{ left: `${Math.min(100, (l.requis * 100) / l.echeance.montant)}%` }} />
              </div>
              <div className="pied">
                <span className="etat">{MOT_ETAT[l.etat]}</span>
                <span>
                  {euros(l.couvert)} de côté
                  {l.etat === "a-rattraper" ? ` · il en faudrait ${euros(l.requis)}` : ""} ·{" "}
                  {l.conseille > 0 ? `${euros(l.conseille)} ce mois-ci` : "rien à virer"}
                </span>
              </div>
            </button>
          ))
        ) : (
          <div className="co-vide">
            L’eau au trimestre, la taxe foncière, les assurances, l’impôt : tout ce qui ne tombe pas chaque mois
            mais dont on connaît le montant et la date.
          </div>
        )}
      </Section>

      {v.plusLourd ? (
        <Section titre="Les douze prochains mois">
          <div className="bu-calendrier">
            {v.calendrier.map((m) => (
              <div key={m.mois} className={`mois${m === v.plusLourd ? " lourd" : ""}`}>
                <span className="nom">{nomDuMois(m.mois, jour)}</span>
                <span className="quoi">{m.echeances.map((x) => x.echeance.nom).join(", ") || "—"}</span>
                <span className="v">{m.total ? euros(m.total) : ""}</span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      <Section titre="Charges mensuelles">
        {mensuelles.length ? (
          mensuelles.map((e) => (
            <Ligne key={e.id} nom={e.nom} montant={`${euros(e.montant)}/mois`} onClick={() => setEdite(e)} />
          ))
        ) : (
          <div className="co-vide">
            Le prêt, la crèche, les abonnements : une échéance « tous les mois » se range ici. Elle compte dans le
            mois type, pas dans le compte des provisions.
          </div>
        )}
      </Section>

      {edite ? <FeuilleEcheance echeance={edite === "nouvelle" ? null : edite} onFerme={() => setEdite(null)} /> : null}
      {releve ? <FeuilleSolde d={d} onFerme={() => setReleve(false)} /> : null}
    </>
  );
}

/* ══════════════════════════════════════════════════════════════ ENVELOPPES */

export function BudgetEnveloppes() {
  return <AvecBudget>{(d) => <EnveloppesEcran d={d} />}</AvecBudget>;
}

function EnveloppesEcran({ d }: { d: DonneesBudget }) {
  const [edite, setEdite] = useState<Enveloppe | "nouvelle" | null>(null);
  const total = d.enveloppes.reduce((s, e) => s + e.montant, 0);
  const achats = useLiveQuery(() => lireAchatsTickets(base), []);
  const courses = achats ? vueDesCourses(d.enveloppes, achats, jourISO(new Date())) : null;

  return (
    <>
      <div className="co-kicker">Les plafonds du mois</div>
      <div className="bu-capacite petit">
        <div className="k">Enveloppes</div>
        <div className="n">{euros(total)}</div>
        <div className="k">par mois</div>
      </div>
      <p className="co-note">
        Ce qui varie d’un mois sur l’autre — courses, essence, sorties — a un plafond qu’on se fixe. Ce sont les seuls
        postes qu’on peut serrer du jour au lendemain.
      </p>

      {NATURES.map((n) => {
        const liste = d.enveloppes.filter((e) => e.nature === n).sort((a, b) => b.montant - a.montant);
        if (!liste.length) return null;
        return (
          <Section key={n} titre={NOM_NATURE[n]}>
            {liste.map((e) => (
              <Ligne
                key={e.id}
                nom={e.nom}
                sous={NOM_CATEGORIE[e.categorie]}
                montant={euros(e.montant)}
                onClick={() => setEdite(e)}
              />
            ))}
          </Section>
        );
      })}

      {courses ? (
        <Section titre="Les courses, d’après les tickets">
          <Note>{courses.texte}</Note>
        </Section>
      ) : null}

      <Pile>
        {!d.enveloppes.length ? <Vide>Aucune enveloppe pour l’instant.</Vide> : null}
        <Bouton variante="primaire" large onClick={() => setEdite("nouvelle")}>
          + Enveloppe
        </Bouton>
      </Pile>

      {edite ? <FeuilleEnveloppe enveloppe={edite === "nouvelle" ? null : edite} onFerme={() => setEdite(null)} /> : null}
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════ BRIQUES */

export function Section({
  titre,
  action,
  onAction,
  children,
}: {
  titre: string;
  action?: string;
  onAction?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="bu-section">
      <div className="bu-section-tete">
        <div className="co-kicker">{titre}</div>
        {action ? (
          <button className="btn btn-ghost" onClick={onAction}>
            {action}
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function Ligne({ nom, sous, montant, onClick }: { nom: string; sous?: string; montant: string; onClick?: () => void }) {
  const corps = (
    <>
      <span className="nom">
        {nom}
        {sous ? <span className="sous">{sous}</span> : null}
      </span>
      <span className="v">{montant}</span>
    </>
  );
  return onClick ? (
    <button className="bu-ligne" onClick={onClick}>
      {corps}
    </button>
  ) : (
    <div className="bu-ligne">{corps}</div>
  );
}

/* ═══════════════════════════════════════════════════════════════ SAISIES */

export function Feuille({ titre, onFerme, children }: { titre: string; onFerme: () => void; children: ReactNode }) {
  return (
    <FeuilleDuKit titre={titre} onFerme={onFerme}>
      <div className="bu-feuille">{children}</div>
    </FeuilleDuKit>
  );
}

export function Champ({ nom, children }: { nom: string; children: ReactNode }) {
  return (
    <label className="bu-champ">
      <span>{nom}</span>
      {children}
    </label>
  );
}

export function ChampMontant({ nom, valeur, onChange }: { nom: string; valeur: string; onChange: (v: string) => void }) {
  const invalide = valeur !== "" && lireMontant(valeur) === null;
  return (
    <Champ nom={nom}>
      <input
        inputMode="decimal"
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0"
        aria-invalid={invalide || undefined}
      />
      {invalide ? <em>Un montant en euros, par exemple 180 ou 83,50.</em> : null}
    </Champ>
  );
}

export function ChoixNature({ valeur, onChange }: { valeur: Nature; onChange: (n: Nature) => void }) {
  return (
    <div className="bu-champ">
      <span>Nature</span>
      <div className="aj-puces">
        {NATURES.map((n) => (
          <button
            key={n}
            type="button"
            className={`aj-puce${n === valeur ? " bu-choisie" : ""}`}
            aria-pressed={n === valeur}
            onClick={() => onChange(n)}
          >
            {NOM_NATURE[n]}
          </button>
        ))}
      </div>
      <em className="dit">{DIT_NATURE[valeur]}</em>
    </div>
  );
}

export function ChoixCategorie({ valeur, onChange }: { valeur: Categorie; onChange: (c: Categorie) => void }) {
  return (
    <Champ nom="Catégorie">
      <select value={valeur} onChange={(e) => onChange(e.target.value as Categorie)}>
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {NOM_CATEGORIE[c]}
          </option>
        ))}
      </select>
    </Champ>
  );
}

export function Boutons({ ok, onValide, onRetire }: { ok: boolean; onValide: () => void; onRetire?: (() => void) | undefined }) {
  return (
    <div className="bu-boutons">
      <button className="btn btn-primary btn-block aj-go" disabled={!ok} onClick={onValide}>
        Enregistrer
      </button>
      {onRetire ? (
        <button className="btn btn-ghost btn-block" onClick={onRetire}>
          Supprimer
        </button>
      ) : null}
    </div>
  );
}

/**
 * La catégorie et la nature d'une fiche. LA NATURE SUIT LA CATÉGORIE tant
 * qu'on ne l'a pas choisie soi-même (`NATURE_PROPOSEE`) ; une fiche qu'on
 * corrige garde la sienne, puisqu'elle a déjà été choisie.
 */
function useCategorieEtNature(existant: { categorie: Categorie; nature: Nature } | null, defaut: Categorie) {
  const [categorie, setCategorie] = useState<Categorie>(existant?.categorie ?? defaut);
  const [nature, setNature] = useState<Nature>(existant?.nature ?? NATURE_PROPOSEE[defaut]);
  const [touchee, setTouchee] = useState(existant !== null);
  return {
    categorie,
    nature,
    choisirCategorie: (c: Categorie) => {
      setCategorie(c);
      if (!touchee) setNature(NATURE_PROPOSEE[c]);
    },
    choisirNature: (n: Nature) => {
      setNature(n);
      setTouchee(true);
    },
  };
}

function FeuilleEcheance({ echeance, onFerme }: { echeance: Echeance | null; onFerme: () => void }) {
  const jour = aujourdhui();
  const [nom, setNom] = useState(echeance?.nom ?? "");
  const [montant, setMontant] = useState(echeance ? enSaisie(echeance.montant) : "");
  const [tousLes, setTousLes] = useState<Frequence>(echeance?.tousLes ?? 12);
  // ON MONTRE LA PROCHAINE DATE, PAS LA RÉFÉRENCE STOCKÉE : c'est celle qu'on a
  // en tête (« l'assurance tombe le 1er mars »), et l'une vaut l'autre pour le
  // modèle — n'importe quelle occurrence retrouve toutes les autres.
  const [date, setDate] = useState(echeance ? prochaine(echeance, jour) : "");
  const { categorie, nature, choisirCategorie, choisirNature } = useCategorieEtNature(echeance, "logement");

  const centimes = lireMontant(montant);
  const ok = nom.trim() !== "" && centimes !== null && centimes > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const apercu = ok && tousLes > 1 ? `soit ${euros(parMois({ montant: centimes!, tousLes }))} à mettre de côté par mois` : null;

  const valider = async () => {
    if (!ok) return;
    await poserEcheance({ id: echeance?.id ?? nouvelId(), nom: nom.trim(), montant: centimes!, tousLes, reference: date, categorie, nature });
    onFerme();
  };

  return (
    <Feuille titre={echeance ? echeance.nom : "Nouvelle échéance"} onFerme={onFerme}>
      <Champ nom="Nom">
        <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Eau, taxe foncière, assurance auto…" />
      </Champ>
      <ChampMontant nom="Montant à chaque échéance" valeur={montant} onChange={setMontant} />
      <Champ nom="Revient">
        <select value={tousLes} onChange={(e) => setTousLes(Number(e.target.value) as Frequence)}>
          {FREQUENCES.map((f) => (
            <option key={f} value={f}>
              {NOM_FREQUENCE[f]}
            </option>
          ))}
        </select>
      </Champ>
      <Champ nom={tousLes > 1 ? "Prochaine échéance (ou une date passée)" : "Jour de prélèvement (une date du mois)"}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Champ>
      <ChoixCategorie valeur={categorie} onChange={choisirCategorie} />
      <ChoixNature valeur={nature} onChange={choisirNature} />
      {apercu ? <p className="co-note">{apercu}</p> : null}
      <Boutons
        ok={ok}
        onValide={() => void valider()}
        onRetire={echeance ? () => void retirerEcheance(echeance.id).then(onFerme) : undefined}
      />
    </Feuille>
  );
}

function FeuilleEnveloppe({ enveloppe, onFerme }: { enveloppe: Enveloppe | null; onFerme: () => void }) {
  const [nom, setNom] = useState(enveloppe?.nom ?? "");
  const [montant, setMontant] = useState(enveloppe ? enSaisie(enveloppe.montant) : "");
  const { categorie, nature, choisirCategorie, choisirNature } = useCategorieEtNature(enveloppe, "alimentation");
  const centimes = lireMontant(montant);
  const ok = nom.trim() !== "" && centimes !== null && centimes > 0;

  const valider = async () => {
    if (!ok) return;
    await poserEnveloppe({ id: enveloppe?.id ?? nouvelId(), nom: nom.trim(), montant: centimes!, categorie, nature });
    onFerme();
  };

  return (
    <Feuille titre={enveloppe ? enveloppe.nom : "Nouvelle enveloppe"} onFerme={onFerme}>
      <Champ nom="Nom">
        <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Courses, essence, sorties…" />
      </Champ>
      <ChampMontant nom="Plafond par mois" valeur={montant} onChange={setMontant} />
      <ChoixCategorie valeur={categorie} onChange={choisirCategorie} />
      <ChoixNature valeur={nature} onChange={choisirNature} />
      <Boutons
        ok={ok}
        onValide={() => void valider()}
        onRetire={enveloppe ? () => void retirerEnveloppe(enveloppe.id).then(onFerme) : undefined}
      />
    </Feuille>
  );
}

function FeuilleRevenu({ revenu, tous, onFerme }: { revenu: Revenu | null; tous: readonly Revenu[]; onFerme: () => void }) {
  const [nom, setNom] = useState(revenu?.nom ?? "");
  const [montant, setMontant] = useState(revenu ? enSaisie(revenu.montant) : "");
  const centimes = lireMontant(montant);
  const ok = nom.trim() !== "" && centimes !== null && centimes > 0;

  const valider = async () => {
    if (!ok) return;
    const r: Revenu = { id: revenu?.id ?? nouvelId(), nom: nom.trim(), montant: centimes! };
    await poserRevenus(revenu ? tous.map((x) => (x.id === r.id ? r : x)) : [...tous, r]);
    onFerme();
  };

  return (
    <Feuille titre={revenu ? revenu.nom : "Nouveau revenu"} onFerme={onFerme}>
      <Champ nom="Nom">
        <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Salaire, allocations familiales…" />
      </Champ>
      <ChampMontant nom="Net par mois" valeur={montant} onChange={setMontant} />
      <Boutons
        ok={ok}
        onValide={() => void valider()}
        onRetire={revenu ? () => void poserRevenus(tous.filter((x) => x.id !== revenu.id)).then(onFerme) : undefined}
      />
    </Feuille>
  );
}

/** Arrondi à l'euro supérieur : un virement permanent se règle en euros ronds. */
const auxEuros = (c: number): string => euros(Math.ceil(c / 100) * 100);

/**
 * LE MODE D'EMPLOI, TANT QU'ON N'A PAS COMMENCÉ. Ajouter des échéances ne
 * suffit pas — c'est la question qui revenait, « j'ai ajouté les échéances,
 * et maintenant ? ». Deux façons de tenir ses provisions, au choix : sur le
 * compte courant (rien à ouvrir, l'app réserve) ou sur un livret à part (un
 * virement mensuel, l'argent sort de la vue). Le compte courant d'abord : c'est
 * le moins de gestes.
 */
function ModeEmploi({
  regime,
  conseille,
  lieu: initial,
  onCommencer,
}: {
  regime: number;
  conseille: number;
  lieu: Lieu;
  onCommencer: (lieu: Lieu) => void;
}) {
  const [lieu, setLieu] = useState<Lieu>(initial);
  const demarrage = conseille > regime + 100;
  return (
    <div className="bu-mode" data-test="mode-emploi">
      <div className="co-kicker">Comment ça marche</div>
      <div className="aj-puces" style={{ margin: "var(--space-2) 0" }}>
        <button type="button" className={`aj-puce${lieu === "courant" ? " bu-choisie" : ""}`} aria-pressed={lieu === "courant"} onClick={() => setLieu("courant")}>
          Sur mon compte courant
        </button>
        <button type="button" className={`aj-puce${lieu === "livret" ? " bu-choisie" : ""}`} aria-pressed={lieu === "livret"} onClick={() => setLieu("livret")}>
          Sur un livret à part
        </button>
      </div>
      {lieu === "courant" ? (
        <ol>
          <li>
            <b>Rien à ouvrir.</b> L’argent des factures à venir reste sur ton compte courant.
          </li>
          <li>
            <b>L’app en réserve la part</b> : elle grossit d’environ {auxEuros(regime)} par mois
            {demarrage ? ` (${auxEuros(conseille)} ce mois-ci, le temps de préparer les échéances proches)` : ""}.
          </li>
          <li>
            <b>La seule règle</b> : le solde ne descend pas sous le réservé. Ce qui est au-dessus est vraiment
            disponible.
          </li>
          <li>
            <b>Une fois par mois</b>, relève le solde du compte ici.
          </li>
        </ol>
      ) : (
        <ol>
          <li>
            <b>Un livret à part</b> — un Livret A suffit. L’argent des factures sort de ta vue, et rapporte un peu.
          </li>
          <li>
            <b>Un virement permanent</b> de {auxEuros(regime)} par mois vers ce livret
            {demarrage ? ` — ${auxEuros(conseille)} ce mois-ci, le temps de préparer les échéances proches` : ""}.
          </li>
          <li>
            <b>Le jour où une facture tombe</b>, vire son montant du livret vers le compte courant.
          </li>
          <li>
            <b>Une fois par mois</b>, relève le solde du livret ici.
          </li>
        </ol>
      )}
      <button className="btn btn-primary btn-block" onClick={() => onCommencer(lieu)}>
        Commencer : relever le solde {lieu === "courant" ? "du compte" : "du livret"}
      </button>
    </div>
  );
}

function FeuilleSolde({ d, onFerme }: { d: DonneesBudget; onFerme: () => void }) {
  const jour = aujourdhui();
  const [montant, setMontant] = useState(d.solde ? enSaisie(d.solde.montant) : "");
  // LE DÉPART : posé tout seul au premier relevé (aujourd'hui), corrigeable
  // ensuite — on provisionnait peut-être déjà avant d'utiliser l'app.
  const [depart, setDepart] = useState(d.depart ?? jour);
  const [lieu, setLieu] = useState<Lieu>(d.lieu ?? "courant");
  const centimes = lireMontant(montant);
  const ok = centimes !== null && /^\d{4}-\d{2}-\d{2}$/.test(depart) && depart <= jour;

  const valider = async () => {
    if (!ok) return;
    if (lieu !== d.lieu) await poserLieu(lieu);
    await releverSolde({ montant: centimes!, jour });
    if (depart !== (d.depart ?? jour)) await poserDepart(depart);
    onFerme();
  };

  return (
    <Feuille titre="Relever le solde" onFerme={onFerme}>
      <div className="bu-champ">
        <span>Les provisions dorment</span>
        <div className="aj-puces">
          <button type="button" className={`aj-puce${lieu === "courant" ? " bu-choisie" : ""}`} aria-pressed={lieu === "courant"} onClick={() => setLieu("courant")}>
            Sur mon compte courant
          </button>
          <button type="button" className={`aj-puce${lieu === "livret" ? " bu-choisie" : ""}`} aria-pressed={lieu === "livret"} onClick={() => setLieu("livret")}>
            Sur un livret à part
          </button>
        </div>
      </div>
      <p className="co-note">
        {lieu === "courant"
          ? "Le solde du compte courant où arrivent les factures, tel que l’appli de la banque l’affiche aujourd’hui."
          : `Le solde du livret des provisions, tel que l’appli de la banque l’affiche aujourd’hui.${d.solde ? "" : " Un livret neuf : 0 €."}`}
      </p>
      <ChampMontant nom={lieu === "courant" ? "Solde du compte" : "Solde du livret"} valeur={montant} onChange={setMontant} />
      <Champ nom="Provisions commencées le">
        <input type="date" value={depart} max={jour} onChange={(e) => setDepart(e.target.value)} />
      </Champ>
      <p className="co-note">
        Rien n’est exigé pour avant cette date. Laisse aujourd’hui si tu commences ; mets une date plus ancienne si tu
        mettais déjà de côté avant.
      </p>
      <Boutons ok={ok} onValide={() => void valider()} />
    </Feuille>
  );
}
