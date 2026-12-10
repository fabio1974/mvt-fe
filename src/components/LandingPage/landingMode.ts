import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/** Modo da landing: corridas de passageiro (padrão) ou entregas. */
export type LandingMode = "corridas" | "entregas";

const PARAM = "modo";

/**
 * Lê/grava o modo da landing na URL (`?modo=entregas`; sem parâmetro = corridas).
 * Trocar de modo apenas substitui a query string, sem recarregar a página.
 */
export function useLandingMode(): [LandingMode, (mode: LandingMode) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: LandingMode = searchParams.get(PARAM) === "entregas" ? "entregas" : "corridas";

  const setMode = useCallback(
    (next: LandingMode) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === "entregas") params.set(PARAM, "entregas");
          else params.delete(PARAM);
          return params;
        },
        { replace: true, preventScrollReset: true },
      );
    },
    [setSearchParams],
  );

  return [mode, setMode];
}
