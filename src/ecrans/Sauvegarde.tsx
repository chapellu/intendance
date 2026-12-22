// La sauvegarde, au pied du cockpit — toute la base dans un fichier, et retour.
// Le modèle est dans `db/sauvegarde.ts` ; ici, seulement les deux gestes.
//
// SAUVEGARDER passe par la feuille de partage quand le téléphone sait partager
// un fichier (« Enregistrer dans Fichiers », AirDrop, un courriel) ; sinon, un
// téléchargement. Un partage annulé n'est pas une sauvegarde : la date ne bouge
// que si le fichier est parti.
//
// RESTAURER écrase tout : on lit d'abord, on dit ce que le fichier contient, et
// c'est un second doigt qui remplace.

import { useLiveQuery } from "dexie-react-hooks";
import { useRef, useState } from "react";
import { base } from "../db";
import {
  CLE_DERNIERE,
  exporterBase,
  lireSauvegarde,
  nomDuFichier,
  noterSauvegarde,
  restaurer,
  resumer,
  type Sauvegarde as Fichier,
} from "../db/sauvegarde";

const JOUR = 86_400_000;

/** « jamais », « aujourd'hui », « hier », « il y a 12 jours » — et la date. */
export function depuis(le: number | null, maintenant = Date.now()): string {
  if (le == null) return "jamais";
  const date = new Date(le).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  const n = Math.floor((new Date(maintenant).setHours(0, 0, 0, 0) - new Date(le).setHours(0, 0, 0, 0)) / JOUR);
  if (n <= 0) return "aujourd’hui";
  if (n === 1) return "hier";
  return `il y a ${n} jours (le ${date})`;
}

type Etat =
  | { sorte: "repos" }
  | { sorte: "message"; texte: string }
  | { sorte: "confirmer"; fichier: Fichier; resume: string[] };

export function Sauvegarde() {
  const derniere = useLiveQuery(async () => {
    const r = await base.reglages.get(CLE_DERNIERE);
    return typeof r?.valeur === "number" ? r.valeur : null;
  });
  const [etat, setEtat] = useState<Etat>({ sorte: "repos" });
  const champ = useRef<HTMLInputElement>(null);

  async function sauvegarder() {
    const s = await exporterBase();
    const nom = nomDuFichier(s.le);
    const fichier = new File([JSON.stringify(s)], nom, { type: "application/json" });
    try {
      if (navigator.canShare?.({ files: [fichier] })) {
        await navigator.share({ files: [fichier], title: nom });
      } else {
        const url = URL.createObjectURL(fichier);
        const a = Object.assign(document.createElement("a"), { href: url, download: nom });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    } catch (e) {
      // La feuille de partage refermée sans choisir : rien n'est parti.
      if ((e as Error)?.name === "AbortError") return;
      setEtat({ sorte: "message", texte: `La sauvegarde n’a pas pu partir : ${(e as Error)?.message ?? e}` });
      return;
    }
    await noterSauvegarde(s.le);
    setEtat({ sorte: "message", texte: `Sauvegardé : ${nom}. Rangez-le hors du téléphone.` });
  }

  async function lire(f: File | undefined) {
    if (!f) return;
    const lu = lireSauvegarde(await f.text(), base.tables.map((t) => t.name));
    if (champ.current) champ.current.value = "";
    if (lu.sorte === "refus") return setEtat({ sorte: "message", texte: lu.raison });
    setEtat({ sorte: "confirmer", fichier: lu.sauvegarde, resume: resumer(lu.sauvegarde) });
  }

  async function remplacer(f: Fichier) {
    await restaurer(f);
    setEtat({ sorte: "message", texte: `Restauré : l’app repart de la sauvegarde du ${new Date(f.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}.` });
  }

  return (
    <section aria-label="sauvegarde" style={{ margin: "var(--space-6) 0 0" }}>
      <div className="co-kicker" style={{ marginBottom: "var(--space-2)" }}>
        Sauvegarde
      </div>
      <div className="co-note">
        Tout ce que l’app sait vit sur ce téléphone. Dernière sauvegarde :{" "}
        {derniere === undefined ? "…" : depuis(derniere)}.
      </div>
      {etat.sorte === "confirmer" ? (
        <div className="co-note" role="alertdialog" aria-label="restaurer la sauvegarde" style={{ marginTop: "var(--space-2)" }}>
          Sauvegarde du {new Date(etat.fichier.le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}
          {etat.resume.length ? ` : ${etat.resume.join(", ")}` : " : vide"}. Elle remplacera tout ce que ce téléphone sait.
          <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
            <button className="btn btn-primary" onClick={() => void remplacer(etat.fichier)}>
              Remplacer
            </button>
            <button className="btn btn-ghost" onClick={() => setEtat({ sorte: "repos" })}>
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
          <button className="btn btn-secondary" onClick={() => void sauvegarder()}>
            Sauvegarder
          </button>
          <button className="btn btn-ghost" onClick={() => champ.current?.click()}>
            Restaurer…
          </button>
        </div>
      )}
      {etat.sorte === "message" ? (
        <div className="co-note" role="status" style={{ marginTop: "var(--space-1)" }}>
          {etat.texte}
        </div>
      ) : null}
      <input
        ref={champ}
        type="file"
        accept=".json,application/json"
        aria-label="fichier de sauvegarde"
        hidden
        onChange={(e) => void lire(e.target.files?.[0])}
      />
    </section>
  );
}
