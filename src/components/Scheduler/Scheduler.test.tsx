import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Appointments, Procedure, WorkingHours } from "../../types";
import Scheduler from "./Scheduler";
import {
  at,
  busyWeekly,
  expedient,
  hhmm,
  MONDAY,
  NOW,
  procedure,
  ymd,
} from "./testFixtures";

const WEEKDAYS = [1, 2, 3, 4, 5].map((weekday) => expedient(weekday));
// Medico so' de segunda, com as segundas cheias ate 09/11: a 1a data livre (16/11) fica a
// 52 dias de NOW -- o caso observado na Concon.
const CONCON_APPOINTMENTS = busyWeekly(at(2026, 9, 28), at(2026, 11, 9));

type Props = {
  workingHours: WorkingHours[];
  appointments?: Appointments[];
  procedure?: Procedure;
  maxSlotsPerDay?: number | null;
};

const renderScheduler = (props: Props) => {
  const onSelect = vi.fn();
  const element = (p: Props) => (
    <Scheduler
      onSelect={onSelect}
      workingHours={p.workingHours}
      appointments={p.appointments ?? []}
      procedure={"procedure" in p ? p.procedure : procedure}
      maxSlotsPerDay={p.maxSlotsPerDay}
    />
  );
  const result = render(element(props));

  const days = () =>
    within(screen.getByRole("radiogroup", { name: "Dia" })).getAllByRole("radio");
  const openDay = () => {
    const open = days().find((d) => (d as HTMLInputElement).checked)!;
    return open.getAttribute("aria-label")!;
  };
  // Os horarios do dia aberto, na ordem da tela. Clica em cada um e le a data que chega no
  // `onSelect` -- e' o que o paciente de fato escolhe.
  const openSlots = (): Date[] => {
    onSelect.mockClear();
    screen
      .queryAllByRole("radio", { name: /^\d{2}:\d{2}$/ })
      .forEach((radio) => fireEvent.click(radio));
    return onSelect.mock.calls.map(([date]) => date as Date);
  };
  // Tudo o que a tela oferece: abre dia por dia.
  const offeredSlots = (): Date[] => {
    if (screen.queryAllByRole("radio").length === 0) return [];
    return days().flatMap((_, i) => {
      fireEvent.click(days()[i]);
      return openSlots();
    });
  };
  const offeredDays = () => [...new Set(ymd(offeredSlots()))];

  return {
    ...result,
    rerender: (next: Props) => result.rerender(element(next)),
    days,
    openDay,
    openSlots,
    offeredSlots,
    offeredDays,
  };
};

const chooseDay = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));

describe("Scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("nao renderiza nada enquanto o procedimento nao foi escolhido", () => {
    const { container } = renderScheduler({
      workingHours: WEEKDAYS,
      procedure: undefined,
    });

    expect(container).toBeEmptyDOMElement();
  });

  describe("abertura (OLC-1364)", () => {
    it("CA1: 1a data livre a mais de 50 dias -> ja abre nela, sem clicar em nada", () => {
      const { openDay, openSlots, offeredDays } = renderScheduler({
        workingHours: [expedient(MONDAY)],
        appointments: CONCON_APPOINTMENTS,
      });

      expect(openDay()).toBe("Segunda-feira, 16 de novembro");
      expect(ymd(openSlots())[0]).toBe("2026-11-16");
      // So' as segundas ate hoje + 60 dias (24/11): dali em diante a tela nao sabe o que
      // esta ocupado.
      expect(offeredDays()).toEqual(["2026-11-16", "2026-11-23"]);
    });

    it("CA3: medico com horario nos proximos dias -> abre no primeiro e oferece todos", () => {
      const { days, openDay, openSlots } = renderScheduler({ workingHours: WEEKDAYS });

      expect(openDay()).toBe("Segunda-feira, 28 de setembro");
      expect(hhmm(openSlots())).toEqual(["08:00", "08:30", "09:00", "09:30"]);
      // Todo dia util ate hoje + 60 dias. Le os rotulos: abrir os 42 dias seria lento.
      const labels = days().map((d) => d.getAttribute("aria-label"));
      expect(labels).toHaveLength(42);
      expect(labels.slice(0, 6)).toEqual([
        "Segunda-feira, 28 de setembro",
        "Terça-feira, 29 de setembro",
        "Quarta-feira, 30 de setembro",
        "Quinta-feira, 1 de outubro",
        "Sexta-feira, 2 de outubro",
        "Segunda-feira, 5 de outubro",
      ]);
      expect(labels[41]).toBe("Terça-feira, 24 de novembro");
    });

    it("CA4: com limite por dia, a abertura distante mostra so' os N primeiros livres", () => {
      const { offeredSlots } = renderScheduler({
        workingHours: [expedient(MONDAY)],
        appointments: [
          ...CONCON_APPOINTMENTS,
          // Na 1a data livre, o 1o horario esta ocupado: o corte vem depois dele.
          { start: "2026-11-16T08:00:00", end: "2026-11-16T08:30:00" },
        ],
        maxSlotsPerDay: 2,
      });

      const slots = offeredSlots();
      expect(ymd(slots)[0]).toEqual("2026-11-16");
      expect(hhmm(slots.slice(0, 2))).toEqual(["08:30", "09:00"]);
      // 16/11 e 23/11 (a janela de 60 dias acaba em 24/11), 2 horarios em cada.
      expect(slots).toHaveLength(2 * 2);
      for (let i = 2; i < slots.length; i += 2)
        expect(hhmm(slots.slice(i, i + 2))).toEqual(["08:00", "08:30"]);
    });
  });

  describe("sem horario (CA2)", () => {
    const NO_SLOTS = "Nenhum horário disponível";

    it("medico sem expediente -> mensagem, e nao uma grade vazia", () => {
      const { offeredSlots } = renderScheduler({ workingHours: [] });

      expect(screen.getByText(NO_SLOTS)).toBeInTheDocument();
      expect(offeredSlots()).toEqual([]);
    });

    it("tudo ocupado no periodo que a tela alcanca -> mensagem", () => {
      // Segundas cheias ate 30/11; de 25/09 a tela vai ate 24/11 (hoje + 60 dias).
      renderScheduler({
        workingHours: [expedient(MONDAY)],
        appointments: busyWeekly(at(2026, 9, 28), at(2026, 11, 30)),
      });

      expect(screen.getByText(NO_SLOTS)).toBeInTheDocument();
    });

    it("1a data livre alem de hoje + 60 dias -> mensagem, e a data nao e' oferecida", () => {
      // Medico so' de quarta, com as quartas cheias ate 18/11: a 1a livre (25/11) fica a 61
      // dias, fora da janela de ocupados do backend. Nada e' ocupado dali em diante, mas a
      // tela nao tem como saber.
      const WEDNESDAY = 3;
      const { offeredSlots } = renderScheduler({
        workingHours: [expedient(WEDNESDAY)],
        appointments: busyWeekly(at(2026, 9, 30), at(2026, 11, 18)),
      });

      expect(screen.getByText(NO_SLOTS)).toBeInTheDocument();
      expect(offeredSlots()).toEqual([]);
    });

    it("1a data livre exatamente em hoje + 60 dias -> abre nela", () => {
      const TUESDAY = 2;
      const { offeredDays } = renderScheduler({
        workingHours: [expedient(TUESDAY)],
        appointments: busyWeekly(at(2026, 9, 29), at(2026, 11, 17)),
      });

      expect(offeredDays()).toEqual(["2026-11-24"]);
    });

    it("com horario, a mensagem nao aparece", () => {
      renderScheduler({
        workingHours: [expedient(MONDAY)],
        appointments: CONCON_APPOINTMENTS,
      });

      expect(screen.queryByText(NO_SLOTS)).not.toBeInTheDocument();
    });
  });

  it("agrupa os horarios do dia por periodo", () => {
    renderScheduler({ workingHours: [expedient(MONDAY, "11:00:00", "19:00:00")] });

    expect(screen.getByText("Manhã").nextElementSibling).toHaveTextContent("11:0011:30");
    expect(screen.getByText("Tarde").nextElementSibling).toHaveTextContent(/^12:00.*17:30$/);
    expect(screen.getByText("Noite").nextElementSibling).toHaveTextContent("18:0018:30");
  });

  describe("reposicionamento", () => {
    it("trocar o procedimento volta para a 1a data livre", () => {
      const { openDay, rerender } = renderScheduler({ workingHours: WEEKDAYS });
      chooseDay(/30 de setembro/);
      expect(openDay()).toBe("Quarta-feira, 30 de setembro");

      rerender({
        workingHours: WEEKDAYS,
        procedure: { ...procedure, id: "2", time: 60 },
      });

      expect(openDay()).toBe("Segunda-feira, 28 de setembro");
    });

    it("mudar so' a duracao do procedimento (mesmo id) tambem volta para a 1a data livre", () => {
      const { openDay, rerender } = renderScheduler({ workingHours: WEEKDAYS });
      chooseDay(/30 de setembro/);
      expect(openDay()).toBe("Quarta-feira, 30 de setembro");

      rerender({ workingHours: WEEKDAYS, procedure: { ...procedure, time: 60 } });

      expect(openDay()).toBe("Segunda-feira, 28 de setembro");
    });

    it("recarregar a grade (apos tentativa de agendar) mantem a posicao do paciente", () => {
      const { openDay, rerender } = renderScheduler({ workingHours: WEEKDAYS });
      chooseDay(/30 de setembro/);

      // A recarga traz objetos novos, com o mesmo procedimento e um horario a mais ocupado.
      rerender({
        workingHours: WEEKDAYS.map((w) => ({ ...w })),
        procedure: { ...procedure },
        appointments: [{ start: "2026-09-30T08:00:00", end: "2026-09-30T08:30:00" }],
      });

      expect(openDay()).toBe("Quarta-feira, 30 de setembro");
    });

    it("recarregar a grade e a posicao ficar sem horario -> volta para a 1a data livre", () => {
      const { openDay, rerender } = renderScheduler({ workingHours: WEEKDAYS });
      chooseDay(/29 de setembro/);
      expect(openDay()).toBe("Terça-feira, 29 de setembro");

      // O medico passou a atender so' as segundas, e as segundas ate 16/11 estao cheias:
      // a 1a data livre passa a ser 23/11.
      rerender({
        workingHours: [expedient(MONDAY)],
        appointments: busyWeekly(at(2026, 9, 28), at(2026, 11, 16)),
      });

      expect(openDay()).toBe("Segunda-feira, 23 de novembro");
    });
  });
});
