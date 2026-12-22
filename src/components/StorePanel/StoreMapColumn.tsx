import React, { useEffect, useRef } from "react";

const DESKTOP = "(min-width: 1024px)";
const GAP = 16;
const MIN_HEIGHT = 480;

/**
 * Coluna do mapa. No celular é um bloco comum (o mapa fica logo abaixo da busca). No
 * desktop ocupa a direita do formulário e o mapa acompanha a rolagem, sempre inteiro na
 * janela. (O `position: sticky` não serve aqui: os contêineres do site têm
 * `overflow-x: hidden`, que o desliga; por isso o ajuste é feito na rolagem.)
 */
const StoreMapColumn: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const columnRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const column = columnRef.current;
    const inner = innerRef.current;
    if (!column || !inner || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(DESKTOP);
    let frame = 0;

    const place = () => {
      frame = 0;
      if (!media.matches) {
        inner.style.transform = "";
        inner.style.height = "";
        return;
      }
      // topo livre: logo abaixo do cabeçalho do site, enquanto ele estiver na tela
      const header = document.querySelector("header")?.getBoundingClientRect();
      const top = Math.max(header && header.bottom > 0 ? header.bottom : 0, 0) + GAP;
      const columnBox = column.getBoundingClientRect();
      // o mapa vai do topo livre (ou do começo da coluna, se ela ainda estiver mais abaixo) até o pé da janela…
      const visibleTop = Math.max(top, columnBox.top);
      // …e nunca passa do fim do formulário (senão sobraria mapa por cima do rodapé)
      const visibleBottom = Math.min(window.innerHeight - GAP, columnBox.bottom);
      const height = Math.max(visibleBottom - visibleTop, MIN_HEIGHT);
      const offset = Math.min(Math.max(visibleTop - columnBox.top, 0), Math.max(columnBox.height - height, 0));
      inner.style.height = `${height}px`;
      inner.style.transform = `translateY(${offset}px)`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };

    place();
    // captura no documento: pega a rolagem da janela e a de qualquer contêiner do site que role
    document.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("resize", schedule);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    observer?.observe(column);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
    };
  }, []);

  return (
    <div className="sp-split-map" ref={columnRef}>
      <div className="sp-split-map-inner" ref={innerRef}>{children}</div>
    </div>
  );
};

export default StoreMapColumn;
