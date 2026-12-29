import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Appointments, ExtraDate, Procedure, WorkingHours } from "../../types";
import { Aviso, Seta } from "../../ui/Pecas";
import { diaCurto, diaPorExtenso, hora } from "../../ui/texto";
import { availableDays, buildWorkingDaysMap, getSlots, SlotRules } from "./schedule";

type SchedulerProps = {
  onSelect: (date: Date) => void;
  workingHours: WorkingHours[];
  appointments: Appointments[];
  procedure: Procedure | undefined;
  selectedSlot?: Date | null;
  // Dia em que a grade abre, se ainda tiver horario. Ausente = a 1a data livre.
  openOn?: Date | null;
  // OLC-1070: quantos horarios oferecer por dia. `undefined`/`null`/<=0 = sem limite, que
  // e' o caso de toda clinica que nao configurou o recurso.
  maxSlotsPerDay?: number | null;
  // OLC-1373: datas adicionais de atendimento (`extra_dates` do token).
  extraDates?: ExtraDate[];
};

const PERIODOS = [
  { nome: "Manhã", de: 0, ate: 12 },
  { nome: "Tarde", de: 12, ate: 18 },
  { nome: "Noite", de: 18, ate: 24 },
];

const chaveDoDia = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const Scheduler: React.FC<SchedulerProps> = ({
  onSelect,
  workingHours,
  appointments,
  procedure,
  selectedSlot,
  openOn,
  maxSlotsPerDay,
  extraDates,
}) => {
  const rules: SlotRules = useMemo(
    () => ({
      workingDaysMap: buildWorkingDaysMap(workingHours),
      appointments,
      procedure,
      maxSlotsPerDay,
      extraDates,
    }),
    [workingHours, appointments, procedure, maxSlotsPerDay, extraDates]
  );
  const days = useMemo(() => availableDays(rules), [rules]);

  // OLC-1364: abre na PRIMEIRA data com horario livre. O dia que o paciente abriu e'
  // mantido quando a grade recarrega, se ainda tiver horario; senao volta para a primeira.
  // Ao voltar de outra etapa, abre no dia do horario ja' escolhido.
  const [openDay, setOpenDay] = useState<string | null>(openOn ? chaveDoDia(openOn) : null);
  const current = days.find((d) => chaveDoDia(d) === openDay) ?? days[0];
  const strip = useRef<HTMLDivElement>(null);

  // Trocou o procedimento, mudam os horarios: volta para o primeiro dia livre.
  const procedureKey = procedure ? `${procedure.id}:${procedure.time}` : null;
  const positionedFor = useRef(procedureKey);
  useLayoutEffect(() => {
    if (positionedFor.current === procedureKey) return;
    positionedFor.current = procedureKey;
    setOpenDay(null);
    if (strip.current) strip.current.scrollLeft = 0;
  }, [procedureKey]);

  // Traz o dia aberto para dentro da faixa (volta de outra etapa com um dia distante).
  useLayoutEffect(() => {
    const marcado = strip.current?.querySelector<HTMLElement>("[data-aberto]");
    if (marcado && strip.current)
      strip.current.scrollLeft = marcado.offsetLeft - strip.current.offsetLeft - 16;
  }, []);

  if (!procedure) return null;
  if (!current)
    return (
      <Aviso titulo="Nenhum horário disponível">
        <p>
          Não há horário livre para este atendimento nos próximos 60 dias. Escolha outro
          atendimento ou fale com a clínica.
        </p>
      </Aviso>
    );

  const slots = getSlots(current, rules);
  const rolar = (sentido: number) =>
    strip.current?.scrollBy?.({ left: sentido * strip.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <>
      <div className="ag-grupo" role="radiogroup" aria-labelledby="ag-dia-nome">
        <h3 id="ag-dia-nome">Dia</h3>
        <div className="ag-dias-setas">
          <button type="button" onClick={() => rolar(-1)} aria-label="Dias anteriores">
            <Seta para="esquerda" />
          </button>
          <button type="button" onClick={() => rolar(1)} aria-label="Próximos dias">
            <Seta para="direita" />
          </button>
        </div>
        <div className="ag-dias" ref={strip}>
          {days.map((day) => {
            const chave = chaveDoDia(day);
            const { semana, dia, mes } = diaCurto(day);
            const aberto = day === current;
            return (
              <label key={chave} className="ag-dia" data-aberto={aberto || undefined}>
                <input
                  type="radio"
                  name="ag-dia"
                  checked={aberto}
                  onChange={() => setOpenDay(chave)}
                  aria-label={diaPorExtenso(day)}
                />
                <span aria-hidden="true">
                  <small>{semana}</small>
                  <b>{dia}</b>
                  <small>{mes}</small>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="ag-grupo" role="radiogroup" aria-labelledby="ag-hora-nome">
        <h3 id="ag-hora-nome">Horário</h3>
        <p className="ag-dia-aberto">{diaPorExtenso(current)}</p>
        {PERIODOS.map(({ nome, de, ate }) => {
          const doPeriodo = slots.filter((s) => s.getHours() >= de && s.getHours() < ate);
          if (doPeriodo.length === 0) return null;
          return (
            <div key={nome} className="ag-periodo">
              <p>{nome}</p>
              <div className="ag-horas">
                {doPeriodo.map((slot) => (
                  <label key={slot.getTime()} className="ag-hora">
                    <input
                      type="radio"
                      name="ag-hora"
                      checked={selectedSlot?.getTime() === slot.getTime()}
                      onChange={() => onSelect(new Date(slot))}
                    />
                    <span>{hora(slot)}</span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export default Scheduler;
