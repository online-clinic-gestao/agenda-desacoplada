import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import Scheduler from "./components/Scheduler/Scheduler";
import { availableDays, buildWorkingDaysMap, getSlots } from "./components/Scheduler/schedule";
import { useForm, useWatch } from "react-hook-form";
import schema, {
  aplicarMascara,
  DadosPessoais,
  mascaraData,
  mascaraTelefone,
  nascimentoIso,
} from "./validation";
import { yupResolver } from "@hookform/resolvers/yup";
import { Api } from "./api";
import { OneTimeTokenResponse, Procedure } from "./types";
import { CONFIG } from "./config";
import {
  AgeRange,
  ageOn,
  ageRangeMessage,
  hasAgeRange,
  isPersonalDataRejection,
  isWithinAgeRange,
  parseBirthDate,
} from "./age";
import { Aviso, Avatar, Etapas, Titulo, Voltar } from "./ui/Pecas";
import { Cartao } from "./ui/Cartao";
import { diaCurto, diaPorExtenso, especialidades, hora, nomeProprio } from "./ui/texto";
import { Estilo } from "./ui/Estilo";

export type AppProps = {
  logo_url?: string;
  authorization_endpoint?: string;
  environment?: string;
  development_endpoint?: string;
  api_key?: string;
  doctor_id?: string;
  clinic_id?: string;
  // Opcionais, da pagina nova. Quem usa so' o `<decoupled-agenda>` nao precisa mandar.
  brand_color?: string;
  clinic_name?: string;
  doctor_name?: string;
  doctor_specialty?: string;
  doctor_photo?: string;
  // Volta para a lista de medicos. Sem ele (medico unico), a etapa "Médico" nao aparece.
  onBack?: () => void;
  // Quem hospeda recebe a acao de voltar da etapa atual (`null` = nao ha para onde), para
  // ligar o botao voltar do celular.
  onVoltarMudou?: (voltar: (() => void) | null) => void;
};

type Passo = "horario" | "dados" | "confirmar" | "pronto";
const PASSOS: Passo[] = ["horario", "dados", "confirmar"];
const NOMES = ["Dia e horário", "Seus dados", "Confirmação"];

const Campo: React.FC<{
  id: string;
  nome: string;
  erro?: string;
  ajuda?: string;
  children: (a11y: object) => React.ReactNode;
}> = ({ id, nome, erro, ajuda, children }) => (
  <div className="ag-campo" data-erro={erro ? true : undefined}>
    <label htmlFor={id}>{nome}</label>
    {ajuda && <p id={`${id}-ajuda`}>{ajuda}</p>}
    {children({
      id,
      "aria-invalid": erro ? true : undefined,
      "aria-describedby":
        [ajuda && `${id}-ajuda`, erro && `${id}-erro`].filter(Boolean).join(" ") || undefined,
    })}
    {erro && (
      <p id={`${id}-erro`} className="ag-campo-erro">
        {erro}
      </p>
    )}
  </div>
);

const SEM_RESPOSTA = {
  titulo: "A agenda não respondeu",
  texto:
    "O pedido pode ter chegado à clínica ou não. Confira sua internet e toque em Confirmar agendamento de novo. Antes de enviar, a tela confere se ele já foi gravado.",
};

const regrasDe = (oferta: OneTimeTokenResponse, procedure?: Procedure) => ({
  workingDaysMap: buildWorkingDaysMap(oferta.working_hours),
  appointments: oferta.appointments,
  procedure,
  maxSlotsPerDay: oferta.max_slots_per_day,
  extraDates: oferta.extra_dates,
});

const App: React.FC<AppProps> = (props) => {
  const { logo_url, authorization_endpoint, environment, development_endpoint } = props;
  const { api_key, doctor_id, clinic_id, onBack } = props;
  if (logo_url) CONFIG.WHITELABEL_LOGO = logo_url;
  if (authorization_endpoint) CONFIG.AUTHORIZATION_ENDPOINT = authorization_endpoint;
  if (environment) CONFIG.ENVIRONMENT = environment;
  if (environment === "DEVELOPMENT") {
    if (development_endpoint) CONFIG.DEVELOPMENT_ENDPOINT = development_endpoint;
    if (api_key) CONFIG.X_API_KEY = api_key;
    if (doctor_id) CONFIG.DOCTOR_ID = doctor_id;
    if (clinic_id) CONFIG.CLINIC_ID = clinic_id;
  }

  const {
    register,
    handleSubmit,
    formState: { errors },
    trigger,
    control,
    getValues,
    setValue,
    reset,
  } = useForm({
    resolver: yupResolver(schema),
    mode: "onTouched",
    defaultValues: {
      name: "",
      phone: "",
      email: "",
      birth_date: "",
      procedure: "",
      health_operator: "",
    },
  });

  // Campo ja' marcado com erro e' conferido a cada tecla. Se o erro so' sumisse ao sair do
  // campo, o botao Continuar mudaria de lugar embaixo do dedo e o toque se perderia.
  type Campos = "name" | "phone" | "email" | "birth_date";
  const campo = (nome: Campos, mascara?: (valor: string) => string) =>
    register(nome, {
      onChange: (e) => {
        if (mascara) {
          const { valor, cursor } = aplicarMascara(mascara, e.target.value, e.target.selectionStart);
          setValue(nome, valor);
          // Corrigir um numero no meio nao pode jogar o cursor para o fim.
          e.target.setSelectionRange?.(cursor, cursor);
        }
        if (errors[nome]) trigger(nome);
      },
    });

  const [api] = useState(() => new Api());
  const [passo, setPasso] = useState<Passo>("horario");
  const [oferta, setOferta] = useState<OneTimeTokenResponse | null>(null);
  const [falhou, setFalhou] = useState<false | "sem-resposta" | "recusado">(false);
  const [enviando, setEnviando] = useState(false);
  // Na hora, e nao no proximo render: dois toques seguidos criariam dois agendamentos.
  const envioAberto = useRef(false);
  const [aviso, setAviso] = useState<{ titulo: string; texto?: string } | null>(null);
  const [faltaHorario, setFaltaHorario] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<Date | null>(null);
  // Dia do ultimo horario escolhido: se ele for recusado, a grade reabre no mesmo dia.
  const ultimoDia = useRef<Date | null>(null);
  if (selectedSlot) ultimoDia.current = selectedSlot;
  const raiz = useRef<HTMLDivElement>(null);
  const abriu = useRef(false);

  const [procedureId, healthOperator] = useWatch({
    control,
    name: ["procedure", "health_operator"],
  });
  const procedures = useMemo(() => oferta?.procedures ?? [], [oferta]);
  const procedure = procedures.find((p) => p.id == procedureId);
  const healthOperators = useMemo(() => procedure?.health_operators ?? [], [procedure]);
  const convenio = healthOperators.find((o) => o.id == healthOperator);
  // OLC-1028: faixa etaria do medico; `null` nos dois lados = sem restricao.
  const ageRange: AgeRange = { min: oferta?.min_age ?? null, max: oferta?.max_age ?? null };

  // Carrega (ou recarrega) token, procedimentos e grade. Usado na abertura da tela e
  // depois de cada tentativa de agendar -- com sucesso ou recusa --, para que o
  // `max_slots_per_day` (OLC-1070) e os ocupados nunca fiquem desatualizados.
  // Se a recarga falha, a oferta anterior continua na tela (o paciente nao perde o que
  // escolheu) e o token e' renovado antes do proximo envio.
  const tokenVelho = useRef(false);
  const loadOneTimeToken = (): Promise<OneTimeTokenResponse | null> => {
    setFalhou(false);
    return api
      .getOneTimeToken()
      .then((nova) => {
        tokenVelho.current = false;
        setOferta(nova);
        return nova;
      })
      .catch((error) => {
        tokenVelho.current = true;
        // O servidor respondeu com erro: a internet do paciente esta' boa.
        setFalhou(axios.isAxiosError(error) && error.response ? "recusado" : "sem-resposta");
        return null;
      });
  };
  useEffect(() => {
    loadOneTimeToken();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Opcao unica nao e' pergunta: ja' vem escolhida.
  useEffect(() => {
    if (procedures.length === 1 && !procedureId) setValue("procedure", String(procedures[0].id));
  }, [procedures, procedureId, setValue]);
  useEffect(() => {
    if (!procedure) return;
    // Trocou o atendimento: o convenio e o horario so' ficam se ainda valerem para ele.
    if (healthOperators.length === 1) setValue("health_operator", String(healthOperators[0].id));
    else if (healthOperator && !convenio) setValue("health_operator", "");
  }, [procedure, healthOperators, healthOperator, convenio, setValue]);

  // Cada etapa comeca do topo.
  useEffect(() => {
    if (!abriu.current) {
      abriu.current = true;
      return;
    }
    raiz.current?.scrollIntoView?.({ block: "start" });
  }, [passo]);

  const irPara = (novo: Passo) => {
    setAviso(null);
    setPasso(novo);
  };

  const semDias = useMemo(
    () => !!oferta && !!procedure && availableDays(regrasDe(oferta, procedure)).length === 0,
    [oferta, procedure]
  );
  const horarioLivre = (de: OneTimeTokenResponse, horario: Date, id: string) =>
    getSlots(horario, regrasDe(de, de.procedures.find((p) => p.id == id))).some((s) => s.getTime() === horario.getTime());

  const escolherAtendimento = (id: string) => {
    setValue("procedure", id, { shouldValidate: true });
    if (selectedSlot && oferta && !horarioLivre(oferta, selectedSlot, id)) setSelectedSlot(null);
  };

  // OLC-1028: idade na DATA DA CONSULTA, a mesma conta que a rota faz e que decide.
  const foraDaIdade = (horario: Date) => {
    const birth = parseBirthDate(nascimentoIso(getValues().birth_date));
    return (
      !!birth && hasAgeRange(ageRange) && !isWithinAgeRange(ageOn(birth, horario), ageRange)
    );
  };
  const recusarIdade = () => {
    setPasso("dados");
    setAviso({
      titulo: "Não foi possível seguir com este profissional",
      texto: ageRangeMessage(ageRange),
    });
  };

  const continuarHorario = async () => {
    const ok = await trigger(["procedure", "health_operator"]);
    setFaltaHorario(!selectedSlot);
    if (ok && selectedSlot) return irPara("dados");
    // Leva ao primeiro campo que falta.
    setTimeout(() => {
      const alvo = raiz.current?.querySelector<HTMLElement>("[data-erro]");
      alvo?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      alvo?.querySelector<HTMLElement>("select, input")?.focus({ preventScroll: true });
    });
  };

  const continuarDados = async () => {
    const ok = await trigger(["name", "phone", "email", "birth_date"], { shouldFocus: true });
    if (!ok || !selectedSlot) return;
    if (foraDaIdade(selectedSlot)) return recusarIdade();
    irPara("confirmar");
  };

  // Envios que ficaram sem resposta. A rota nao confere conflito e pode gravar depois de a
  // tela desistir de esperar; antes de qualquer envio seguinte, mesmo de OUTRO horario, a
  // grade e' recarregada e estes sao conferidos.
  const semResposta = useRef<{ horario: Date; procedure: string }[]>([]);
  const talvezGravado = (de: OneTimeTokenResponse) =>
    // Sem o limite por dia: fora dos N primeiros nao quer dizer ocupado.
    semResposta.current.find(
      (e) => !horarioLivre({ ...de, max_slots_per_day: null }, e.horario, e.procedure)
    )?.horario;

  // O horario aparece ocupado: pode ter sido a propria tentativa. O paciente e' avisado uma
  // vez; se mesmo assim escolher outro, a escolha e' dele.
  const semCerteza = (horario: Date) => {
    semResposta.current = semResposta.current.filter(
      (e) => e.horario.getTime() !== horario.getTime()
    );
    setSelectedSlot(null);
    setPasso("horario");
    setAviso({
      titulo: "Não sabemos se o agendamento foi feito",
      texto: `A conexão falhou e o horário das ${hora(horario)} de ${diaPorExtenso(
        horario
      ).toLowerCase()} não está mais livre. Pode ter sido você. Fale com a clínica antes de marcar outro.`,
    });
  };

  const create = async (data: DadosPessoais) => {
    if (selectedSlot === null || envioAberto.current) return;
    if (foraDaIdade(selectedSlot)) return recusarIdade();
    const b = new Date(selectedSlot);
    const offset = new Date().getTimezoneOffset();
    b.setMinutes(b.getMinutes() - offset);

    setAviso(null);
    envioAberto.current = true;
    setEnviando(true);
    try {
      const recarregar = tokenVelho.current || semResposta.current.length > 0;
      const atualizada = recarregar ? await loadOneTimeToken() : oferta;
      if (!atualizada) return setAviso(SEM_RESPOSTA);
      const gravado = talvezGravado(atualizada);
      if (gravado) return semCerteza(gravado);
      if (!horarioLivre(atualizada, selectedSlot, data.procedure)) {
        setSelectedSlot(null);
        setPasso("horario");
        return setAviso({
          titulo: "Este horário não está mais livre",
          texto: "Outra pessoa marcou antes. Escolha outro horário.",
        });
      }
      await api.createAppointment(
        { ...data, birth_date: nascimentoIso(data.birth_date), date: b },
        atualizada.access_token
      );
      // Confirmado: "Marcar outro horario" comeca sem duvida pendente.
      semResposta.current = [];
      irPara("pronto");
    } catch (error) {
      // OLC-1070: a rota explica a recusa em `message` ("Este horario nao esta mais
      // disponivel...", bloqueio, conflito).
      const resposta = axios.isAxiosError(error) ? error.response?.data : undefined;
      const message = typeof resposta?.message === "string" ? resposta.message : undefined;
      const isRejected = axios.isAxiosError(error) && error.response?.status === 400;
      // Com o limite por dia, a grade muda quando outro paciente agenda ou cancela:
      // recarrega sempre. Na recusa (400) o horario escolhido deixa de valer e o paciente
      // volta para escolher outro -- menos na recusa pela idade/nascimento (OLC-1028), em
      // que o que precisa mudar sao os dados pessoais.
      if (!isRejected)
        semResposta.current.push({ horario: selectedSlot, procedure: data.procedure });
      const nova = await loadOneTimeToken();
      const gravado = nova && talvezGravado(nova);
      if (isRejected) {
        if (isPersonalDataRejection(resposta)) {
          setPasso("dados");
        } else {
          setSelectedSlot(null);
          setPasso("horario");
        }
        setAviso({
          titulo: "Não foi possível agendar",
          texto: message ?? "Escolha outro horário.",
        });
      } else if (gravado) {
        semCerteza(gravado);
      } else if (!nova) {
        setAviso(SEM_RESPOSTA);
      } else {
        setAviso({
          titulo: "O agendamento não foi concluído",
          texto:
            message ??
            "Confira sua internet e toque em Confirmar agendamento de novo. Se continuar, fale com a clínica.",
        });
      }
    } finally {
      envioAberto.current = false;
      setEnviando(false);
    }
  };

  const marcarOutro = () => {
    if (onBack) return onBack();
    reset();
    setSelectedSlot(null);
    setOferta(null);
    irPara("horario");
    loadOneTimeToken();
  };

  const voltar = {
    horario: onBack ?? null,
    dados: () => irPara("horario"),
    confirmar: () => irPara("dados"),
    pronto: marcarOutro,
  }[passo];
  const { onVoltarMudou } = props;
  useEffect(() => {
    // Durante o envio a tela nao volta: o paciente precisa ver a resposta.
    onVoltarMudou?.(enviando ? () => {} : voltar);
  });

  const medico = props.doctor_name ? nomeProprio(props.doctor_name) : undefined;
  const especialidade = especialidades(props.doctor_specialty).join(" e ") || undefined;
  const nomes = onBack ? ["Médico", ...NOMES] : NOMES;
  const atual = passo === "pronto" ? nomes.length - 1 : PASSOS.indexOf(passo) + (onBack ? 1 : 0);
  const cartao = {
    clinica: props.clinic_name,
    medico,
    especialidade,
    atendimento: procedure && nomeProprio(procedure.name),
    convenio: convenio && nomeProprio(convenio.name),
    horario: selectedSlot,
  };

  const avisoDaEtapa = aviso && (
    <Aviso titulo={aviso.titulo} tom="erro">
      {aviso.texto && <p>{aviso.texto}</p>}
    </Aviso>
  );

  const etapaHorario = () => {
    if (falhou && !oferta)
      return (
        <Aviso titulo="Não foi possível carregar os horários" tom="erro">
          <p>
            {falhou === "recusado"
              ? "Tente de novo. Se continuar, fale com a clínica."
              : "Confira sua internet e tente de novo."}
          </p>
          <button type="button" className="ag-botao" onClick={loadOneTimeToken}>
            Tentar de novo
          </button>
        </Aviso>
      );
    if (!oferta)
      return (
        <div className="ag-carregando" role="status">
          <p>Carregando os horários…</p>
          <span />
          <span />
          <span />
        </div>
      );
    if (procedures.length === 0)
      return (
        <Aviso titulo="Sem agendamento on-line no momento">
          <p>Este profissional não tem atendimento aberto pela internet. Fale com a clínica.</p>
        </Aviso>
      );
    const semHorario = faltaHorario && !selectedSlot;
    return (
      <>
        <div className="ag-dupla">
          <Campo id="ag-procedure" nome="Atendimento" erro={errors.procedure?.message}>
            {(a11y) => (
              <select
                {...a11y}
                value={procedureId}
                onChange={(e) => escolherAtendimento(e.target.value)}
              >
                <option value="" disabled>
                  Escolha o atendimento
                </option>
                {procedures.map((p) => (
                  <option key={p.id} value={p.id}>
                    {nomeProprio(p.name)}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo id="ag-operator" nome="Convênio" erro={procedure && errors.health_operator?.message}>
            {(a11y) => (
              <select
                {...a11y}
                value={healthOperator}
                disabled={!procedure}
                onChange={(e) =>
                  setValue("health_operator", e.target.value, { shouldValidate: true })
                }
              >
                <option value="" disabled>
                  {procedure ? "Escolha o convênio" : "Escolha antes o atendimento"}
                </option>
                {healthOperators.map((o) => (
                  <option key={o.id} value={o.id}>
                    {nomeProprio(o.name)}
                  </option>
                ))}
              </select>
            )}
          </Campo>
        </div>
        {!procedure && (
          <p className="ag-dica">Escolha o atendimento para ver os dias com horário livre.</p>
        )}
        {procedure && healthOperators.length === 0 && (
          <Aviso titulo="Este atendimento não tem convênio liberado">
            <p>Escolha outro atendimento ou fale com a clínica.</p>
          </Aviso>
        )}
        <div data-erro={semHorario || undefined}>
          <Scheduler
            workingHours={oferta.working_hours}
            appointments={oferta.appointments}
            onSelect={setSelectedSlot}
            procedure={procedure}
            selectedSlot={selectedSlot}
            openOn={ultimoDia.current}
            maxSlotsPerDay={oferta.max_slots_per_day}
            extraDates={oferta.extra_dates}
          />
          {semHorario && procedure && (
            <p className="ag-campo-erro" role="alert">
              Escolha um horário para continuar.
            </p>
          )}
        </div>
        {!semDias && (
          <div className="ag-barra">
            <p aria-live="polite">
              {selectedSlot && (
                <>
                  <b>{hora(selectedSlot)}</b>
                  {`${diaCurto(selectedSlot).semana}, ${diaCurto(selectedSlot).dia} de ${diaCurto(selectedSlot).mes}`}
                </>
              )}
            </p>
            <button type="button" className="ag-botao" onClick={continuarHorario}>
              Continuar
            </button>
          </div>
        )}
      </>
    );
  };

  const etapaDados = () => (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        continuarDados();
      }}
    >
      <Campo id="ag-name" nome="Nome completo" erro={errors.name?.message}>
        {(a11y) => <input {...a11y} {...campo("name")} type="text" autoComplete="name" />}
      </Campo>
      <Campo id="ag-birth" nome="Data de nascimento" erro={errors.birth_date?.message}>
        {(a11y) => (
          <input
            {...a11y}
            {...campo("birth_date", mascaraData)}
            type="text"
            inputMode="numeric"
            placeholder="dd/mm/aaaa"
          />
        )}
      </Campo>
      <Campo id="ag-phone" nome="Celular com DDD" erro={errors.phone?.message}>
        {(a11y) => (
          <input
            {...a11y}
            {...campo("phone", mascaraTelefone)}
            type="tel"
            autoComplete="tel-national"
            placeholder="(00) 00000-0000"
          />
        )}
      </Campo>
      <Campo id="ag-email" nome="E-mail" erro={errors.email?.message}>
        {(a11y) => (
          <input
            {...a11y}
            {...campo("email")}
            type="email"
            autoComplete="email"
            autoCapitalize="none"
          />
        )}
      </Campo>
      <div className="ag-barra">
        <p />
        <button type="submit" className="ag-botao">
          Continuar
        </button>
      </div>
    </form>
  );

  const etapaConfirmar = () => {
    const v = getValues();
    return (
      <>
        <dl className="ag-conferir">
          {(
            [
              ["Nome", v.name],
              ["Nascimento", v.birth_date],
              ["Celular", v.phone],
              ["E-mail", v.email],
            ] as const
          ).map(([nome, valor]) => (
            <div key={nome}>
              <dt>{nome}</dt>
              <dd>{valor}</dd>
            </div>
          ))}
        </dl>
        <div className="ag-alterar">
          <button
            type="button"
            className="ag-link"
            disabled={enviando}
            onClick={() => irPara("dados")}
          >
            Alterar meus dados
          </button>
          <button
            type="button"
            className="ag-link"
            disabled={enviando}
            onClick={() => irPara("horario")}
          >
            Alterar dia e horário
          </button>
        </div>
        <div className="ag-barra">
          <p />
          <button
            type="button"
            className="ag-botao"
            aria-disabled={enviando || undefined}
            onClick={() => handleSubmit(create)()}
          >
            {enviando ? "Agendando…" : "Confirmar agendamento"}
          </button>
        </div>
      </>
    );
  };

  const titulos: Record<Passo, string> = {
    horario: "Escolha o dia e o horário",
    dados: "Quem vai ser atendido?",
    confirmar: "Confira antes de confirmar",
    pronto: "Agendamento realizado",
  };

  return (
    <Estilo cor={props.brand_color} raiz={raiz} passo={passo}>
      {/* Na pagina nova o logo fica no topo; aqui so' para quem usa a agenda solta. */}
      {!props.clinic_name && CONFIG.WHITELABEL_LOGO && (
        <img className="ag-logo" src={CONFIG.WHITELABEL_LOGO} alt="" />
      )}
      {passo !== "pronto" && <Etapas nomes={nomes} atual={atual} />}
      <div className="ag-colunas">
        <div className="ag-principal">
          {voltar && passo !== "pronto" && !enviando && (
            <Voltar onClick={voltar}>{passo === "horario" ? "Trocar de médico" : "Voltar"}</Voltar>
          )}
          {passo === "horario" && medico && (
            <div className="ag-medico-topo">
              <Avatar nome={medico} foto={props.doctor_photo} />
              <p>
                <b>{medico}</b>
                {especialidade}
              </p>
            </div>
          )}
          <Titulo key={passo} focar={passo !== "horario" || !!onBack || !!aviso}>
            {titulos[passo]}
          </Titulo>
          {avisoDaEtapa}
          {(passo === "dados" || passo === "confirmar") && (
            <div className="ag-so-celular">
              <Cartao {...cartao} compacto={passo === "dados"} />
            </div>
          )}
          {passo === "horario" && etapaHorario()}
          {passo === "dados" && etapaDados()}
          {passo === "confirmar" && etapaConfirmar()}
          {passo === "pronto" && (
            <>
              <p className="ag-pronto-texto">
                Guarde este cartão: tire um print da tela ou anote o dia e a hora.
              </p>
              <Cartao {...cartao} paciente={getValues().name} />
              <button type="button" className="ag-botao" data-tom="claro" onClick={marcarOutro}>
                Marcar outro horário
              </button>
            </>
          )}
        </div>
        {passo !== "pronto" && (
          <div className="ag-lateral">
            <Cartao {...cartao} />
          </div>
        )}
      </div>
    </Estilo>
  );
};

export default App;
