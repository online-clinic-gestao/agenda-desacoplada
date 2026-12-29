import { describe, expect, it } from "vitest";
import { WorkingHours } from "../../types";
import {
  availableDays,
  buildWorkingDaysMap,
  getSlots,
  SlotRules,
} from "./schedule";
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

const rulesFor = (
  workingHours: WorkingHours[],
  overrides: Partial<SlotRules> = {}
): SlotRules => ({
  workingDaysMap: buildWorkingDaysMap(workingHours),
  appointments: [],
  procedure,
  maxSlotsPerDay: null,
  now: NOW,
  ...overrides,
});

const MONDAY_2026_09_28 = at(2026, 9, 28);

describe("getSlots", () => {
  it("oferece os horarios do expediente no passo do procedimento", () => {
    const rules = rulesFor([expedient(MONDAY)]);

    expect(hhmm(getSlots(MONDAY_2026_09_28, rules))).toEqual([
      "08:00",
      "08:30",
      "09:00",
      "09:30",
    ]);
  });

  it("nao oferece horario que conflita com um ocupado", () => {
    const rules = rulesFor([expedient(MONDAY)], {
      appointments: [
        { start: "2026-09-28T08:30:00", end: "2026-09-28T09:00:00" },
        // Comeca no meio do horario das 09:00.
        { start: "2026-09-28T09:15:00", end: "2026-09-28T09:20:00" },
      ],
    });

    expect(hhmm(getSlots(MONDAY_2026_09_28, rules))).toEqual(["08:00", "09:30"]);
  });

  it("nao oferece horario que nao cabe inteiro no expediente", () => {
    const rules = rulesFor([expedient(MONDAY, "08:00:00", "09:45:00")]);

    expect(hhmm(getSlots(MONDAY_2026_09_28, rules))).toEqual(["08:00", "08:30", "09:00"]);
  });

  it("nao oferece horario que ja passou", () => {
    const rules = rulesFor([expedient(MONDAY)], { now: at(2026, 9, 28, 8, 40) });

    expect(hhmm(getSlots(MONDAY_2026_09_28, rules))).toEqual(["09:00", "09:30"]);
  });

  it("com limite por dia, oferece so' os N primeiros horarios LIVRES", () => {
    const rules = rulesFor([expedient(MONDAY)], {
      maxSlotsPerDay: 2,
      appointments: [{ start: "2026-09-28T08:00:00", end: "2026-09-28T08:30:00" }],
    });

    expect(hhmm(getSlots(MONDAY_2026_09_28, rules))).toEqual(["08:30", "09:00"]);
  });

  it.each([null, undefined, 0])("sem limite (%s) oferece a lista inteira", (max) => {
    const rules = rulesFor([expedient(MONDAY)], { maxSlotsPerDay: max });

    expect(getSlots(MONDAY_2026_09_28, rules)).toHaveLength(4);
  });

  it("sem procedimento ou sem expediente no dia, nao oferece nada", () => {
    expect(getSlots(MONDAY_2026_09_28, rulesFor([expedient(MONDAY)], { procedure: undefined })))
      .toEqual([]);
    expect(getSlots(at(2026, 9, 29), rulesFor([expedient(MONDAY)]))).toEqual([]);
  });

  it("oferece ate hoje + 60 dias, e nada depois (janela de ocupados do backend)", () => {
    // De NOW (25/09), hoje + 60 = terca 24/11; quarta 25/11 ja fica fora.
    const TUESDAY = 2;
    const WEDNESDAY = 3;
    const rules = rulesFor([expedient(TUESDAY), expedient(WEDNESDAY)]);

    expect(getSlots(at(2026, 11, 24), rules)).toHaveLength(4);
    // Mesmo com a data carregando uma hora mais tarde que a de NOW.
    expect(getSlots(at(2026, 11, 24, 23, 30), rules)).toHaveLength(4);
    expect(getSlots(at(2026, 11, 25), rules)).toEqual([]);
    expect(getSlots(at(2026, 11, 25, 0, 0), rules)).toEqual([]);
  });
});

describe("availableDays", () => {
  it("todo dia com horario, a partir de hoje", () => {
    const rules = rulesFor([expedient(MONDAY), expedient(5)]);
    // NOW e' sexta 10:00, e o expediente vai ate 10:00: hoje ja nao tem horario.
    expect(ymd(availableDays(rules)).slice(0, 3)).toEqual([
      "2026-09-28",
      "2026-10-02",
      "2026-10-05",
    ]);
  });

  it("inclui hoje enquanto houver horario por vir", () => {
    const rules = rulesFor([expedient(5, "08:00:00", "12:00:00")]);
    expect(ymd(availableDays(rules))[0]).toBe("2026-09-25");
  });

  it("alcanca a 1a data livre distante e para em hoje + 60 dias (OLC-1364)", () => {
    const rules = rulesFor([expedient(MONDAY)], {
      appointments: busyWeekly(at(2026, 9, 28), at(2026, 11, 9)),
    });
    expect(ymd(availableDays(rules))).toEqual(["2026-11-16", "2026-11-23"]);
  });

  it("agenda toda ocupada na janela: nenhum dia", () => {
    const rules = rulesFor([expedient(MONDAY)], {
      appointments: busyWeekly(at(2026, 9, 28), at(2026, 11, 30)),
    });
    expect(availableDays(rules)).toEqual([]);
  });

  it("a virada do ano nao encurta a janela", () => {
    const now = at(2026, 12, 31, 10);
    const days = ymd(availableDays(rulesFor([0, 1, 2, 3, 4, 5, 6].map((d) => expedient(d)), { now })));
    expect(days[0]).toBe("2027-01-01");
    expect(days[days.length - 1]).toBe("2027-03-01");
    expect(days).toHaveLength(60);
  });

  it("medico de agenda cheia nao trava a tela", () => {
    // 60 dias uteis x 24 ocupados. Antes de converter as datas uma vez so', passava de 2 s.
    const appointments = Array.from({ length: 60 }, (_, d) =>
      Array.from({ length: 24 }, (_, i) => {
        const h = (m: number) => at(2026, 9, 25 + d, 8, m).toLocaleString("sv-SE").replace(" ", "T");
        return { start: h(i * 20), end: h(i * 20 + 20) };
      })
    ).flat();
    const rules = rulesFor([1, 2, 3, 4, 5].map((d) => expedient(d, "08:00:00", "18:00:00")), {
      appointments,
    });
    const start = performance.now();
    expect(availableDays(rules).length).toBeGreaterThan(30);
    expect(performance.now() - start).toBeLessThan(600);
  });
});

describe("datas adicionais (extra_dates)", () => {
  const WEDNESDAY_2026_09_30 = at(2026, 9, 30);
  const WEDNESDAY_2026_10_07 = at(2026, 10, 7);
  const extra = (date: string, start = "14:00:00", end = "15:00:00") => ({ date, start, end });

  it("abre a data num dia da semana sem atendimento", () => {
    const rules = rulesFor([expedient(MONDAY)], { extraDates: [extra("2026-09-30")] });

    expect(hhmm(getSlots(WEDNESDAY_2026_09_30, rules))).toEqual(["14:00", "14:30"]);
  });

  it("nao abre o mesmo dia da semana seguinte", () => {
    const rules = rulesFor([expedient(MONDAY)], { extraDates: [extra("2026-09-30")] });

    expect(getSlots(WEDNESDAY_2026_10_07, rules)).toEqual([]);
  });

  it("soma com a faixa semanal do dia", () => {
    const rules = rulesFor([expedient(MONDAY)], { extraDates: [extra("2026-09-28")] });

    expect(hhmm(getSlots(MONDAY_2026_09_28, rules))).toEqual([
      "08:00",
      "08:30",
      "09:00",
      "09:30",
      "14:00",
      "14:30",
    ]);
  });

  it("varias faixas na mesma data saem em ordem e sem repetir", () => {
    const rules = rulesFor([], {
      extraDates: [
        extra("2026-09-30", "14:00:00", "15:00:00"),
        extra("2026-09-30", "08:00:00", "09:00:00"),
        extra("2026-09-30", "08:30:00", "09:00:00"),
      ],
    });

    expect(hhmm(getSlots(WEDNESDAY_2026_09_30, rules))).toEqual([
      "08:00",
      "08:30",
      "14:00",
      "14:30",
    ]);
  });

  it("o limite por dia vale sobre a uniao ordenada", () => {
    // A data adicional (07h) vem ANTES da semanal (08h): cortar antes de ordenar daria
    // 08:00, 08:30, 09:00.
    const rules = rulesFor([expedient(MONDAY)], {
      extraDates: [extra("2026-09-28", "07:00:00", "08:00:00")],
      maxSlotsPerDay: 3,
    });

    expect(hhmm(getSlots(MONDAY_2026_09_28, rules))).toEqual(["07:00", "07:30", "08:00"]);
  });

  it("de madrugada o dia da semana continua o da data", () => {
    // Code review: entre 00:00 e 02:59 o dia da semana era o anterior -- a faixa de segunda
    // aparecia na terca.
    const madrugada = at(2026, 9, 29, 1, 30); // terca, 01:30
    const rules = rulesFor([expedient(MONDAY)], {
      extraDates: [extra("2026-09-29")],
      now: at(2026, 9, 28, 23, 0),
    });

    expect(hhmm(getSlots(madrugada, rules))).toEqual(["14:00", "14:30"]);
    expect(hhmm(getSlots(at(2026, 9, 28, 1, 30), rules))).toEqual([]);
  });

  it("ocupado tambem sai da data adicional", () => {
    const rules = rulesFor([], {
      extraDates: [extra("2026-09-30")],
      appointments: [{ start: "2026-09-30T14:00:00", end: "2026-09-30T14:30:00" }],
    });

    expect(hhmm(getSlots(WEDNESDAY_2026_09_30, rules))).toEqual(["14:30"]);
  });

  it("sem extra_dates nada muda", () => {
    const comCampoVazio = rulesFor([expedient(MONDAY)], { extraDates: [] });
    const semCampo = rulesFor([expedient(MONDAY)]);

    expect(getSlots(MONDAY_2026_09_28, comCampoVazio)).toEqual(
      getSlots(MONDAY_2026_09_28, semCampo)
    );
    expect(getSlots(WEDNESDAY_2026_09_30, semCampo)).toEqual([]);
  });

  it("a busca de dias encontra a data adicional", () => {
    const rules = rulesFor([], { extraDates: [extra("2026-09-30")] });

    expect(ymd(availableDays(rules))).toEqual(["2026-09-30"]);
  });
});
