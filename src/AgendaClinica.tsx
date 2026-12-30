import React, { useEffect, useMemo, useRef, useState } from "react";
import App from "./App";
import { Aviso, Avatar, Etapas, Seta, Titulo } from "./ui/Pecas";
import { Estilo } from "./ui/Estilo";
import { especialidades, nomeProprio, semAcento } from "./ui/texto";
import { useVoltarDoNavegador } from "./ui/useVoltarDoNavegador";

// Pagina inteira de uma clinica: topo, lista de medicos e agendamento. Os dados do cliente
// vem de um <script type="application/json"> na pagina (veja `modelo/index.html` no
// repositório das páginas), para que as paginas nao repitam codigo nem CSS.

export type Medico = { id: string; name: string; specialty?: string; photo?: string };

export type DadosDaClinica = {
  nome: string;
  logo?: string;
  cor?: string;
  clinic_id: string;
  api_key: string;
  environment: string;
  authorization_endpoint: string;
  development_endpoint: string;
  medicos: Medico[];
};

const lerDados = (id: string): DadosDaClinica | null => {
  try {
    return JSON.parse(document.getElementById(id)?.textContent ?? "");
  } catch {
    return null;
  }
};

const AgendaClinica: React.FC<{ dados_id?: string }> = ({ dados_id = "cliente" }) => {
  const [dados] = useState(() => lerDados(dados_id));
  const [semLogo, setSemLogo] = useState(false);
  const [medicoId, setMedicoId] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const posicao = useRef(0);
  const voltou = useRef(false);

  const medicos = useMemo(
    () =>
      (dados?.medicos ?? [])
        .map((m) => ({ ...m, nome: nomeProprio(m.name), areas: especialidades(m.specialty) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [dados]
  );
  const areas = useMemo(() => {
    const total = new Map<string, number>();
    medicos.forEach((m) => m.areas.forEach((a) => total.set(a, (total.get(a) ?? 0) + 1)));
    return [...total].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [medicos]);

  const unico = medicos.length === 1;
  const escolhido = unico ? medicos[0] : medicos.find((m) => m.id === medicoId);

  const avisarVoltar = useVoltarDoNavegador();
  useEffect(() => {
    if (!escolhido) avisarVoltar(null);
  }, [escolhido, avisarVoltar]);

  // Ao voltar para a lista, o paciente cai onde estava.
  useEffect(() => {
    if (escolhido || !voltou.current) return;
    window.scrollTo(0, posicao.current);
  }, [escolhido]);

  if (!dados)
    return (
      <Estilo>
        <Aviso titulo="Não foi possível abrir a agenda" tom="erro">
          <p>Recarregue a página. Se continuar, fale com a clínica.</p>
        </Aviso>
      </Estilo>
    );

  const escolher = (id: string) => {
    posicao.current = window.scrollY;
    setMedicoId(id);
    window.scrollTo(0, 0);
  };

  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  const visiveis = medicos.filter((m) => {
    if (filtro && !m.areas.includes(filtro)) return false;
    const texto = semAcento([m.nome, ...m.areas].join(" "));
    return palavras.every((p) => texto.includes(p));
  });
  const limpar = () => {
    setBusca("");
    setFiltro("");
  };

  return (
    <Estilo cor={dados.cor} passo={escolhido ? "agenda" : "lista"}>
      <div className="ag-topo" role="banner">
        {dados.logo && !semLogo ? (
          <img src={dados.logo} alt={dados.nome} onError={() => setSemLogo(true)} />
        ) : (
          <p className="ag-topo-nome">{dados.nome}</p>
        )}
        <h1>Agendamento on-line</h1>
      </div>
      <div className="ag-pagina" role="main">
        {escolhido ? (
          <App
            key={escolhido.id}
            clinic_id={dados.clinic_id}
            api_key={dados.api_key}
            environment={dados.environment}
            authorization_endpoint={dados.authorization_endpoint}
            development_endpoint={dados.development_endpoint}
            doctor_id={escolhido.id}
            doctor_name={escolhido.name}
            doctor_specialty={escolhido.specialty}
            doctor_photo={escolhido.photo}
            clinic_name={dados.nome}
            brand_color={dados.cor}
            onVoltarMudou={avisarVoltar}
            onBack={
              unico
                ? undefined
                : () => {
                    voltou.current = true;
                    setMedicoId(null);
                  }
            }
          />
        ) : (
          <>
            <Etapas nomes={["Médico", "Dia e horário", "Seus dados", "Confirmação"]} atual={0} />
            <Titulo focar={voltou.current}>Com quem você quer se consultar?</Titulo>
            <div className="ag-lista">
              <div className="ag-filtros">
                <div className="ag-campo">
                  <label htmlFor="ag-busca">Buscar por nome ou especialidade</label>
                  <input
                    id="ag-busca"
                    type="search"
                    value={busca}
                    autoComplete="off"
                    onChange={(e) => setBusca(e.target.value)}
                  />
                </div>
                {areas.length > 1 && (
                  <>
                    <div className="ag-campo ag-area-celular">
                      <label htmlFor="ag-area">Especialidade</label>
                      <select id="ag-area" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
                        <option value="">Todas</option>
                        {areas.map(([area, n]) => (
                          <option key={area} value={area}>{`${area} (${n})`}</option>
                        ))}
                      </select>
                    </div>
                    <fieldset className="ag-areas">
                      <legend>Especialidade</legend>
                      {[["", medicos.length] as [string, number], ...areas].map(([area, n]) => (
                        <label key={area}>
                          <input
                            type="radio"
                            name="ag-area"
                            checked={filtro === area}
                            onChange={() => setFiltro(area)}
                          />
                          <span>
                            {area || "Todas"} <small>{n}</small>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  </>
                )}
              </div>
              <div>
                <p className="ag-total" role="status">
                  {visiveis.length === 1
                    ? "1 profissional"
                    : visiveis.length > 1 && `${visiveis.length} profissionais`}
                </p>
                {visiveis.length === 0 ? (
                  <Aviso titulo="Nenhum profissional com essa busca">
                    <p>Confira a escrita ou veja a lista completa.</p>
                    <button type="button" className="ag-botao" data-tom="claro" onClick={limpar}>
                      Ver todos
                    </button>
                  </Aviso>
                ) : (
                  <ul className="ag-medicos">
                    {visiveis.map((m) => (
                      <li key={m.id}>
                        <button type="button" onClick={() => escolher(m.id)}>
                          <Avatar nome={m.nome} foto={m.photo} />
                          <span className="ag-medico-texto">
                            <b>{m.nome}</b>
                            {m.areas.join(" e ")}
                          </span>
                          <Seta para="direita" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </Estilo>
  );
};

export default AgendaClinica;
