import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios, { AxiosError, AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App, { AppProps } from "./App";
import { OneTimeTokenResponse } from "./types";
import { expedient, NOW, procedure } from "./components/Scheduler/testFixtures";

const PARTICULAR = { id: "1", name: "PARTICULAR" };
const TOKEN: OneTimeTokenResponse = {
  access_token: "token",
  procedures: [{ ...procedure, health_operators: [PARTICULAR] }],
  appointments: [],
  working_hours: [1, 2, 3, 4, 5].map((weekday) => expedient(weekday)),
  max_slots_per_day: null,
};
const CONFIG: AppProps = {
  environment: "DEVELOPMENT",
  authorization_endpoint: "https://api.teste/one-time-token/",
  development_endpoint: "https://api.teste/appointment/create/",
  api_key: "chave",
  doctor_id: "7",
  clinic_id: "9",
};

const recusa = (status: number, data: object) =>
  new AxiosError("falhou", "ERR", undefined, undefined, { status, data } as AxiosResponse);

// Uma resposta por chamada, na ordem; a ultima de cada rota se repete.
const servidor = (tokens: (object | Error)[], criar: (object | Error)[] = [{}]) => {
  const tirar = (fila: (object | Error)[]) => (fila.length > 1 ? fila.shift()! : fila[0]);
  return vi.spyOn(axios, "post").mockImplementation(async (url) => {
    const r = tirar(String(url).includes("one-time-token") ? tokens : criar);
    if (r instanceof Error) throw r;
    return { data: r };
  });
};
const envios = (post: ReturnType<typeof servidor>) =>
  post.mock.calls.filter(([url]) => String(url).includes("appointment/create"));

const abrir = async (props: AppProps = {}) => {
  const tela = render(<App {...CONFIG} {...props} />);
  await act(async () => {});
  return tela;
};
const clicar = async (nome: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nome }));
  });
};
const escolherHorario = async (hora = "08:30", dia = /28 de setembro/) => {
  fireEvent.click(screen.getByRole("radio", { name: dia }));
  fireEvent.click(screen.getByRole("radio", { name: hora }));
  await clicar("Continuar");
};
const preencher = async (nascimento = "05081970") => {
  const campo = (nome: string, value: string) =>
    fireEvent.change(screen.getByLabelText(nome), { target: { value } });
  campo("Nome completo", "Maria de Teste");
  campo("Data de nascimento", nascimento);
  campo("Celular com DDD", "15999990000");
  campo("E-mail", "maria@exemplo.com");
  await clicar("Continuar");
};
const titulo = () => screen.getByRole("heading", { level: 2 }).textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("App: agendamento", () => {
  it("envia o mesmo corpo de sempre e mostra o comprovante", async () => {
    const post = servidor([TOKEN]);
    await abrir({ doctor_name: "BRUNO DE TESTE", clinic_name: "Clínica" });
    await escolherHorario();
    await preencher();
    expect(titulo()).toBe("Confira antes de confirmar");
    await clicar("Confirmar agendamento");

    expect(titulo()).toBe("Agendamento realizado");
    expect(envios(post)).toHaveLength(1);
    const [url, corpo, opcoes] = envios(post)[0];
    expect(url).toBe(CONFIG.development_endpoint);
    expect(corpo).toEqual({
      name: "Maria de Teste",
      phone: "(15) 99999-0000",
      email: "maria@exemplo.com",
      birth_date: "1970-08-05",
      procedure: "1",
      health_operator: "1",
      // O horario local vai como se fosse UTC, que e' como a rota le.
      date: new Date("2026-09-28T08:30:00Z"),
    });
    expect(opcoes?.headers).toEqual({ Authorization: "Bearer token" });
  });

  it("nao deixa seguir sem horario nem com dados errados, e diz o que falta", async () => {
    servidor([TOKEN]);
    await abrir();
    await clicar("Continuar");
    expect(screen.getByText("Escolha um horário para continuar.")).toBeInTheDocument();

    await escolherHorario();
    await clicar("Continuar");
    expect(screen.getByText("Escreva o e-mail.")).toBeInTheDocument();
    // O erro some enquanto o paciente corrige, e nao ao sair do campo.
    await act(async () => {
      fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "a@b.com" } });
    });
    expect(screen.queryByText("Escreva o e-mail.")).not.toBeInTheDocument();
    await preencher("31021970");
    expect(titulo()).toBe("Quem vai ser atendido?");
    expect(screen.getByLabelText("Data de nascimento")).toBeInvalid();
    expect(screen.getByLabelText("Data de nascimento")).toHaveAccessibleDescription(
      /Confira a data/
    );
  });

  it("voltar mantem o dia, o horario e os dados", async () => {
    servidor([TOKEN]);
    await abrir();
    await escolherHorario("09:00", /30 de setembro/);
    await preencher();
    await clicar("Voltar");
    expect(screen.getByLabelText("Nome completo")).toHaveValue("Maria de Teste");
    await clicar("Voltar");
    expect(screen.getByRole("radio", { name: /30 de setembro/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: "09:00" })).toBeChecked();
  });

  it("trocar o atendimento solta o horario e o convenio que nao valem mais", async () => {
    const outro = { ...procedure, id: "2", name: "EXAME", time: 60 };
    servidor([
      {
        ...TOKEN,
        procedures: [
          { ...procedure, health_operators: [PARTICULAR, { id: "2", name: "UNIMED" }] },
          { ...outro, health_operators: [PARTICULAR, { id: "3", name: "AMIL" }] },
        ],
      },
    ]);
    await abrir();
    const escolher = async (nome: string, value: string) =>
      act(async () => {
        fireEvent.change(screen.getByLabelText(nome), { target: { value } });
      });
    await escolher("Atendimento", "1");
    await escolher("Convênio", "2");
    fireEvent.click(screen.getByRole("radio", { name: "08:30" }));
    await escolher("Atendimento", "2"); // de 60 em 60: 08:00 e 09:00

    expect(screen.getByLabelText("Convênio")).toHaveValue("");
    await clicar("Continuar");
    expect(titulo()).toBe("Escolha o dia e o horário");
    expect(screen.getByText("Escolha o convênio.")).toBeInTheDocument();
    expect(screen.getByText("Escolha um horário para continuar.")).toBeInTheDocument();
  });

  it("falha ao carregar os horarios: avisa e deixa tentar de novo", async () => {
    servidor([new Error("rede"), TOKEN]);
    await abrir();
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar os horários");
    await clicar("Tentar de novo");
    expect(screen.getByRole("radio", { name: "08:00" })).toBeInTheDocument();
  });

  it.each([401, 500])("servidor recusa os horarios (%i): nao culpa a internet do paciente", async (status) => {
    servidor([recusa(status, {}), TOKEN]);
    await abrir();
    expect(screen.getByRole("alert")).toHaveTextContent("fale com a clínica");
    expect(screen.getByRole("alert")).not.toHaveTextContent("internet");
    await clicar("Tentar de novo");
    expect(screen.getByRole("radio", { name: "08:00" })).toBeInTheDocument();
  });
});

describe("App: recusa e falha no envio", () => {
  const ateConfirmar = async () => {
    await abrir();
    await escolherHorario();
    await preencher();
    await clicar("Confirmar agendamento");
  };

  it("OLC-1070: recusa do horario mostra o motivo, recarrega e volta para escolher outro", async () => {
    const ocupado = { start: "2026-10-05T08:30:00", end: "2026-10-05T09:00:00" };
    servidor(
      [TOKEN, { ...TOKEN, appointments: [ocupado] }],
      [recusa(400, { message: "Este horário não está mais disponível." })]
    );
    await abrir();
    await escolherHorario("08:30", /, 5 de outubro/);
    await preencher();
    await clicar("Confirmar agendamento");

    // Reabre no dia que o paciente tinha escolhido.
    expect(screen.getByRole("radio", { name: /, 5 de outubro/ })).toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Este horário não está mais disponível.");
    expect(titulo()).toBe("Escolha o dia e o horário");
    expect(screen.queryByRole("radio", { name: "08:30" })).not.toBeInTheDocument();
  });

  it("OLC-1028: recusa pela idade volta para os dados e mantem o horario", async () => {
    servidor([TOKEN], [recusa(400, { field: "birth_date", message: "Fora da faixa." })]);
    await ateConfirmar();

    expect(titulo()).toBe("Quem vai ser atendido?");
    expect(screen.getByRole("alert")).toHaveTextContent("Fora da faixa.");
    await clicar("Voltar");
    expect(screen.getByRole("radio", { name: "08:30" })).toBeChecked();
  });

  it("sem rede: continua na confirmacao e o novo envio usa token novo", async () => {
    const post = servidor(
      [TOKEN, new Error("rede"), { ...TOKEN, access_token: "novo" }],
      [new Error("rede"), {}]
    );
    await ateConfirmar();
    expect(titulo()).toBe("Confira antes de confirmar");
    expect(screen.getByRole("alert")).toHaveTextContent("A agenda não respondeu");

    await clicar("Confirmar agendamento");
    expect(titulo()).toBe("Agendamento realizado");
    expect(envios(post)[1][2]?.headers).toEqual({ Authorization: "Bearer novo" });
  });

  it("resposta e recarga perdidas: o segundo toque nao cria um segundo agendamento", async () => {
    const ocupado = { start: "2026-09-28T08:30:00", end: "2026-09-28T09:00:00" };
    const post = servidor(
      [TOKEN, new Error("rede"), { ...TOKEN, appointments: [ocupado] }],
      [new Error("rede"), {}]
    );
    await ateConfirmar();
    await clicar("Confirmar agendamento");

    expect(envios(post)).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Não sabemos se o agendamento foi feito");
  });

  it("resposta perdida e troca de horario: confere o primeiro antes de enviar o segundo", async () => {
    const ocupado = { start: "2026-09-28T08:30:00", end: "2026-09-28T09:00:00" };
    const post = servidor(
      [TOKEN, new Error("rede"), { ...TOKEN, appointments: [ocupado] }],
      [new Error("rede"), {}]
    );
    await ateConfirmar();
    await clicar("Alterar dia e horário");
    await escolherHorario("09:00");
    await clicar("Continuar");
    await clicar("Confirmar agendamento");

    expect(envios(post)).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(/horário das 08:30 .* Pode ter sido você/);

    // Avisado, o paciente ainda pode marcar outro.
    await escolherHorario("09:30");
    await clicar("Continuar");
    await clicar("Confirmar agendamento");
    expect(titulo()).toBe("Agendamento realizado");
    expect(envios(post)).toHaveLength(2);
  });

  it("falha, repete e da certo: marcar outro horario nao traz de volta a duvida", async () => {
    const ocupado = { start: "2026-09-28T08:30:00", end: "2026-09-28T09:00:00" };
    const post = servidor(
      [TOKEN, TOKEN, TOKEN, { ...TOKEN, appointments: [ocupado] }],
      [new Error("rede"), {}, {}]
    );
    await ateConfirmar();
    await clicar("Confirmar agendamento");
    expect(titulo()).toBe("Agendamento realizado");
    await clicar("Marcar outro horário");
    await escolherHorario("09:30");
    await preencher();
    await clicar("Confirmar agendamento");

    expect(titulo()).toBe("Agendamento realizado");
    expect(envios(post)).toHaveLength(3);
  });

  it("gravacao lenta: o horario parecia livre, mas o segundo toque confere de novo", async () => {
    const ocupado = { start: "2026-09-28T08:30:00", end: "2026-09-28T09:00:00" };
    const post = servidor(
      [TOKEN, TOKEN, { ...TOKEN, appointments: [ocupado] }],
      [new Error("tempo esgotado"), {}]
    );
    await ateConfirmar();
    expect(screen.getByRole("alert")).toHaveTextContent("O agendamento não foi concluído");
    await clicar("Confirmar agendamento");

    expect(envios(post)).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Não sabemos se o agendamento foi feito");
  });

  it("recusado, recarga perdida e o novo horario tomado por outro: nao diz que foi o paciente", async () => {
    const ocupado = { start: "2026-09-28T09:00:00", end: "2026-09-28T09:30:00" };
    const post = servidor(
      [TOKEN, new Error("rede"), { ...TOKEN, appointments: [ocupado] }],
      [recusa(400, { message: "Ocupado." }), {}]
    );
    await ateConfirmar();
    await escolherHorario("09:00");
    await clicar("Continuar");
    await clicar("Confirmar agendamento");

    expect(envios(post)).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Este horário não está mais livre");
  });

  it("erro do servidor com o horario ainda livre: diz que nao foi concluido", async () => {
    servidor([TOKEN], [recusa(500, {})]);
    await ateConfirmar();
    expect(screen.getByRole("alert")).toHaveTextContent("O agendamento não foi concluído");
    expect(screen.getByRole("button", { name: "Confirmar agendamento" })).toBeInTheDocument();
  });

  it("resposta perdida e horario ja ocupado: nao oferece enviar de novo", async () => {
    const ocupado = { start: "2026-09-28T08:30:00", end: "2026-09-28T09:00:00" };
    servidor([TOKEN, { ...TOKEN, appointments: [ocupado] }], [new Error("rede")]);
    await ateConfirmar();

    expect(screen.getByRole("alert")).toHaveTextContent("Não sabemos se o agendamento foi feito");
    expect(screen.queryByRole("button", { name: /Confirmar/ })).not.toBeInTheDocument();
  });

  it("dois toques em confirmar enviam uma vez so", async () => {
    const post = servidor([TOKEN]);
    await abrir();
    await escolherHorario();
    await preencher();
    const botao = screen.getByRole("button", { name: "Confirmar agendamento" });
    await act(async () => {
      fireEvent.click(botao);
      fireEvent.click(botao);
    });
    await waitFor(() => expect(titulo()).toBe("Agendamento realizado"));
    expect(envios(post)).toHaveLength(1);
  });
});

describe("App: faixa etaria (OLC-1028)", () => {
  it("quem esta fora da faixa na data da consulta para nos dados", async () => {
    const post = servidor([{ ...TOKEN, min_age: null, max_age: 12 }]);
    await abrir();
    await escolherHorario();
    await preencher("01012000");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Este profissional atende pacientes até 12 anos. Para este caso, entre em contato com a clínica."
    );
    expect(titulo()).toBe("Quem vai ser atendido?");
    expect(envios(post)).toHaveLength(0);
  });

  it("a idade conta na data da consulta, e nao hoje", async () => {
    // Faz 12 anos em 28/09/2026, dia da consulta; hoje (25/09) ainda tem 11.
    servidor([{ ...TOKEN, min_age: 12, max_age: null }]);
    await abrir();
    await escolherHorario();
    await preencher("28092014");
    expect(titulo()).toBe("Confira antes de confirmar");
  });

  it("sem faixa configurada qualquer idade segue", async () => {
    servidor([TOKEN]);
    await abrir();
    await escolherHorario();
    await preencher("01011940");
    expect(titulo()).toBe("Confira antes de confirmar");
  });
});
