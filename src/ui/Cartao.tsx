import React from "react";
import { diaPorExtenso, hora } from "./texto";

// O cartao de consulta que a recepcao entrega em papel: comeca com as linhas em branco e
// vai sendo preenchido conforme o paciente escolhe. No fim, e' o comprovante.
export type CartaoProps = {
  clinica?: string;
  medico?: string;
  especialidade?: string;
  atendimento?: string;
  convenio?: string;
  horario?: Date | null;
  paciente?: string;
};

const Linha: React.FC<{ nome: string; valor?: string }> = ({ nome, valor }) => (
  <div className="ag-cartao-linha">
    <dt>{nome}</dt>
    <dd data-vazio={!valor || undefined}>
      {valor || <span className="ag-so-leitor">ainda não escolhido</span>}
    </dd>
  </div>
);

export const Cartao: React.FC<CartaoProps & { compacto?: boolean }> = ({
  clinica,
  medico,
  especialidade,
  atendimento,
  convenio,
  horario,
  paciente,
  compacto,
}) => (
  <section className="ag-cartao" data-compacto={compacto || undefined} aria-label="Sua consulta">
    {clinica && <p className="ag-cartao-clinica">{clinica}</p>}
    <div className="ag-cartao-quando">
      <p className="ag-cartao-hora" data-vazio={!horario || undefined}>
        {horario ? hora(horario) : <span className="ag-so-leitor">Horário ainda não escolhido</span>}
      </p>
      <p className="ag-cartao-dia" data-vazio={!horario || undefined}>
        {horario ? diaPorExtenso(horario) : "Escolha o dia e o horário"}
      </p>
    </div>
    <dl>
      {medico && (
        <Linha nome="Com" valor={especialidade ? `${medico}, ${especialidade.toLowerCase()}` : medico} />
      )}
      <Linha nome="Atendimento" valor={atendimento} />
      <Linha nome="Convênio" valor={convenio} />
      {paciente && <Linha nome="Paciente" valor={paciente} />}
    </dl>
  </section>
);
