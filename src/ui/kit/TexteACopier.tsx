import { Note } from "./Page";

/** Le texte que le presse-papiers a refusé : à sélectionner à la main. */
export function TexteACopier({ nom, texte }: { nom: string; texte: string }) {
  return (
    <>
      <Note>La copie a été refusée : sélectionne le texte ci-dessous.</Note>
      <textarea className="k-champ" aria-label={nom} readOnly rows={8} value={texte} onFocus={(e) => e.currentTarget.select()} />
    </>
  );
}
