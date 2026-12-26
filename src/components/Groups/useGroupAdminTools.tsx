import { useEffect, useState, type ReactNode } from "react";
import { api } from "../../services/api";
import { isAdmin } from "../../utils/auth";
import GroupAssignModal from "./GroupAssignModal";
import "./GroupLinksCard.css";

/** Situação de grupo: lista pequena e fixa. */
const GROUP_FILTER_OPTIONS = [
  { value: "", label: "Todos" },
  { value: "true", label: "Sem grupo" },
];

/**
 * Ferramentas de grupo do ADMIN nas listas de lojas e de motoristas: o filtro "Sem grupo" (os
 * avulsos), o tipo de estabelecimento (só na lista de lojas) e a ação "Grupo" de cada linha, que
 * abre o vínculo direto. Para os outros perfis não muda nada.
 */
export function useGroupAdminTools(role: "CLIENT" | "COURIER") {
  const admin = isAdmin();
  const [withoutGroup, setWithoutGroup] = useState("");
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [version, setVersion] = useState(0);

  const [storeType, setStoreType] = useState("");
  const [storeTypes, setStoreTypes] = useState<{ value: string; label: string }[]>([]);
  const showStoreType = admin && role === "CLIENT";

  useEffect(() => {
    if (!showStoreType) return;
    let active = true;
    api
      .get<{ value: string; label: string }[]>("/app/store-types")
      .then((r) => active && setStoreTypes(Array.isArray(r.data) ? r.data : []))
      .catch(() => active && setStoreTypes([]));
    return () => {
      active = false;
    };
  }, [showStoreType]);

  const initialFilters: Record<string, string> = {
    role,
    ...(withoutGroup ? { withoutGroup } : {}),
    ...(storeType ? { storeType } : {}),
  };

  const toolbar: ReactNode = admin ? (
    <div style={{ padding: "0 20px", display: "flex", flexWrap: "wrap", gap: 12 }}>
      <label className="glc-field" style={{ maxWidth: 220 }}>
        <span>Grupo</span>
        <select value={withoutGroup} onChange={(e) => setWithoutGroup(e.target.value)} data-testid="filter-without-group">
          {GROUP_FILTER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>
      {showStoreType && (
        <label className="glc-field" style={{ maxWidth: 240 }}>
          <span>Tipo de estabelecimento</span>
          <select value={storeType} onChange={(e) => setStoreType(e.target.value)} data-testid="filter-store-type">
            <option value="">Todos</option>
            {storeTypes.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
            <option value="NONE">Não informado</option>
          </select>
        </label>
      )}
    </div>
  ) : null;

  const customActions = admin
    ? (row: { id?: string; name?: string }) => (
        <button
          type="button"
          className="glc-btn"
          style={{ height: 32, padding: "0 10px", fontSize: "0.82rem" }}
          data-testid={`group-action-${row.id}`}
          onClick={() => row.id && setTarget({ id: row.id, name: row.name || "conta" })}
        >
          Grupo
        </button>
      )
    : undefined;

  const modal: ReactNode = target ? (
    <GroupAssignModal
      userId={target.id}
      userName={target.name}
      onClose={() => setTarget(null)}
      onChanged={() => setVersion((v) => v + 1)}
    />
  ) : null;

  // A tabela guarda os filtros iniciais na montagem: a chave remonta quando o filtro muda ou quando
  // um vínculo muda com "Sem grupo" ligado (a linha precisa sair da lista).
  const tableKey = `${role}-${withoutGroup}-${storeType}-${withoutGroup ? version : 0}`;

  return { initialFilters, toolbar, customActions, modal, tableKey };
}
