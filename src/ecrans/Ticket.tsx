// Scanner un ticket — T138.
//
// UN TAP, UNE PHOTO, UNE REVUE. Le bouton ouvre l'appareil photo (ou la
// galerie) ; la lecture tourne sur le téléphone avec sa barre de progression ;
// la revue montre une rangée par ligne, et « Tout rentrer » passe par le même
// chemin que la liste. La photo ne vit que dans cet écran : rien ne la garde.
//
// T160 — LA FACTURE DU DRIVE PREND LE MÊME CHEMIN. Un PDF n'a pas d'OCR à
// passer : son texte est lu par pdf.js, puis par `lireFactureDrive`, et la
// revue qui suit est celle du ticket. Le PDF, lui non plus, n'est pas gardé.

import { useEffect, useMemo, useState } from "react";
import { base } from "../db";
import { useAchatsMaison } from "../db/hooks";
import { lireAppris, rentrerUnTicket, type ArticleAttendu } from "../db/tickets";
import { estFactureDrive, lireFactureDrive } from "../model/factureDrive";
import { lireTicket, type TicketLu } from "../model/ticket";
import { candidatsDu, type Candidat } from "../model/ticketCorrespondance";
import type { LigneAAcheter } from "../model/aAcheter";
import { lireJournal } from "../db/journal";
import { Bouton, Choix, Depliant, Note, Puce, Recherche, Rangee as RangeeDeGestes } from "../ui/kit";
import { QuelleSorte } from "../ui/SorteEtUnite";
import { accorder, chercherIngredient, sortesDe } from "./stock.vue";
import type { Catalogue } from "../model/types";
import { lireImage } from "./ocr";
import { lirePdf } from "./pdf";
import {
  aRentrer,
  achatDuTicket,
  choisir,
  choisirMaison,
  euros,
  nbAuStock,
  nbDeLaMaison,
  nbSansChoix,
  phraseDuTotal,
  produitsDeLaMaison,
  rangeesDu,
  type Rangee,
  type Sortes,
} from "./ticket.vue";

export function BoutonScanner({ onImage }: { onImage: (f: File) => void }) {
  return (
    <label className="btn btn-secondary btn-block tk-scanner">
      Scanner un ticket
      <input
        type="file"
        accept="image/*"
        capture="environment"
        data-testid="ticket-photo"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          // Vider le champ : la même photo reprise doit pouvoir repartir, et
          // le navigateur ne garde pas de référence au fichier.
          e.currentTarget.value = "";
          if (f) onImage(f);
        }}
      />
    </label>
  );
}

/** T160 — la facture PDF du drive : pas d'appareil photo, un fichier. */
export function BoutonFacture({ onFichier }: { onFichier: (f: File) => void }) {
  return (
    <label className="btn btn-secondary btn-block tk-scanner">
      Rentrer une facture drive (PDF)
      <input
        type="file"
        accept="application/pdf,.pdf"
        data-testid="facture-pdf"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) onFichier(f);
        }}
      />
    </label>
  );
}

const estUnPdf = (f: File): boolean => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

type Etape =
  | { sorte: "lecture"; progres: number }
  | { sorte: "echec"; message: string }
  | { sorte: "revue"; lu: TicketLu }
  | { sorte: "fait"; rentrees: number; cochees: number; jour: string };

export function RevueDuTicket({
  image,
  catalogue,
  liste,
  aLaMain = [],
  onFermer,
  onReprendre,
}: {
  image: File;
  catalogue: Catalogue;
  liste: ReadonlyMap<string, readonly ArticleAttendu[]>;
  /** Les lignes mises à la main et encore à acheter : la lessive, que le ticket rayera. */
  aLaMain?: readonly LigneAAcheter[];
  onFermer: () => void;
  onReprendre: (f: File) => void;
}) {
  const [etape, setEtape] = useState<Etape>({ sorte: "lecture", progres: 0 });
  const [rangees, setRangees] = useState<Rangee[]>([]);
  const [jour, setJour] = useState("");
  const candidats = useMemo(() => candidatsDu(catalogue), [catalogue]);
  const achats = useAchatsMaison();
  const maison = useMemo(() => produitsDeLaMaison(aLaMain, candidats, catalogue, achats), [aLaMain, candidats, catalogue, achats]);
  const pdf = estUnPdf(image);
  // T226 — les sortes déjà dites au stock passent devant celles du catalogue.
  // Le journal se lit une fois : la revue ne doit pas bouger sous le doigt.
  const [sortes, setSortes] = useState<Sortes>(() => () => []);

  useEffect(() => {
    let vivant = true;
    setEtape({ sorte: "lecture", progres: 0 });
    const lesSortes = async (): Promise<Sortes> => {
      const journal = await lireJournal(base);
      const f: Sortes = (id) => sortesDe(catalogue, journal, id);
      if (vivant) setSortes(() => f);
      return f;
    };
    (async () => {
      const suivre = (p: number) => vivant && setEtape({ sorte: "lecture", progres: p });
      if (pdf) {
        const texte = await lirePdf(image, suivre);
        const lu = estFactureDrive(texte) ? lireFactureDrive(texte) : lireTicket(texte);
        const appris = await lireAppris(base);
        if (!vivant) return;
        if (!lu.lignes.length) {
          setEtape({ sorte: "echec", message: "Aucune ligne d’article lue dans ce PDF. Est-ce bien une facture Carrefour Drive ?" });
          return;
        }
        setRangees(rangeesDu(lu, appris, candidats, catalogue, await lesSortes()));
        setJour(lu.date ?? lu.dateSuggeree ?? "");
        setEtape({ sorte: "revue", lu });
        return;
      }
      let lu = lireTicket(await lireImage(image, suivre));
      // L'EXIF PEUT MENTIR : orientation=6 sur des pixels déjà droits. Une
      // lecture qui ne trouve aucune ligne est relue d'un quart de tour, dans
      // un sens puis dans l'autre.
      for (const tour of [-90, 90] as const) {
        if (lu.lignes.length || !vivant) break;
        lu = lireTicket(await lireImage(image, suivre, tour));
      }
      const appris = await lireAppris(base);
      if (!vivant) return;
      if (!lu.lignes.length) {
        setEtape({ sorte: "echec", message: "Aucune ligne d’article lue. Reprenez la photo bien à plat, ticket entier et éclairé." });
        return;
      }
      setRangees(rangeesDu(lu, appris, candidats, catalogue, await lesSortes()));
      setJour(lu.date ?? lu.dateSuggeree ?? "");
      setEtape({ sorte: "revue", lu });
    })().catch((e: unknown) => {
      if (vivant) setEtape({ sorte: "echec", message: `La lecture a échoué : ${e instanceof Error ? e.message : String(e)}` });
    });
    return () => {
      vivant = false;
    };
  }, [image, pdf, candidats, catalogue]);

  const maj = (rang: number, f: (r: Rangee) => Rangee) =>
    setRangees((rs) => rs.map((r) => (r.rang === rang ? f(r) : r)));

  if (etape.sorte === "lecture") {
    return (
      <div className="tk-revue">
        <div className="co-kicker">{pdf ? "Lecture de la facture" : "Lecture du ticket"}, sur le téléphone</div>
        <div className="tk-progres" role="progressbar" aria-valuenow={Math.round(etape.progres * 100)}>
          <div style={{ width: `${Math.round(etape.progres * 100)}%` }} />
        </div>
        <div className="co-note">{pdf ? "Le document ne quitte pas l’appareil et n’est pas gardé." : "La photo ne quitte pas l’appareil et n’est pas gardée."}</div>
      </div>
    );
  }
  if (etape.sorte === "echec") {
    return (
      <div className="tk-revue">
        <div className="co-vide">{etape.message}</div>
        {pdf ? <BoutonFacture onFichier={onReprendre} /> : <BoutonScanner onImage={onReprendre} />}
        <Bouton variante="discret" onClick={onFermer}>Fermer</Bouton>
      </div>
    );
  }
  if (etape.sorte === "fait") {
    return (
      <div className="tk-revue">
        <div className="co-vide" data-testid="ticket-fait">
          <b>{etape.rentrees} ligne{etape.rentrees > 1 ? "s" : ""} rentrée{etape.rentrees > 1 ? "s" : ""} au stock</b>, achat du{" "}
          {new Date(`${etape.jour}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}
          {etape.cochees ? ` · ${etape.cochees} article${etape.cochees > 1 ? "s" : ""} de la liste coché${etape.cochees > 1 ? "s" : ""}` : ""}.
        </div>
        <Bouton variante="primaire" large onClick={onFermer}>Retour à la liste</Bouton>
      </div>
    );
  }

  const { lu } = etape;
  const total = phraseDuTotal(lu);
  const n = nbAuStock(rangees);
  const sans = nbSansChoix(rangees);
  const deLaMaison = nbDeLaMaison(rangees);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(jour);

  const toutRentrer = async () => {
    const r = await rentrerUnTicket(base, jour, aRentrer(rangees), liste, new Date(), achatDuTicket(lu, rangees));
    setEtape({ sorte: "fait", ...r, jour });
  };

  return (
    <div className="tk-revue" data-testid="ticket-revue">
      <div className="co-kicker">{lu.magasin}{lu.date ? ` · ${new Date(`${lu.date}T12:00:00`).toLocaleDateString("fr-FR")}` : ""}</div>

      {/* T66 — PAS D'ENTRÉE SANS DATE. Le cliché a coupé le haut ou le bas : on
          le dit, on propose de reprendre, ou de la taper. */}
      {!lu.date ? (
        <div className="tk-alerte" data-testid="ticket-sans-date">
          {pdf ? (
            <b>La date de livraison n’a pas été lue : il manque la date.</b>
          ) : (
            <><b>Photo incomplète : il manque la date</b>, reprenez le haut / le bas du ticket.</>
          )}
          {lu.dateSuggeree ? (
            <div className="co-note">Le code-barres suggère le {new Date(`${lu.dateSuggeree}T12:00:00`).toLocaleDateString("fr-FR")} — vérifiez.</div>
          ) : null}
          <div className="tk-ligne-date">
            <label>
              Date d’achat{" "}
              <input type="date" value={jour} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setJour(e.currentTarget.value)} data-testid="ticket-date" />
            </label>
          </div>
          {pdf ? null : <BoutonScanner onImage={onReprendre} />}
        </div>
      ) : null}

      <div className={`co-note${total.ok ? "" : " tk-ecart"}`} data-testid="ticket-total">{total.texte}</div>

      {rangees.map((r) => (
        <div key={r.rang} className={`tk-rangee${r.ignoree ? " ignoree" : ""}`} data-testid="ticket-rangee">
          <div className="tk-tete">
            <span className="tk-libelle">{r.libelle}</span>
            <span className="tk-prix">{euros(r.net)}{r.douteux ? " ?" : ""}</span>
          </div>
          {r.opaque ? <div className="co-note">Ligne de comptoir, sans détail : rentrez plutôt le talon du commerçant.</div> : null}
          <div className="tk-choix">
            {r.reconnu && r.ingredient !== undefined ? (
              <span className="tag tag-accent">reconnu · {r.ingredient === null ? (r.maison ? `${nomDeLaMaison(r.maison, maison)} (maison)` : "pas pour la cuisine") : (candidats.find((c) => c.id === r.ingredient)?.nom ?? r.ingredient)}</span>
            ) : (
              r.suggestions.map((s) => (
                <Puce key={s.id} allumee={r.ingredient === s.id} onClick={() => maj(r.rang, (x) => choisir(x, s.id, lu, catalogue, sortes))}>
                  {s.nom}
                </Puce>
              ))
            )}
            {/* Le choix fait hors des suggestions reste visible, allumé. */}
            {typeof r.ingredient === "string" && !r.reconnu && !r.suggestions.some((s) => s.id === r.ingredient) ? (
              <Puce allumee>{candidats.find((c) => c.id === r.ingredient)?.nom ?? r.ingredient}</Puce>
            ) : null}
            {r.reconnu && r.ingredient === null ? null : (
              <Puce allumee={r.ingredient === null} onClick={() => maj(r.rang, (x) => choisir(x, null, lu, catalogue, sortes))}>
                pas pour la cuisine
              </Puce>
            )}
          </div>
          {/* LA MAISON : une rangée « pas pour la cuisine » peut rayer un article mis à
              la main sur la liste. Il ne rentre pas au stock ; il sort de la liste. */}
          {r.ingredient === null && !r.reconnu && maison.length ? (
            <Choix
              nom="Produit de la maison"
              valeur={r.maison ?? null}
              choix={maison.map((m) => ({ valeur: m.id, nom: m.nom }))}
              onChange={(id) => maj(r.rang, (x) => choisirMaison(x, id))}
            />
          ) : null}
          <ChercherAutre candidats={candidats} onChoisir={(id) => maj(r.rang, (x) => choisir(x, id, lu, catalogue, sortes))} />
          {typeof r.ingredient === "string" && !r.ignoree && (r.variete || sortes(r.ingredient).length) ? (
            <Depliant discret titre={r.variete ? `Sorte : ${r.variete}` : "Préciser la sorte"}>
              <SorteDeLaRangee r={r} connues={sortes(r.ingredient)} onChange={(variete) => maj(r.rang, (x) => ({ ...x, variete }))} />
            </Depliant>
          ) : null}
          <div className="tk-pied">
            {typeof r.ingredient === "string" ? (
              <span className="tk-qte">
                <input type="number" min={1} inputMode="numeric" aria-label="Unités" value={r.unites} onChange={(e) => maj(r.rang, (x) => ({ ...x, unites: Math.max(1, Number(e.currentTarget.value) || 1) }))} />
                {r.mot ? (
                  accorder(r.mot, r.unites)
                ) : r.parUnite ? (
                  <>
                    ×
                    <input type="number" min={1} inputMode="numeric" aria-label="Poids par unité" value={r.parUnite.amount} onChange={(e) => {
                      const amount = Math.max(1, Number(e.currentTarget.value) || 1);
                      maj(r.rang, (x) => ({ ...x, parUnite: x.parUnite ? { ...x.parUnite, amount } : null }));
                    }} />
                    {r.parUnite.unit}
                  </>
                ) : (
                  // Vendu au poids sans poids imprimé (Carrefour) : on le dit
                  // plutôt que de compter un poireau comme « 1 pièce ».
                  /VRAC|\bKG\b/.test(r.libelle) ? "· poids non imprimé" : "pièce" + (r.unites > 1 ? "s" : "")
                )}
              </span>
            ) : (
              <span className="co-note">{r.ingredient === null ? "pas pour la cuisine" : "à choisir"}</span>
            )}
            <Bouton variante="discret" onClick={() => maj(r.rang, (x) => ({ ...x, ignoree: !x.ignoree }))}>
              {r.ignoree ? "Reprendre" : "Ignorer"}
            </Bouton>
          </div>
        </div>
      ))}

      {sans ? <div className="co-note">{sans} ligne{sans > 1 ? "s" : ""} sans ingrédient ne rentrer{sans > 1 ? "ont" : "a"} pas.</div> : null}
      <Bouton variante="primaire" large inactif={!dateOk || n + deLaMaison === 0} onClick={() => void toutRentrer()} repere="ticket-rentrer">
        Tout rentrer — {n} ligne{n > 1 ? "s" : ""}{deLaMaison ? ` + ${deLaMaison} de la maison` : ""}
      </Bouton>
      <Bouton variante="discret" large onClick={onFermer}>Annuler</Bouton>
    </div>
  );
}

/** T226 — la sorte d'une ligne : devinée au libellé, et retenue avec lui. */
function SorteDeLaRangee({ r, connues, onChange }: { r: Rangee; connues: readonly string[]; onChange: (v: string) => void }) {
  const [autre, setAutre] = useState(false);
  return (
    <QuelleSorte
      connues={connues}
      variete={r.variete}
      autre={autre}
      onChange={(v, a) => {
        setAutre(a);
        onChange(v);
      }}
    />
  );
}

/**
 * « Autre… » — demandé le 12/12 : la liste déroulante portait les quelque
 * trois cents ingrédients du catalogue, à faire défiler au pouce pour chaque
 * ligne que le lecteur n'avait pas reconnue. On tape trois lettres, on touche
 * la bonne puce. Même recherche que « + Ajouter » (T181), mot à mot.
 */
function ChercherAutre({ candidats, onChoisir }: { candidats: readonly Candidat[]; onChoisir: (id: string) => void }) {
  const [cherche, setCherche] = useState("");
  const { exacts, proches } = chercherIngredient(candidats, cherche, 6);
  const trouves = [...exacts, ...proches];
  return (
    <div className="tk-autre">
      <Recherche nom="Autre ingrédient" invite="autre ingrédient…" valeur={cherche} onChange={setCherche} />
      {cherche.trim() ? (
        trouves.length ? (
          <RangeeDeGestes>
            {trouves.map((c) => (
              <Bouton
                key={c.id}
                variante="discret"
                onClick={() => {
                  onChoisir(c.id);
                  setCherche("");
                }}
              >
                {c.nom}
              </Bouton>
            ))}
          </RangeeDeGestes>
        ) : (
          <Note>Aucun ingrédient de ce nom.</Note>
        )
      ) : null}
    </div>
  );
}

/** Le nom d'un produit de la maison : celui de la liste, sinon son id dit à voix haute. */
const nomDeLaMaison = (id: string, maison: readonly { id: string; nom: string }[]): string =>
  maison.find((m) => m.id === id)?.nom ?? id.replace(/-/g, " ");
