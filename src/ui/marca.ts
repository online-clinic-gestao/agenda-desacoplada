// Cor da marca de cada clinica. A cor vem do cadastro do cliente e pode ser qualquer uma:
// daqui saem as variantes que garantem leitura (WCAG 4,5:1) sem depender de `color-mix`,
// que celular antigo nao tem.

export const COR_PADRAO = "#0046ff"; // azul da OnlineClinic
const TINTA = "#172033";

type Rgb = [number, number, number];

const lerHex = (cor: string): Rgb | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(cor.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
};

const paraHex = (rgb: Rgb) =>
  "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

const misturar = (a: Rgb, b: Rgb, parteDeA: number): Rgb =>
  a.map((v, i) => v * parteDeA + b[i] * (1 - parteDeA)) as Rgb;

const luminancia = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contraste = (a: string, b: string): number => {
  const [x, y] = [luminancia(lerHex(a)!), luminancia(lerHex(b)!)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

export const coresDaMarca = (cor?: string) => {
  let marca = (cor && lerHex(cor)) || lerHex(COR_PADRAO)!;
  const branco: Rgb = [255, 255, 255];
  const preto: Rgb = [0, 0, 0];
  // Cor clara leva texto escuro. Meio-tom em que nenhum dos dois se le escurece um pouco.
  const comTinta = contraste(paraHex(marca), "#ffffff") < 4.5 && contraste(paraHex(marca), TINTA) >= 4.5;
  while (!comTinta && contraste(paraHex(marca), "#ffffff") < 4.5)
    marca = misturar(marca, preto, 0.96);
  const suave = paraHex(misturar(marca, branco, 0.08));
  // Escurece ate a marca poder carregar texto sobre o branco e sobre o proprio tom suave.
  let texto = marca;
  while (contraste(paraHex(texto), suave) < 4.5) texto = misturar(texto, preto, 0.92);
  return {
    "--ag-marca": paraHex(marca),
    "--ag-sobre-marca": comTinta ? TINTA : "#ffffff",
    "--ag-marca-texto": paraHex(texto),
    "--ag-marca-suave": suave,
    "--ag-marca-linha": paraHex(misturar(marca, branco, 0.3)),
  } as Record<string, string>;
};
