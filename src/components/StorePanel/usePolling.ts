import { useEffect, useRef } from "react";

/**
 * Chama `fn` a cada `intervalMs` enquanto `enabled`. Pausa com a aba escondida
 * (não gasta rede nem bateria) e chama de novo assim que a aba volta.
 */
export function usePolling(fn: () => void, intervalMs: number, enabled: boolean): void {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      fnRef.current();
    };
    const timer = setInterval(tick, intervalMs);
    const onVisible = () => {
      if (!document.hidden) fnRef.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs, enabled]);
}
