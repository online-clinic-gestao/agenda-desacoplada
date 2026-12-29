import { Appointments, ExtraDate, Procedure, WorkingHours } from "../../types";

// OLC-1364: as contas da grade saem do `Scheduler` para funcoes PURAS -- sem `setState` e
// sem mutar a data recebida --, para que possam ser testadas sem renderizar o componente.

export type WorkingDaysMap = { [weekday: number]: WorkingHours };

export type SlotRules = {
  workingDaysMap: WorkingDaysMap;
  appointments: Appointments[];
  procedure: Procedure | undefined;
  // OLC-1070: quantos horarios oferecer por dia. `undefined`/`null`/<=0 = sem limite.
  maxSlotsPerDay?: number | null;
  // "Agora". So' os testes informam; na tela e' sempre o relogio.
  now?: Date;
  // OLC-1373: datas adicionais de atendimento (`extra_dates` do token). Ausente = nenhuma.
  extraDates?: ExtraDate[];
};

// OLC-1364: ate quantos dias a frente de hoje a tela oferece horario.
//
// O `one-time-token` so' informa os ocupados de amanha ate hoje+61
// (`_get_appointments_hours`, no consultorio). Dali em diante a tela nao sabe o que esta
// ocupado e mostraria tudo como livre -- e a rota de gravacao nao confere conflito com
// agendamento existente, entao gravaria por cima. Com a grade
// abrindo sozinha na 1a data livre, o medico lotado cairia direto nesse trecho.
//
// 60, e nao 61: um dia de folga para a tela que ficou aberta de um dia para o outro (os
// ocupados sao os de quando o token foi carregado) e para relogio/fuso do paciente
// diferente do servidor.
export const MAX_DAYS_AHEAD = 60;

const lastOfferedMoment = (now: Date) =>
  new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + MAX_DAYS_AHEAD,
    23,
    59,
    59,
    999
  );

export const buildWorkingDaysMap = (workingHours: WorkingHours[]): WorkingDaysMap =>
  workingHours.reduce((acc: WorkingDaysMap, curr) => {
    acc[curr.weekday] = curr;
    return acc;
  }, {});

// Os ocupados em milissegundos, convertidos uma vez por lista: a tela confere 61 dias, e
// refazer `new Date` a cada horario travava o celular com o medico de agenda cheia.
const convertidos = new WeakMap<Appointments[], { start: number; end: number }[]>();
const emMs = (appointments: Appointments[]) => {
  let lista = convertidos.get(appointments);
  if (!lista) {
    lista = appointments.map((a) => ({
      start: new Date(a.start).getTime(),
      end: new Date(a.end).getTime(),
    }));
    convertidos.set(appointments, lista);
  }
  return lista;
};

export const getSlots = (day: Date, rules: SlotRules): Date[] => {
  const { workingDaysMap, appointments, procedure, maxSlotsPerDay } = rules;
  const now = rules.now ?? new Date();
  const offset = now.getTimezoneOffset();
  // OLC-1364: alem de `MAX_DAYS_AHEAD` nao ha horario. Aqui, e nao na lista de dias, para
  // que valha para todo mundo que pergunta por horario.
  if (day > lastOfferedMoment(now)) return [];
  // Create a copy to avoid mutating the original date
  const dayForCalculation = new Date(day);
  dayForCalculation.setMinutes(dayForCalculation.getMinutes() - offset);
  if (!procedure) return [];
  // get day in format YYYY-MM-DD
  const date = dayForCalculation.toISOString().split("T")[0];
  // OLC-1373: as faixas do dia sao a semanal (se o dia da semana e' atendido) MAIS as das
  // datas adicionais daquela data -- soma, nao substitui. E' a mesma conta do backend
  // (`faixas_do_dia` + `horario_dentro_da_oferta`), que confere a gravacao: cada faixa gera
  // a sua grade a partir do proprio inicio, horario repetido sai uma vez so' e o corte de
  // N (abaixo) vale sobre a uniao ordenada.
  const intervals: { start: string; end: string }[] = [];
  // OLC-1373 (code review): o dia da semana sai de `day`, no horario local -- o mesmo dia
  // de `date`. `dayForCalculation` (menos o offset) caia no dia ANTERIOR quando a tela era
  // aberta entre 00:00 e 02:59, e a faixa de segunda aparecia na terca (com data adicional
  // na terca, a gravacao passaria a aceitar esses horarios).
  const timeInterval = workingDaysMap[day.getDay()];
  if (timeInterval) intervals.push(timeInterval);
  for (const extra of rules.extraDates ?? []) {
    if (extra.date === date) intervals.push(extra);
  }
  if (intervals.length === 0) return [];

  // So' os ocupados que podem tocar alguma faixa do dia: a conta abaixo e' a mesma, com
  // dezenas de comparacoes por horario em vez de centenas.
  const first = Math.min(...intervals.map((i) => new Date(`${date}T${i.start}`).getTime()));
  const last = Math.max(...intervals.map((i) => new Date(`${date}T${i.end}`).getTime()));
  const busy = emMs(appointments).filter(
    ({ start, end }) => start <= last && (end > first || start > first)
  );
  const duration = procedure.time * 60000;
  const offered = new Map<number, Date>();
  for (const interval of intervals) {
    const start = new Date(`${date}T${interval.start}`);
    const end = new Date(`${date}T${interval.end}`);
    // OLC-1070: o horario tem de CABER inteiro no expediente, e nao so' comecar antes do
    // fim. E' a mesma conta do backend (`slots_livres`, `slot_inicio + passo <= fim`),
    // que confere a gravacao: com `moving < end` a tela oferecia, p.ex., 11:45 num
    // expediente ate 12:00 com procedimento de 45min, e a rota recusava.
    for (
      let moving = new Date(start);
      moving.getTime() + procedure.time * 60000 <= end.getTime();
      moving.setMinutes(moving.getMinutes() + procedure.time)
    ) {
      if (moving < now) continue;
      if (
        !busy.some(({ start, end }) => {
          const slot = moving.getTime();
          return (slot >= start && slot < end) || (slot < start && slot + duration > start);
        })
      )
        offered.set(moving.getTime(), new Date(moving));
    }
  }
  const slots = [...offered.values()].sort((a, b) => a.getTime() - b.getTime());

  // OLC-1070: a clinica pode limitar quantos horarios o paciente ve por dia, para os
  // agendamentos ficarem colados e o medico nao ficar ocioso entre um e outro.
  //
  // O corte e' o ULTIMO passo, sobre a lista ja filtrada: sao os N primeiros horarios
  // LIVRES do dia. Cortar antes de remover os ocupados ofereceria horario indisponivel.
  //
  // Aqui, e nao no backend, porque a contagem depende da duracao do procedimento que o
  // paciente escolheu (`procedure.time`) -- o `one-time-token` responde antes dessa
  // escolha e so consegue delimitar uma JANELA de tempo. Com o corte aqui sao sempre N,
  // qualquer que seja a duracao.
  //
  // Sem o parametro (`undefined`/`null`/<=0) nada e' cortado: a clinica que nao pediu o
  // recurso continua vendo a grade inteira, byte a byte como antes.
  if (maxSlotsPerDay != null && maxSlotsPerDay > 0)
    return slots.slice(0, maxSlotsPerDay);

  return slots;
};

// Todos os dias com horario, de hoje ate `MAX_DAYS_AHEAD`: a faixa de dias da tela.
export const availableDays = (rules: SlotRules): Date[] => {
  const now = rules.now ?? new Date();
  const days: Date[] = [];
  for (let i = 0; i <= MAX_DAYS_AHEAD; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    if (getSlots(day, rules).length > 0) days.push(day);
  }
  return days;
};
