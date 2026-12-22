/**
 * Aviso de impressão que não saiu. Fica no canto da tela até alguém resolver ou fechar: falha de
 * impressão não pode passar sem ninguém ver. Funciona em qualquer página, sem depender de onde foi
 * chamado.
 */

export interface PrintNoticeAction {
  label: string;
  onClick: () => void | Promise<void>;
  primary?: boolean;
}

export interface PrintNotice {
  /** Identifica o recibo: um novo aviso do mesmo recibo troca o anterior. */
  key: string;
  title: string;
  detail?: string;
  actions?: PrintNoticeAction[];
}

const HOST_ID = "zapi10-print-notices";

function host(): HTMLElement {
  let el = document.getElementById(HOST_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = HOST_ID;
    el.setAttribute("aria-live", "assertive");
    el.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:10000;display:flex;flex-direction:column;gap:10px;" +
      "max-width:min(380px,calc(100vw - 32px));";
    document.body.appendChild(el);
  }
  return el;
}

export function dismissPrintNotice(key: string): void {
  document.getElementById(HOST_ID)?.querySelectorAll<HTMLElement>("[data-print-notice]").forEach((n) => {
    if (n.dataset.printNotice === key) n.remove();
  });
}

export function showPrintNotice(notice: PrintNotice): void {
  dismissPrintNotice(notice.key);

  const card = document.createElement("div");
  card.dataset.printNotice = notice.key;
  card.setAttribute("role", "alert");
  card.style.cssText =
    "background:var(--card-bg,#fff);color:var(--text-strong,#0f172a);border:1px solid #dc2626;" +
    "border-left-width:5px;border-radius:10px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.18);" +
    "font-size:14px;line-height:1.45;";

  const title = document.createElement("div");
  title.style.cssText = "font-weight:700;";
  title.textContent = notice.title;
  card.appendChild(title);

  if (notice.detail) {
    const detail = document.createElement("div");
    detail.style.cssText = "margin-top:2px;font-size:13px;color:var(--text-muted,#475569);";
    detail.textContent = notice.detail;
    card.appendChild(detail);
  }

  const row = document.createElement("div");
  row.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;";
  const button = (label: string, primary: boolean, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText =
      "padding:7px 12px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;" +
      (primary
        ? "background:var(--btn-primary-bg,#1d4ed8);color:#fff;border:none;"
        : "background:transparent;color:inherit;border:1px solid var(--border-color,#cbd5e1);");
    b.addEventListener("click", onClick);
    row.appendChild(b);
  };
  for (const a of notice.actions ?? []) {
    button(a.label, !!a.primary, () => {
      card.remove();
      void a.onClick();
    });
  }
  button("Fechar", false, () => card.remove());
  card.appendChild(row);

  host().appendChild(card);
}
