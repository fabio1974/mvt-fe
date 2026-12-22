/**
 * Impressão de recibos pelo painel.
 *
 * O servidor monta o recibo (conteúdo e layout); o painel só transmite:
 *   1. pede os bytes prontos ao servidor;
 *   2. entrega ao Zapi10 Print Bridge, o programa instalado no computador que tem a impressora
 *      térmica ligada por USB (http://localhost:9101);
 *   3. sem o programa, ou se ele falhar, o mesmo recibo pode sair pela impressão do navegador.
 *
 * Falha nunca fica só no console: vira aviso na tela com "Imprimir pelo navegador".
 */
import { api } from "./api";
import { escposToLines, receiptHtml } from "./escposText";
import { showPrintNotice } from "./printNotice";
import { printOrderAsPdf } from "../components/FoodOrder/printPdfFallback";

const BRIDGE_URL_KEY = "zapi10.printBridgeUrl";
const PAPER_WIDTH_KEY = "zapi10.printPaperWidth";
const LOCAL_BRIDGE = "http://localhost:9101";
const HEALTH_TIMEOUT_MS = 1500;
const PRINT_TIMEOUT_MS = 8000;

export type PaperWidth = "58mm" | "80mm";

export interface BridgeHealth {
  ok: boolean;
  version: string;
  printer: string;
  tcpPort: number;
  httpPort: number;
}

// -------- Preferências deste computador --------

export function getSavedBridgeUrl(): string | null {
  return localStorage.getItem(BRIDGE_URL_KEY);
}

export function saveBridgeUrl(url: string): void {
  localStorage.setItem(BRIDGE_URL_KEY, normalizeUrl(url));
}

export function clearBridgeUrl(): void {
  localStorage.removeItem(BRIDGE_URL_KEY);
}

/** Largura do papel da impressora deste computador (80 mm se nunca foi escolhida). */
export function getPaperWidth(): PaperWidth {
  return localStorage.getItem(PAPER_WIDTH_KEY) === "58mm" ? "58mm" : "80mm";
}

export function savePaperWidth(width: PaperWidth): void {
  localStorage.setItem(PAPER_WIDTH_KEY, width);
}

// -------- Print Bridge --------

/** Confere se o programa de impressão responde no endereço e devolve os dados dele. */
export async function checkBridgeHealth(url: string): Promise<BridgeHealth | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    const res = await fetch(`${normalizeUrl(url)}/health`, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ok === true ? (data as BridgeHealth) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Procura o programa de impressão neste computador e guarda o endereço se achar. Não varre a rede:
 * o programa atende a impressora USB do próprio computador.
 */
export async function tryAutoDetectLocalhost(): Promise<string | null> {
  const saved = getSavedBridgeUrl();
  if (saved) return saved;
  const health = await checkBridgeHealth(LOCAL_BRIDGE);
  if (!health) return null;
  saveBridgeUrl(LOCAL_BRIDGE);
  return LOCAL_BRIDGE;
}

// -------- Recibos --------

export interface RoundItem {
  productName: string;
  quantity: number;
  unitPrice: number;
  commandLabel?: string | null;
  notes?: string | null;
}

export interface RoundReceiptData {
  orderId: number | null;
  tableNumber: number;
  establishmentName: string;
  waiterName: string;
  roundNumber?: number;
  storeDocument?: string | null;
  storePhone?: string | null;
  storeAddress?: string | null;
  newItems: RoundItem[];
  cancelledItems: Array<{ productName: string; quantity: number; commandLabel?: string | null }>;
  notes?: string | null;
}

export interface PackagingReceiptData {
  orderId: number;
  tableNumber: number | null;
  establishmentName: string;
  storeDocument?: string | null;
  storePhone?: string | null;
  storeAddress?: string | null;
  groups: Array<{
    commandLabel: string;
    items: Array<{ productName: string; quantity: number; notes?: string | null }>;
  }>;
}

export type ReceiptRequest =
  | { type: "order"; orderId: number }
  | { type: "round"; data: RoundReceiptData }
  | { type: "packaging"; data: PackagingReceiptData };

export type PrintResult =
  | { ok: true }
  | {
      ok: false;
      /** Frase para quem está no balcão. */
      error: string;
      /** no-bridge: não há programa de impressão; server: o recibo não veio; bridge: o programa falhou. */
      reason: "no-bridge" | "server" | "bridge";
    };

interface FetchOptions {
  paperWidth?: PaperWidth;
  /** false tira a logo (impressão pelo navegador). */
  logo?: boolean;
}

/** Pede ao servidor os bytes prontos do recibo. Um caminho só para os três recibos. */
export async function fetchReceiptBytes(req: ReceiptRequest, opts: FetchOptions = {}): Promise<ArrayBuffer> {
  const params: Record<string, string | boolean> = { paperWidth: opts.paperWidth ?? getPaperWidth() };
  if (opts.logo === false) params.logo = false;
  const config = { params, responseType: "arraybuffer" as const };
  const res =
    req.type === "order"
      ? await api.get(`/api/v1/print/order/${req.orderId}`, config)
      : await api.post(`/api/v1/print/${req.type}`, req.data, config);
  return res.data as ArrayBuffer;
}

async function postBytesToBridge(bridgeUrl: string, bytes: ArrayBuffer): Promise<PrintResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PRINT_TIMEOUT_MS);
  try {
    const res = await fetch(`${normalizeUrl(bridgeUrl)}/print`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: bytes,
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        reason: "bridge",
        error: "O programa de impressão recusou o recibo. Confira se a impressora está ligada e com papel.",
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      reason: "bridge",
      error: "O programa de impressão deste computador não respondeu. Confira se o Zapi10 Print Bridge está aberto.",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Imprime na térmica: servidor monta, Print Bridge recebe. */
export async function printReceipt(req: ReceiptRequest, paperWidth?: PaperWidth): Promise<PrintResult> {
  const bridgeUrl = await tryAutoDetectLocalhost();
  if (!bridgeUrl) {
    return { ok: false, reason: "no-bridge", error: "Este computador não tem o programa de impressão instalado." };
  }
  let bytes: ArrayBuffer;
  try {
    bytes = await fetchReceiptBytes(req, { paperWidth });
  } catch {
    return { ok: false, reason: "server", error: "Não foi possível montar o recibo. Confira a internet e tente de novo." };
  }
  return postBytesToBridge(bridgeUrl, bytes);
}

export const printOrder = (orderId: number, paperWidth?: PaperWidth) => printReceipt({ type: "order", orderId }, paperWidth);
export const printRound = (data: RoundReceiptData, paperWidth?: PaperWidth) => printReceipt({ type: "round", data }, paperWidth);
export const printPackaging = (data: PackagingReceiptData, paperWidth?: PaperWidth) =>
  printReceipt({ type: "packaging", data }, paperWidth);

// -------- Pelo navegador --------

/**
 * Abre a janela de impressão do navegador com o recibo. Pedido usa o modelo em HTML; rodada e
 * empacotar saem com o mesmo texto que iria para a térmica.
 */
export async function printReceiptInBrowser(req: ReceiptRequest): Promise<{ ok: boolean; error?: string }> {
  if (req.type === "order") return printOrderAsPdf(req.orderId);

  // A janela abre já, no clique; se esperar o servidor responder, o navegador bloqueia como pop-up.
  const w = window.open("", "_blank", "width=420,height=640");
  if (!w) return { ok: false, error: "O navegador bloqueou a janela de impressão. Permita pop-ups para este site." };
  try {
    const paperWidth = getPaperWidth();
    const bytes = await fetchReceiptBytes(req, { paperWidth, logo: false });
    const title = req.type === "round" ? `Mesa ${req.data.tableNumber}` : "Empacotar";
    w.document.write(receiptHtml(escposToLines(bytes), paperWidth, title));
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 150);
    return { ok: true };
  } catch {
    w.close();
    return { ok: false, error: "Não foi possível montar o recibo. Confira a internet e tente de novo." };
  }
}

// -------- Imprimir e avisar se falhar --------

interface NotifyOptions {
  /** Como o recibo aparece no aviso, por exemplo "Pedido #12" ou "Mesa 7". */
  label: string;
  /**
   * Sem programa de impressão neste computador:
   *   "browser" imprime pelo navegador (a pessoa pediu para imprimir);
   *   "skip" não imprime nem avisa (impressão automática num computador sem impressora).
   */
  whenNoBridge: "browser" | "skip";
}

async function browserOrNotify(req: ReceiptRequest, label: string): Promise<void> {
  const r = await printReceiptInBrowser(req);
  if (!r.ok) {
    showPrintNotice({
      key: noticeKey(req),
      title: `${label} não foi impresso`,
      detail: r.error,
      actions: [{ label: "Tentar de novo", primary: true, onClick: () => browserOrNotify(req, label) }],
    });
  }
}

/** Imprime; se não sair, deixa um aviso na tela com "Tentar de novo" e "Imprimir pelo navegador". */
export async function printOrNotify(req: ReceiptRequest, opts: NotifyOptions): Promise<PrintResult> {
  const r = await printReceipt(req);
  if (r.ok) return r;
  if (r.reason === "no-bridge") {
    if (opts.whenNoBridge === "browser") await browserOrNotify(req, opts.label);
    return r;
  }
  showPrintNotice({
    key: noticeKey(req),
    title: `${opts.label} não foi impresso`,
    detail: r.error,
    actions: [
      { label: "Tentar de novo", primary: true, onClick: () => { void printOrNotify(req, opts); } },
      { label: "Imprimir pelo navegador", onClick: () => browserOrNotify(req, opts.label) },
    ],
  });
  return r;
}

function noticeKey(req: ReceiptRequest): string {
  return req.type === "order" ? `order:${req.orderId}` : `${req.type}:${req.data.orderId ?? "mesa"}`;
}

/**
 * Endereço do Print Bridge: garante http://, põe a porta 9101 quando falta e tira a barra final.
 * Aceita "localhost", "localhost:9101", "192.168.1.42", "http://192.168.1.42".
 */
function normalizeUrl(url: string): string {
  let n = url.trim();
  if (!n.startsWith("http://") && !n.startsWith("https://")) n = "http://" + n;
  n = n.replace(/\/+$/, "");
  if (!/^https?:\/\/[^/]+:\d+/.test(n)) n = n.replace(/^(https?:\/\/[^/]+)/, "$1:9101");
  return n;
}
