import { OneTimeTokenResponse } from "./types";

// Dados falsos do `yarn dev` (veja main.tsx). Nao entram no pacote publicado.
const daqui = (dias: number, horario: string) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.toLocaleDateString("sv-SE")}T${horario}`;
};

export const oneTimeResponse: OneTimeTokenResponse = {
  access_token: "fake_access_token",
  procedures: [
    {
      id: "1",
      name: "CONSULTA",
      price: 100,
      time: 20,
      health_operators: [
        { name: "PARTICULAR", id: "1" },
        { name: "UNIMED", id: "2" },
      ],
    },
    {
      id: "2",
      name: "RETORNO",
      price: 0,
      time: 40,
      health_operators: [{ name: "PARTICULAR", id: "1" }],
    },
  ],
  appointments: [{ start: daqui(1, "09:00:00"), end: daqui(1, "10:20:00") }],
  working_hours: [1, 2, 4].map((weekday) => ({
    weekday,
    start: "08:00:00",
    end: "18:40:00",
  })),
};
