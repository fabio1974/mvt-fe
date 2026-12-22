import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

/**
 * Impressão pelo painel: o servidor monta o recibo, o painel só transmite (programa de impressão
 * deste computador ou navegador) e falha vira aviso na tela.
 */

vi.mock("../services/api", () => ({ api: { get: vi.fn(), post: vi.fn() } }));
const printOrderAsPdf = vi.fn();
vi.mock("../components/FoodOrder/printPdfFallback", () => ({
  printOrderAsPdf: (...a: unknown[]) => printOrderAsPdf(...a),
}));

import { api } from "../services/api";
import * as bridge from "../services/printBridge";
import { escposToLines, receiptHtml } from "../services/escposText";
import { showPrintNotice } from "../services/printNotice";
import BridgePrintButton from "../components/Common/BridgePrintButton";

const BYTES = new Uint8Array([0x1b, 0x40, 0x41, 0x0a]).buffer;
const health = { ok: true, version: "1.0.5", printer: "POS-80", tcpPort: 9100, httpPort: 9101 };

type FetchCall = { url: string; init?: RequestInit };
let calls: FetchCall[];
/** Programa de impressão simulado: `up` diz se responde; `printStatus` é a resposta do /print. */
function fakeBridge(opts: { up: boolean; printStatus?: number }) {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (!opts.up) throw new TypeError("Failed to fetch");
    if (url.endsWith("/health")) return { ok: true, json: async () => health };
    const status = opts.printStatus ?? 200;
    return { ok: status < 400, status, text: async () => "" };
  }));
}
const notices = () => Array.from(document.querySelectorAll<HTMLElement>("[data-print-notice]"));

beforeEach(() => {
  vi.mocked(api.get).mockReset().mockResolvedValue({ data: BYTES } as never);
  vi.mocked(api.post).mockReset().mockResolvedValue({ data: BYTES } as never);
  printOrderAsPdf.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.getElementById("zapi10-print-notices")?.remove();
});

describe("recibo vem pronto do servidor", () => {
  it("um caminho só para pedido, rodada e empacotar, na largura salva", async () => {
    bridge.savePaperWidth("58mm");
    await bridge.fetchReceiptBytes({ type: "order", orderId: 12 });
    expect(api.get).toHaveBeenCalledWith("/api/v1/print/order/12", { params: { paperWidth: "58mm" }, responseType: "arraybuffer" });

    const round = { orderId: 1, tableNumber: 7, establishmentName: "X", waiterName: "Ana", newItems: [], cancelledItems: [] };
    await bridge.fetchReceiptBytes({ type: "round", data: round });
    expect(api.post).toHaveBeenCalledWith("/api/v1/print/round", round, { params: { paperWidth: "58mm" }, responseType: "arraybuffer" });

    const pack = { orderId: 1, tableNumber: 7, establishmentName: "X", groups: [] };
    await bridge.fetchReceiptBytes({ type: "packaging", data: pack });
    expect(api.post).toHaveBeenCalledWith("/api/v1/print/packaging", pack, expect.anything());
  });

  it("sem largura escolhida vale 80 mm", () => {
    expect(bridge.getPaperWidth()).toBe("80mm");
  });
});

describe("programa de impressão deste computador", () => {
  it("acha em localhost, guarda o endereço e entrega os bytes sem mexer", async () => {
    fakeBridge({ up: true });
    const r = await bridge.printOrder(12);
    expect(r).toEqual({ ok: true });
    expect(calls.map((c) => c.url)).toEqual(["http://localhost:9101/health", "http://localhost:9101/print"]);
    expect(calls[1].init?.body).toBe(BYTES);
    expect(bridge.getSavedBridgeUrl()).toBe("http://localhost:9101");
  });

  it("não varre a rede: sem o programa, uma única tentativa em localhost", async () => {
    fakeBridge({ up: false });
    const r = await bridge.printOrder(12);
    expect(r).toMatchObject({ ok: false, reason: "no-bridge" });
    expect(calls).toHaveLength(1);
    expect(api.get).not.toHaveBeenCalled();
    expect("discoverBridgeInNetwork" in bridge).toBe(false);
    expect("tryDiscoverBridge" in bridge).toBe(false);
  });

  it("endereço já salvo em outra máquina continua valendo", async () => {
    bridge.saveBridgeUrl("192.168.1.42");
    fakeBridge({ up: true });
    await bridge.printOrder(12);
    expect(calls.map((c) => c.url)).toEqual(["http://192.168.1.42:9101/print"]);
  });

  it("separa o motivo: recibo não veio do servidor, ou o programa falhou", async () => {
    bridge.saveBridgeUrl("localhost");
    fakeBridge({ up: true, printStatus: 500 });
    expect(await bridge.printOrder(12)).toMatchObject({ ok: false, reason: "bridge" });

    vi.mocked(api.get).mockRejectedValueOnce(new Error("Network Error"));
    expect(await bridge.printOrder(12)).toMatchObject({ ok: false, reason: "server" });

    fakeBridge({ up: false });
    const down = await bridge.printOrder(12);
    expect(down).toMatchObject({ ok: false, reason: "bridge" });
    expect(!down.ok && down.error).toContain("não respondeu");
  });
});

describe("falha aparece na tela", () => {
  it("programa falhou: aviso com Tentar de novo e Imprimir pelo navegador", async () => {
    bridge.saveBridgeUrl("localhost");
    fakeBridge({ up: false });
    await bridge.printOrNotify({ type: "order", orderId: 12 }, { label: "Pedido #12", whenNoBridge: "browser" });

    expect(notices()).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Pedido #12 não foi impresso");
    expect(screen.getByRole("alert")).toHaveTextContent("não respondeu");
    expect(printOrderAsPdf).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Imprimir pelo navegador" }));
    await waitFor(() => expect(printOrderAsPdf).toHaveBeenCalledWith(12));
    expect(notices()).toHaveLength(0);
  });

  it("Tentar de novo imprime quando o programa volta; o aviso some", async () => {
    bridge.saveBridgeUrl("localhost");
    fakeBridge({ up: false });
    await bridge.printOrNotify({ type: "order", orderId: 12 }, { label: "Pedido #12", whenNoBridge: "browser" });
    fakeBridge({ up: true });
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/print"))).toBe(true));
    expect(notices()).toHaveLength(0);
  });

  it("a mesma falha repetida não empilha avisos", async () => {
    bridge.saveBridgeUrl("localhost");
    fakeBridge({ up: false });
    const opts = { label: "Pedido #12", whenNoBridge: "browser" as const };
    await bridge.printOrNotify({ type: "order", orderId: 12 }, opts);
    await bridge.printOrNotify({ type: "order", orderId: 12 }, opts);
    await bridge.printOrNotify({ type: "order", orderId: 13 }, { ...opts, label: "Pedido #13" });
    expect(notices()).toHaveLength(2);
  });

  it("sem programa: quem pediu para imprimir recebe a impressão do navegador", async () => {
    fakeBridge({ up: false });
    await bridge.printOrNotify({ type: "order", orderId: 12 }, { label: "Pedido #12", whenNoBridge: "browser" });
    expect(printOrderAsPdf).toHaveBeenCalledWith(12);
    expect(notices()).toHaveLength(0);
  });

  it("sem programa e navegador bloqueou a janela: avisa", async () => {
    fakeBridge({ up: false });
    printOrderAsPdf.mockResolvedValue({ ok: false, error: "O navegador bloqueou a janela de impressão." });
    await bridge.printOrNotify({ type: "order", orderId: 12 }, { label: "Pedido #12", whenNoBridge: "browser" });
    expect(screen.getByRole("alert")).toHaveTextContent("bloqueou a janela");
  });

  it("rodada automática em computador sem impressora: não imprime nem incomoda", async () => {
    fakeBridge({ up: false });
    const data = { orderId: 1, tableNumber: 7, establishmentName: "X", waiterName: "Ana", newItems: [], cancelledItems: [] };
    const r = await bridge.printOrNotify({ type: "round", data }, { label: "Rodada da mesa 7", whenNoBridge: "skip" });
    expect(r.ok).toBe(false);
    expect(notices()).toHaveLength(0);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("aviso fecha no botão Fechar e fica até lá", () => {
    vi.useFakeTimers();
    showPrintNotice({ key: "k", title: "Pedido #1 não foi impresso" });
    vi.advanceTimersByTime(10 * 60_000);
    expect(notices()).toHaveLength(1);
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(notices()).toHaveLength(0);
  });
});

describe("rodada e empacotar pelo navegador usam o texto do servidor", () => {
  // ESC @, FS ., ESC t 3, centro + negrito + tamanho duplo "MESA 7", normal, linha com acento em
  // CP860 ("Pão" = 50 C3->0x84 6F), imagem de 1x1 byte, avanço e corte.
  const receipt = new Uint8Array([
    0x10, 0x04, 0x02,
    0x1b, 0x40, 0x1c, 0x2e, 0x1b, 0x74, 0x03,
    0x1d, 0x76, 0x30, 0x00, 0x01, 0x00, 0x01, 0x00, 0x0a,
    0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01, 0x1d, 0x21, 0x11, ...ascii("MESA 7"), 0x0a,
    0x1d, 0x21, 0x00, 0x1b, 0x45, 0x00, 0x1b, 0x61, 0x00,
    0x1d, 0x21, 0x01, ...ascii("2x P"), 0x84, ...ascii("o <doce>"), 0x0a,
    0x1d, 0x21, 0x00, ...ascii("  sem a"), 0x87, 0xa3, ...ascii("car"), 0x0a,
    0x0a, 0x0a, 0x1d, 0x56, 0x01,
  ]);
  function ascii(s: string) { return Array.from(s).map((c) => c.charCodeAt(0)); }

  it("lê linhas, acentos e destaque, pulando comandos e imagem", () => {
    expect(escposToLines(receipt)).toEqual([
      { text: "MESA 7", align: "center", bold: true, size: 2 },
      { text: "2x Pão <doce>", align: "left", bold: false, size: 1 },
      { text: "  sem açúcar", align: "left", bold: false, size: 0 },
    ]);
  });

  it("monta a página na largura do papel, sem deixar o texto virar HTML", () => {
    const html = receiptHtml(escposToLines(receipt), "58mm", "Mesa 7");
    expect(html).toContain("size:58mm auto");
    expect(html).toContain('<div class="a-center b big">MESA 7</div>');
    expect(html).toContain("2x Pão &lt;doce&gt;");
  });

  it("abre a janela já no clique, pede o recibo sem logo e manda imprimir", async () => {
    const write = vi.fn();
    const win = { document: { write, close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
    const open = vi.fn(() => win);
    vi.stubGlobal("open", open);
    vi.mocked(api.post).mockImplementation((async () => {
      expect(open).toHaveBeenCalled();           // a janela abriu antes de o servidor responder
      return { data: receipt.buffer };
    }) as never);
    const data = { orderId: 1, tableNumber: 7, establishmentName: "X", waiterName: "Ana", newItems: [], cancelledItems: [] };
    const r = await bridge.printReceiptInBrowser({ type: "round", data });
    expect(r.ok).toBe(true);
    expect(api.post).toHaveBeenCalledWith("/api/v1/print/round", data, { params: { paperWidth: "80mm", logo: false }, responseType: "arraybuffer" });
    expect(write.mock.calls[0][0]).toContain("MESA 7");
    await waitFor(() => expect(win.print).toHaveBeenCalled());
  });

  it("janela bloqueada ou servidor fora: devolve a frase do erro e fecha a janela vazia", async () => {
    vi.stubGlobal("open", vi.fn(() => null));
    const data = { orderId: 1, tableNumber: 7, establishmentName: "X", groups: [] };
    expect(await bridge.printReceiptInBrowser({ type: "packaging", data })).toMatchObject({ ok: false, error: expect.stringContaining("pop-ups") });

    const win = { document: { write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
    vi.stubGlobal("open", vi.fn(() => win));
    vi.mocked(api.post).mockRejectedValueOnce(new Error("Network Error"));
    expect(await bridge.printReceiptInBrowser({ type: "packaging", data })).toMatchObject({ ok: false });
    expect(win.close).toHaveBeenCalled();
  });
});

describe("botão Imprimir do pedido", () => {
  it("imprime pelo programa deste computador", async () => {
    fakeBridge({ up: true });
    render(<BridgePrintButton orderId={12} />);
    fireEvent.click(screen.getByRole("button", { name: /Imprimir/ }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/print"))).toBe(true));
    expect(api.get).toHaveBeenCalledWith("/api/v1/print/order/12", expect.objectContaining({ params: { paperWidth: "80mm" } }));
  });

  it("ajustes: guarda a largura do papel e testa o programa", async () => {
    fakeBridge({ up: true });
    render(<BridgePrintButton orderId={12} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajustes da impressora" }));
    expect(screen.getByLabelText("Endereço do programa de impressão")).toHaveValue("localhost");
    fireEvent.change(screen.getByLabelText("Largura do papel"), { target: { value: "58mm" } });
    fireEvent.click(screen.getByRole("button", { name: "Testar conexão" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Programa de impressão encontrado (versão 1.0.5)");
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(bridge.getPaperWidth()).toBe("58mm");
    expect(bridge.getSavedBridgeUrl()).toBe("http://localhost:9101");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("teste de conexão sem o programa diz o que conferir", async () => {
    fakeBridge({ up: false });
    render(<BridgePrintButton orderId={12} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajustes da impressora" }));
    fireEvent.click(screen.getByRole("button", { name: "Testar conexão" }));
    expect(await screen.findByRole("status")).toHaveTextContent("não respondeu");
  });
});
