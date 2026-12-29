import React from "react";
import { iniciais } from "./texto";

export const Avatar: React.FC<{ nome: string; foto?: string }> = ({ nome, foto }) =>
  foto ? (
    <img className="ag-avatar" src={foto} alt="" loading="lazy" />
  ) : (
    <span className="ag-avatar" aria-hidden="true">
      {iniciais(nome)}
    </span>
  );

export const Seta: React.FC<{ para: "esquerda" | "direita" }> = ({ para }) => (
  <svg className="ag-seta" viewBox="0 0 24 24" aria-hidden="true">
    <path d={para === "esquerda" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
  </svg>
);

export const Etapas: React.FC<{ nomes: string[]; atual: number }> = ({ nomes, atual }) => (
  <div className="ag-etapas">
    <p className="ag-etapas-texto">
      Etapa {atual + 1} de {nomes.length}: <strong>{nomes[atual]}</strong>
    </p>
    <ol aria-hidden="true">
      {nomes.map((nome, i) => (
        <li key={nome} data-estado={i < atual ? "feita" : i === atual ? "atual" : "falta"}>
          <span>{nome}</span>
        </li>
      ))}
    </ol>
  </div>
);

export const Voltar: React.FC<{ onClick: () => void; children: React.ReactNode }> = ({
  onClick,
  children,
}) => (
  <button type="button" className="ag-voltar" onClick={onClick}>
    <Seta para="esquerda" />
    {children}
  </button>
);

export const Aviso: React.FC<{
  titulo: string;
  tom?: "erro" | "neutro";
  children?: React.ReactNode;
}> = ({ titulo, tom = "neutro", children }) => (
  <div className="ag-aviso" data-tom={tom} role={tom === "erro" ? "alert" : "status"}>
    <p className="ag-aviso-titulo">{titulo}</p>
    {children}
  </div>
);

// Titulo de cada etapa: recebe o foco quando a etapa abre, para o leitor de tela anunciar
// a mudanca e o teclado continuar dali.
export const Titulo: React.FC<{ children: React.ReactNode; focar?: boolean }> = ({
  children,
  focar = true,
}) => {
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (focar) ref.current?.focus({ preventScroll: true });
  }, [focar]);
  return (
    <h2 className="ag-titulo" tabIndex={-1} ref={ref}>
      {children}
    </h2>
  );
};
