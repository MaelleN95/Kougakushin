// Liste déroulante de l'appli (D160 A) : un <select> natif (clavier, lecture d'écran,
// <optgroup>), stylé par App.css en mode base-select.
//
// Pourquoi un composant : la liste ouverte est le pseudo-élément ::picker(select). Dans
// WebView2, la règle globale ::-webkit-scrollbar ne l'atteint pas (elle ne vise que des
// éléments) : sa barre de défilement restait native. Les options sont donc posées dans une
// <div class="select-scroll"> : c'est elle qui défile, et une <div> reçoit le style maison.
// Le mode base-select autorise ce genre d'élément dans un <select>.
//
// ComponentProps<"select"> : toutes les props d'un <select> HTML (value, onChange,
// disabled, aria-label...), comme si on écrivait la balise elle-même.

import type { ComponentProps } from "react";

export default function Select({ children, ...props }: ComponentProps<"select">) {
  return (
    <select {...props}>
      <div className="select-scroll">{children}</div>
    </select>
  );
}
