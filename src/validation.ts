import * as yup from "yup";
import { parseBirthDate } from "./age";

// O paciente digita dd/mm/aaaa; a API continua recebendo AAAA-MM-DD.
export const nascimentoIso = (valor: string): string => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

const digitos = (valor: string) => valor.replace(/\D/g, "");

export const mascaraData = (valor: string): string => {
  const d = digitos(valor).slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
};

export const mascaraTelefone = (valor: string): string => {
  let d = digitos(valor);
  // Preenchimento automatico com o codigo do pais. So' com ele inteiro: 55 tambem e' DDD.
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length < 3) return d;
  if (d.length < 8) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

// Aplica a mascara e diz onde fica o cursor: depois do mesmo digito em que estava.
export const aplicarMascara = (
  mascara: (valor: string) => string,
  digitado: string,
  cursor: number | null
) => {
  const valor = mascara(digitado);
  if (cursor === null || cursor >= digitado.length) return { valor, cursor: valor.length };
  let faltam = digitos(digitado.slice(0, cursor)).length;
  let posicao = 0;
  while (posicao < valor.length && faltam > 0) if (/\d/.test(valor[posicao++])) faltam--;
  return { valor, cursor: posicao };
};

const validationSchema = yup.object({
  name: yup.string().trim().required("Escreva o nome completo."),
  phone: yup
    .string()
    .required("Escreva o celular com DDD.")
    .matches(/^\(\d{2}\) \d{5}-\d{4}$/, "Confira o celular: são 11 números, com o DDD."),
  email: yup
    .string()
    .trim()
    .required("Escreva o e-mail.")
    .email("Confira o e-mail: falta alguma parte, como em nome@provedor.com."),
  // OLC-1028: pedido em todas as clinicas; a faixa etaria do medico e' conferida no envio.
  birth_date: yup
    .string()
    .required("Escreva a data de nascimento.")
    .test("data-valida", "Confira a data: use dia, mês e ano, como 05/08/1970.", (value) => {
      const birth = value ? parseBirthDate(nascimentoIso(value)) : null;
      return birth !== null && birth <= new Date() && birth.getFullYear() >= 1900;
    }),
  procedure: yup.string().required("Escolha o atendimento."),
  health_operator: yup.string().required("Escolha o convênio."),
});

export type DadosPessoais = yup.InferType<typeof validationSchema>;
export default validationSchema;
