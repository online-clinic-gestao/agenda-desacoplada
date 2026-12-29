import { useCallback, useEffect, useRef } from "react";

// O botao (ou gesto) de voltar do celular volta uma ETAPA, em vez de sair da pagina e
// perder o que o paciente preencheu. Enquanto houver para onde voltar, a tela mantem uma
// entrada extra no historico; ao gasta-la, executa o voltar da etapa.
export const useVoltarDoNavegador = () => {
  const voltar = useRef<(() => void) | null>(null);
  // Pagina recarregada no meio do fluxo: a entrada extra ainda esta no historico.
  const entrada = useRef(!!history.state?.agenda);
  const desfazendo = useRef(false);

  const reservar = useCallback(() => {
    if (entrada.current || desfazendo.current || !voltar.current) return;
    history.pushState({ agenda: true }, "");
    entrada.current = true;
  }, []);

  const avisar = useCallback(
    (fn: (() => void) | null) => {
      voltar.current = fn;
      if (fn) return reservar();
      // Voltou pela propria tela: gasta a entrada, para o proximo voltar sair da pagina.
      if (entrada.current) {
        entrada.current = false;
        desfazendo.current = true;
        history.back();
      }
    },
    [reservar]
  );

  useEffect(() => {
    const aoVoltar = () => {
      if (desfazendo.current) {
        desfazendo.current = false;
        return reservar();
      }
      if (!entrada.current) return;
      entrada.current = false;
      voltar.current?.();
      // Mesma etapa (envio em andamento, por exemplo): repoe a entrada.
      setTimeout(reservar);
    };
    // A rolagem e' da tela (topo a cada etapa; lista onde estava), nao do navegador.
    const rolagem = history.scrollRestoration;
    history.scrollRestoration = "manual";
    window.addEventListener("popstate", aoVoltar);
    return () => {
      history.scrollRestoration = rolagem;
      window.removeEventListener("popstate", aoVoltar);
    };
  }, [reservar]);

  return avisar;
};
