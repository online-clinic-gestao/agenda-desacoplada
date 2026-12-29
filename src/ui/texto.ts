// So' exibicao: os nomes e especialidades continuam gravados como a clinica cadastrou.

// Siglas que a frase em caixa normal estragaria; as sem vogal (ECG, RX, TC) saem da regra.
const SIGLAS = new Set(["usg", "eeg", "sus", "oci", "aso", "ame", "ubs", "crm"]);
const eSigla = (p: string) => SIGLAS.has(p) || (p !== "dr" && p !== "sr" && /^[^\Waeiouáéíóúâêôãõ]{2,4}$/.test(p));

const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e", "em"]);

export const semAcento = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// "ANA CAROLINA DE SOUZA" -> "Ana Carolina de Souza". Em quem ja' esta' em caixa mista, so' o
// "Da", "De", "Dos" do meio muda.
export const nomeProprio = (nome: string): string => {
  const limpo = nome.trim().replace(/\s+/g, " ");
  if (limpo !== limpo.toUpperCase())
    return limpo.replace(/ (De|Da|Do|Das|Dos|E)(?= )/g, (p) => p.toLowerCase());
  return limpo
    .toLowerCase()
    .split(" ")
    .map((p, i) =>
      i > 0 && MINUSCULAS.has(p) ? p : eSigla(p) ? p.toUpperCase() : p.replace(/(^|[-'(])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    )
    .join(" ");
};

// Acentos que faltam no cadastro. Chave sem acento, palavra a palavra.
const ACENTOS: Record<string, string> = {
  neurocirurgiao: "neurocirurgião",
  cirurgiao: "cirurgião",
  cirurgia: "cirurgia",
  plastico: "plástico",
  clinica: "clínica",
  clinico: "clínico",
  medico: "médico",
  medica: "médica",
  biomedica: "biomédica",
  biomedico: "biomédico",
  estetica: "estética",
  nutrologo: "nutrólogo",
  nutrologa: "nutróloga",
  psicologa: "psicóloga",
  psicologo: "psicólogo",
  fonoaudiologa: "fonoaudióloga",
  fonoaudiologo: "fonoaudiólogo",
  trafego: "tráfego",
  cabeca: "cabeça",
  pescoco: "pescoço",
  pediatrica: "pediátrica",
  obstetricia: "obstetrícia",
};

export const especialidades = (texto?: string): string[] =>
  (texto ?? "")
    .split("|")
    .map((parte) => parte.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map((parte) => {
      const palavras = parte.toLowerCase().split(" ").map((p) => ACENTOS[semAcento(p)] ?? p);
      const frase = palavras.join(" ");
      return frase.charAt(0).toUpperCase() + frase.slice(1);
    });

export const iniciais = (nome: string): string => {
  const partes = nome
    .replace(/^(dr|dra|drª)\.?\s+/i, "")
    .split(/\s+/)
    .filter((p) => !MINUSCULAS.has(p.toLowerCase()) && !/^\p{L}\.$/u.test(p));
  const primeira = partes[0]?.charAt(0) ?? "";
  const ultima = partes.length > 1 ? partes[partes.length - 1].charAt(0) : "";
  return (primeira + ultima).toUpperCase();
};

export const hora = (d: Date) =>
  d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// "Quinta-feira, 21 de janeiro"
export const diaPorExtenso = (d: Date) =>
  maiuscula(d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }));

export const diaCurto = (d: Date) => ({
  semana: d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""),
  dia: String(d.getDate()),
  mes: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""),
});
