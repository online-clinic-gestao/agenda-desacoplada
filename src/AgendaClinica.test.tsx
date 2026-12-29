import { act, fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgendaClinica from "./AgendaClinica";
import { COR_PADRAO, contraste, coresDaMarca } from "./ui/marca";
import { especialidades, iniciais, nomeProprio } from "./ui/texto";
import { aplicarMascara, mascaraData, mascaraTelefone } from "./validation";

const MEDICOS = [
  { id: "3", name: "VIVIAN DE TESTE", specialty: "GERIATRA" },
  { id: "1", name: "CÉLIA DOS SANTOS", specialty: "NEUROCIRURGIAO" },
  { id: "2", name: "BRUNO G. LIMA", specialty: "GASTROENTEROLOGISTA | HEPATOLOGISTA" },
];
const montar = (medicos: object[] = MEDICOS) => {
  const dados = document.createElement("script");
  dados.type = "application/json";
  dados.id = "cliente";
  dados.textContent = JSON.stringify({
    nome: "Clínica de Teste",
    clinic_id: "9",
    api_key: "chave",
    environment: "DEVELOPMENT",
    authorization_endpoint: "https://api.teste/one-time-token/",
    development_endpoint: "https://api.teste/appointment/create/",
    medicos,
  });
  document.body.append(dados);
  return render(<AgendaClinica />);
};
const nomes = () => screen.queryAllByRole("listitem").map((li) => li.querySelector("b")?.textContent);

describe("AgendaClinica", () => {
  beforeEach(() => {
    window.scrollTo = vi.fn() as never;
    vi.spyOn(axios, "post").mockResolvedValue({
      data: { access_token: "t", procedures: [], appointments: [], working_hours: [] },
    });
  });
  afterEach(() => {
    document.getElementById("cliente")?.remove();
    vi.restoreAllMocks();
  });

  it("lista em ordem alfabetica, em caixa normal", () => {
    montar();
    expect(nomes()).toEqual(["Bruno G. Lima", "Célia dos Santos", "Vivian de Teste"]);
  });

  it("busca sem acento, por nome ou especialidade, e filtra", () => {
    montar();
    const busca = screen.getByRole("searchbox");
    fireEvent.change(busca, { target: { value: "celia" } });
    expect(nomes()).toEqual(["Célia dos Santos"]);
    fireEvent.change(busca, { target: { value: "hepato" } });
    expect(nomes()).toEqual(["Bruno G. Lima"]);
    fireEvent.change(busca, { target: { value: "nada disso" } });
    expect(nomes()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Ver todos" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Especialidade" }), {
      target: { value: "Neurocirurgião" },
    });
    expect(nomes()).toEqual(["Célia dos Santos"]);
  });

  it("abre a agenda do medico escolhido e volta com o filtro mantido", async () => {
    const { container } = montar();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "celia" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Célia/ }));
    });
    expect(vi.mocked(axios.post).mock.calls[0][1]).toEqual({ doctor_id: "1", clinic_id: "9" });
    expect(container).toHaveTextContent("Etapa 2 de 4");
    fireEvent.click(screen.getByRole("button", { name: "Trocar de médico" }));
    expect(nomes()).toEqual(["Célia dos Santos"]);
  });

  it("o voltar do navegador volta para a lista em vez de sair", async () => {
    montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Célia/ }));
    });
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(nomes()).toHaveLength(3);
  });

  it("medico unico abre direto, sem etapa de escolha nem botao de trocar", async () => {
    const { container } = montar([MEDICOS[0]]);
    await act(async () => {});
    expect(container).toHaveTextContent("Etapa 1 de 3");
    expect(screen.queryByRole("button", { name: "Trocar de médico" })).not.toBeInTheDocument();
  });

  it("logo que nao carrega da lugar ao nome da clinica", () => {
    document.getElementById("cliente")?.remove();
    const { container } = montar();
    const dados = document.getElementById("cliente")!;
    dados.textContent = dados.textContent!.replace("{", '{"logo":"https://x.teste/l.png",');
    const { container: comLogo } = render(<AgendaClinica />);
    fireEvent.error(comLogo.querySelector(".ag-topo img")!);
    expect(comLogo.querySelector(".ag-topo-nome")).toHaveTextContent("Clínica de Teste");
    expect(container.querySelector(".ag-topo img")).toBeNull();
  });

  it("pagina sem os dados do cliente avisa em vez de ficar em branco", () => {
    render(<AgendaClinica dados_id="nao-existe" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível abrir a agenda");
  });
});

describe("exibicao", () => {
  it("nomes, siglas, especialidades e iniciais", () => {
    expect(nomeProprio("MÁRCIO D'ÁVILA DA SILVA-REIS")).toBe("Márcio D'Ávila da Silva-Reis");
    expect(nomeProprio("Dra. Ana McDonald")).toBe("Dra. Ana McDonald");
    expect(nomeProprio("Daniel Minutti De Oliveira")).toBe("Daniel Minutti de Oliveira");
    expect(nomeProprio("USG DE ABDOME")).toBe("USG de Abdome");
    expect(nomeProprio("SUS")).toBe("SUS");
    expect(especialidades("CIRURGIAO PLASTICO | PSICOLOGA")).toEqual([
      "Cirurgião plástico",
      "Psicóloga",
    ]);
    expect(especialidades("")).toEqual([]);
    expect(iniciais("Bruno G. Lima")).toBe("BL");
    expect(iniciais("Dra. Ana")).toBe("A");
  });

  it("mascaras aceitam colar e preenchimento automatico", () => {
    expect(mascaraData("05081970")).toBe("05/08/1970");
    expect(mascaraData("0508")).toBe("05/08");
    expect(mascaraTelefone("+55 15 99999-0000")).toBe("(15) 99999-0000");
    expect(mascaraTelefone("15")).toBe("15");
    // Um digito a mais no DDD 55 nao e' codigo do pais.
    expect(mascaraTelefone("(55) 99991-23456")).toBe("(55) 99991-2345");
  });

  it("corrigir um numero no meio mantem o cursor no lugar", () => {
    // "(15) 99991-2345" com um 9 apagado (cursor depois do 3o 9): digita 8 ali.
    expect(aplicarMascara(mascaraTelefone, "(15) 9991-2345", 8)).toEqual({
      valor: "(15) 99912-345",
      cursor: 8,
    });
    expect(aplicarMascara(mascaraTelefone, "(15) 999812-345", 9)).toEqual({
      valor: "(15) 99981-2345",
      cursor: 9,
    });
    expect(aplicarMascara(mascaraData, "0508", 4)).toEqual({ valor: "05/08", cursor: 5 });
  });

  it.each([COR_PADRAO, "#00469b", "#ffd400", "#7ed957", "#e91e63", "#fff", "#000", "invalida"])(
    "a cor %s sempre da texto legivel",
    (cor) => {
      const v = coresDaMarca(cor);
      expect(contraste(v["--ag-marca"], v["--ag-sobre-marca"])).toBeGreaterThanOrEqual(4.5);
      expect(contraste(v["--ag-marca-texto"], v["--ag-marca-suave"])).toBeGreaterThanOrEqual(4.5);
      expect(contraste(v["--ag-marca-texto"], "#ffffff")).toBeGreaterThanOrEqual(4.5);
    }
  );
});
