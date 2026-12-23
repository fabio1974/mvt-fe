import { useEffect, useState } from "react";
import { Modal } from "../Common/Modal";
import { api } from "../../services/api";
import { adminGroupsOf, adminLink, adminUnlink, type MyGroup } from "../../services/groupLinks";
import "./GroupLinksCard.css";

interface Organization {
  id: number;
  name: string;
}

interface Props {
  userId: string;
  userName: string;
  onClose: () => void;
  /** Chamado quando algum vínculo mudou (para a lista recarregar). */
  onChanged?: () => void;
}

function errorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string; detail?: string } } })?.response?.data;
  return data?.message || data?.detail || fallback;
}

/**
 * ADMIN: grupo de um motorista/motoboy ou de uma loja. Mostra os grupos atuais, vincula a um grupo
 * escolhido (direto, sem aceite: a pessoa é avisada por push e e-mail) e tira do grupo.
 */
export default function GroupAssignModal({ userId, userName, onClose, onChanged }: Props) {
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      adminGroupsOf(userId),
      api.get<{ content?: Organization[] }>("/organizations", { params: { size: 200, sort: "name,asc" } }),
    ])
      .then(([mine, orgs]) => {
        if (cancelled) return;
        setGroups(mine);
        setOrganizations(orgs.data?.content ?? []);
      })
      .catch((err) => !cancelled && setError(errorMessage(err, "Não foi possível carregar os grupos.")))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const run = async (action: () => Promise<MyGroup[]>) => {
    setBusy(true);
    setError("");
    try {
      setGroups(await action());
      setSelected("");
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível concluir agora."));
    } finally {
      setBusy(false);
    }
  };

  const available = organizations.filter((o) => !groups.some((g) => g.organizationId === o.id));

  return (
    <Modal isOpen onClose={onClose} title={`Grupo de ${userName}`} size="small">
      <div data-testid="group-assign-modal" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {loading ? (
          <p className="glc-muted">Carregando...</p>
        ) : (
          <>
            {groups.length === 0 ? (
              <p className="glc-muted" data-testid="group-assign-none">Sem grupo.</p>
            ) : (
              groups.map((g) => (
                <div key={g.organizationId} className="glc-kind" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <span>
                    <strong>{g.name}</strong>
                    {g.managerName ? <span className="glc-app"> · gerente {g.managerName}</span> : null}
                  </span>
                  <button
                    type="button"
                    className="glc-btn glc-btn-danger"
                    disabled={busy}
                    onClick={() => run(() => adminUnlink(g.organizationId, userId))}
                  >
                    Tirar do grupo
                  </button>
                </div>
              ))
            )}

            <label className="glc-field">
              <span>Colocar em um grupo</span>
              <select value={selected} onChange={(e) => setSelected(e.target.value)} data-testid="group-assign-select">
                <option value="">Escolha o grupo</option>
                {available.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </label>
            <p className="glc-muted" style={{ margin: 0 }}>
              O vínculo vale na hora. A pessoa recebe um aviso dizendo em qual grupo entrou e pode sair pelo app.
            </p>
            <div className="glc-actions">
              <button
                type="button"
                className="glc-btn glc-btn-primary"
                disabled={busy || !selected}
                onClick={() => run(() => adminLink(Number(selected), userId))}
                data-testid="group-assign-submit"
              >
                {busy ? "Salvando..." : "Vincular"}
              </button>
              <button type="button" className="glc-btn" onClick={onClose}>
                Fechar
              </button>
            </div>
          </>
        )}
        {error && <p className="glc-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
