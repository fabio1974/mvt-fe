import { useCallback, useEffect, useState } from "react";
import {
  createGroupLink,
  groupLinkKindLabel,
  groupLinkShareText,
  groupLinkStatusLabel,
  listGroupLinks,
  revokeGroupLink,
  type GroupLinkKind,
  type GroupLinkView,
} from "../../services/groupLinks";
import "./GroupLinksCard.css";

const KINDS: GroupLinkKind[] = ["COURIER", "CLIENT"];

/** Validade: lista pequena e fixa. 0 = não vence. */
const VALIDITY_OPTIONS = [
  { value: 7, label: "7 dias" },
  { value: 30, label: "30 dias" },
  { value: 90, label: "90 dias" },
  { value: 0, label: "Não vence" },
];

/** Limite de pessoas: lista pequena e fixa. 0 = sem limite. */
const MAX_USES_OPTIONS = [
  { value: 0, label: "Sem limite" },
  { value: 10, label: "10 pessoas" },
  { value: 50, label: "50 pessoas" },
  { value: 100, label: "100 pessoas" },
];

function formatDate(iso?: string | null): string {
  if (!iso) return "não vence";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `até ${d.toLocaleDateString("pt-BR")}`;
}

function errorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string; detail?: string } } })?.response?.data;
  return data?.message || data?.detail || fallback;
}

interface Props {
  /** Só o admin informa (gera o link em nome de um grupo). O gerente usa o próprio grupo. */
  organizationId?: number;
}

/**
 * Link do grupo: o gerente gera um link para motoristas/motoboys e outro para lojas e manda no
 * WhatsApp. Quem abre entra no grupo na hora. Dá para definir validade e limite de pessoas,
 * cancelar e gerar outro.
 */
export default function GroupLinksCard({ organizationId }: Props) {
  const [links, setLinks] = useState<GroupLinkView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<GroupLinkKind | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<GroupLinkKind | null>(null);
  const [validity, setValidity] = useState(30);
  const [maxUses, setMaxUses] = useState(0);

  const load = useCallback(async () => {
    try {
      setLinks(await listGroupLinks(organizationId));
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Não foi possível carregar os links do grupo."));
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    load();
  }, [load]);

  const generate = async (kind: GroupLinkKind) => {
    setBusy(kind);
    setError("");
    try {
      await createGroupLink({ kind, validityDays: validity, maxUses, organizationId });
      await load();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível gerar o link agora."));
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (link: GroupLinkView) => {
    if (!window.confirm("Cancelar este link? Quem já entrou continua no grupo; o link para de funcionar.")) return;
    setBusy(link.kind);
    setError("");
    try {
      await revokeGroupLink(link.id);
      await load();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível cancelar o link agora."));
    } finally {
      setBusy(null);
    }
  };

  const copy = async (link: GroupLinkView) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(link.kind);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("Não foi possível copiar. Selecione o link e copie.");
    }
  };

  return (
    <section className="glc" data-testid="group-links-card">
      <h2 className="glc-title">Link do grupo</h2>
      <p className="glc-lead">
        Mande o link no WhatsApp. Quem abrir entra no seu grupo na hora, sem você precisar convidar um por um.
      </p>

      <div className="glc-options">
        <label className="glc-field">
          <span>Validade do próximo link</span>
          <select value={validity} onChange={(e) => setValidity(Number(e.target.value))} data-testid="group-link-validity">
            {VALIDITY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="glc-field">
          <span>Limite de pessoas</span>
          <select value={maxUses} onChange={(e) => setMaxUses(Number(e.target.value))} data-testid="group-link-max-uses">
            {MAX_USES_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <p className="glc-muted">Carregando...</p>
      ) : (
        <div className="glc-kinds">
          {KINDS.map((kind) => {
            const link = links.find((l) => l.kind === kind);
            const active = link?.status === "ACTIVE";
            return (
              <div className="glc-kind" key={kind} data-testid={`group-link-${kind}`}>
                <div className="glc-kind-head">
                  <strong>{groupLinkKindLabel(kind)}</strong>
                  <span className="glc-app">App {kind === "CLIENT" ? "Zapi10 Food" : "Zapi10"}</span>
                </div>
                {link ? (
                  <>
                    <input className="glc-url" readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label="Link do grupo" />
                    <p className="glc-muted">
                      Código <strong>{link.code}</strong> · {groupLinkStatusLabel(link.status)} · {formatDate(link.expiresAt)} ·{" "}
                      {link.uses} {link.uses === 1 ? "pessoa entrou" : "pessoas entraram"}
                      {link.maxUses ? ` de ${link.maxUses}` : ""}
                    </p>
                    <div className="glc-actions">
                      {active && (
                        <>
                          <button type="button" className="glc-btn glc-btn-primary" onClick={() => copy(link)}>
                            {copied === kind ? "Copiado!" : "Copiar link"}
                          </button>
                          <a
                            className="glc-btn glc-btn-whatsapp"
                            href={`https://wa.me/?text=${encodeURIComponent(groupLinkShareText(link))}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Mandar no WhatsApp
                          </a>
                        </>
                      )}
                      <button type="button" className="glc-btn" disabled={busy === kind} onClick={() => generate(kind)}>
                        Gerar outro
                      </button>
                      <button type="button" className="glc-btn glc-btn-danger" disabled={busy === kind} onClick={() => revoke(link)}>
                        Cancelar link
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="glc-actions">
                    <button type="button" className="glc-btn glc-btn-primary" disabled={busy === kind} onClick={() => generate(kind)} data-testid={`group-link-generate-${kind}`}>
                      {busy === kind ? "Gerando..." : "Gerar link"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {error && <p className="glc-error" role="alert">{error}</p>}
    </section>
  );
}
