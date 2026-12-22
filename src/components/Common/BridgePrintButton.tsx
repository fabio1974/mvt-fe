import { useState } from "react";
import { FiPrinter, FiSettings, FiCheck, FiX } from "react-icons/fi";
import {
  getSavedBridgeUrl,
  saveBridgeUrl,
  clearBridgeUrl,
  checkBridgeHealth,
  getPaperWidth,
  savePaperWidth,
  printOrNotify,
  type BridgeHealth,
  type PaperWidth,
} from "../../services/printBridge";

/**
 * Botão "Imprimir" do pedido. O servidor monta o recibo; ele sai pela impressora térmica deste
 * computador (Zapi10 Print Bridge) ou, sem o programa, pela impressão do navegador. Se falhar,
 * aparece um aviso na tela com "Tentar de novo" e "Imprimir pelo navegador".
 *
 * A engrenagem abre os ajustes deste computador: largura do papel e endereço do programa.
 */
interface Props {
  orderId: number;
  label?: string;
}

const DEFAULT_ADDRESS = "localhost";

export default function BridgePrintButton({ orderId, label = "Imprimir" }: Props) {
  const [printing, setPrinting] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [address, setAddress] = useState("");
  const [width, setWidth] = useState<PaperWidth>("80mm");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<BridgeHealth | { error: string } | null>(null);

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await printOrNotify({ type: "order", orderId }, { label: `Pedido #${orderId}`, whenNoBridge: "browser" });
    } finally {
      setPrinting(false);
    }
  };

  const openConfig = () => {
    setAddress((getSavedBridgeUrl() ?? DEFAULT_ADDRESS).replace(/^https?:\/\//, "").replace(/:9101$/, ""));
    setWidth(getPaperWidth());
    setTestResult(null);
    setShowConfig(true);
  };

  const handleTest = async () => {
    setTestResult(null);
    setTesting(true);
    try {
      const health = await checkBridgeHealth(address.trim() || DEFAULT_ADDRESS);
      setTestResult(
        health ?? { error: "O programa de impressão não respondeu. Confira se o Zapi10 Print Bridge está aberto neste computador." },
      );
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    savePaperWidth(width);
    if (address.trim()) saveBridgeUrl(address);
    else clearBridgeUrl();
    setShowConfig(false);
  };

  const fieldLabel = { display: "block", marginTop: 16, fontSize: 13, fontWeight: 600, color: "var(--text-muted, #475569)" } as const;
  const field = {
    width: "100%", padding: "10px 12px", marginTop: 4, fontSize: 14, borderRadius: 8,
    border: "1px solid #cbd5e1", background: "#fff", color: "#0f172a",
  } as const;

  return (
    <>
      <span style={{ display: "inline-flex", alignItems: "stretch" }}>
        <button
          onClick={handlePrint}
          disabled={printing}
          title="Imprimir o pedido"
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "8px 14px", borderRadius: "8px 0 0 8px",
            background: "#1d4ed8", color: "#fff",
            border: "none", cursor: printing ? "wait" : "pointer",
            fontSize: 13, fontWeight: 600,
            opacity: printing ? 0.7 : 1,
          }}
        >
          <FiPrinter size={14} />
          {printing ? "Imprimindo..." : label}
        </button>
        <button
          onClick={openConfig}
          title="Ajustes da impressora"
          aria-label="Ajustes da impressora"
          style={{
            display: "inline-flex", alignItems: "center", padding: "0 10px",
            borderRadius: "0 8px 8px 0", background: "#1e40af", color: "#fff",
            border: "none", cursor: "pointer",
          }}
        >
          <FiSettings size={13} />
        </button>
      </span>

      {showConfig && (
        <div
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
          }}
          onClick={() => setShowConfig(false)}
        >
          <div
            role="dialog"
            aria-label="Impressora deste computador"
            style={{
              background: "#fff", borderRadius: 12, padding: 24, maxWidth: 480, width: "100%",
              boxShadow: "0 10px 40px rgba(0,0,0,0.2)", textAlign: "left",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, fontSize: 18, color: "#0f172a" }}>Impressora deste computador</h3>
            <p style={{ marginTop: 8, fontSize: 13, color: "#475569", lineHeight: 1.5 }}>
              Para imprimir na impressora térmica ligada por USB, este computador precisa do programa{" "}
              <strong>Zapi10 Print Bridge</strong> (em Downloads). Sem ele, o pedido sai pela impressão do navegador.
            </p>

            <label style={fieldLabel} htmlFor="bpb-width">Largura do papel</label>
            <select id="bpb-width" value={width} onChange={(e) => setWidth(e.target.value as PaperWidth)} style={field}>
              <option value="80mm">80 mm</option>
              <option value="58mm">58 mm</option>
            </select>

            <label style={fieldLabel} htmlFor="bpb-address">Endereço do programa de impressão</label>
            <input
              id="bpb-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              style={{ ...field, fontFamily: "monospace" }}
            />
            <div style={{ marginTop: 4, fontSize: 12, color: "#64748b" }}>
              Deixe <code>localhost</code> quando o programa está neste computador.
            </div>

            <div style={{ marginTop: 12 }}>
              <button
                onClick={handleTest}
                disabled={testing}
                style={{
                  padding: "8px 14px", borderRadius: 8,
                  background: "#dbeafe", color: "#1d4ed8",
                  border: "none", cursor: testing ? "wait" : "pointer",
                  fontSize: 13, fontWeight: 600,
                  opacity: testing ? 0.7 : 1,
                }}
              >
                {testing ? "Testando..." : "Testar conexão"}
              </button>
            </div>

            {testResult && (
              <div
                role="status"
                style={{
                  marginTop: 12, padding: 12, borderRadius: 8,
                  background: "error" in testResult ? "#fef2f2" : "#f0fdf4",
                  border: `1px solid ${"error" in testResult ? "#fecaca" : "#bbf7d0"}`,
                  fontSize: 13, color: "error" in testResult ? "#991b1b" : "#166534",
                }}
              >
                {"error" in testResult ? (
                  <>
                    <FiX size={14} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {testResult.error}
                  </>
                ) : (
                  <>
                    <FiCheck size={14} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    Programa de impressão encontrado (versão {testResult.version}).<br />
                    Impressora: <code>{testResult.printer || "nenhuma escolhida no computador"}</code>
                  </>
                )}
              </div>
            )}

            <div style={{ marginTop: 20, display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                onClick={() => setShowConfig(false)}
                style={{
                  padding: "8px 14px", borderRadius: 8,
                  background: "#fff", color: "#64748b",
                  border: "1px solid #cbd5e1", cursor: "pointer",
                  fontSize: 13, fontWeight: 600,
                }}
              >
                Cancelar
              </button>
              <button
                onClick={handleSave}
                style={{
                  padding: "8px 14px", borderRadius: 8,
                  background: "#1d4ed8", color: "#fff",
                  border: "none", cursor: "pointer",
                  fontSize: 13, fontWeight: 600,
                }}
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
