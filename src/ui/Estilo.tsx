import React from "react";
import css from "./agenda.css?inline";
import { coresDaMarca } from "./marca";

// O pacote e' um arquivo .js so': o CSS vai junto, num <style>. As classes `ag-` e as
// variaveis ficam presas ao `.ag`, para nao mexer na pagina que hospeda a agenda.
export const Estilo: React.FC<{
  cor?: string;
  passo?: string;
  raiz?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}> = ({ cor, passo, raiz, children }) => (
  <div className="ag" lang="pt-BR" data-passo={passo} ref={raiz} style={coresDaMarca(cor)}>
    <style>{css}</style>
    {children}
  </div>
);
