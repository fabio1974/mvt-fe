import { useMemo } from "react";
import { FiDownload, FiInfo, FiCheckCircle } from "react-icons/fi";
import PageContainer from "../Generic/PageContainer";

type OS = "windows" | "mac" | "other";

const RELEASE_BASE =
  "https://github.com/fabio1974/zapi10-print-bridge/releases/latest/download";

interface Platform {
  os: Exclude<OS, "other">;
  title: string;
  button: string;
  filename: string;
  steps: string;
}

/** Um arquivo por sistema. */
const PLATFORMS: Platform[] = [
  {
    os: "windows",
    title: "Windows 10 ou 11",
    button: "Baixar para Windows (.exe)",
    filename: "Zapi10PrintBridgeSetup.exe",
    steps: 'Abra o arquivo baixado, responda "Sim" e siga "Avançar", "Instalar", "Concluir". O programa passa a abrir sozinho quando o computador liga.',
  },
  {
    os: "mac",
    title: "Mac",
    button: "Baixar para Mac (.dmg)",
    filename: "Zapi10PrintBridge-1.0.0.dmg",
    steps: "Abra o arquivo baixado e arraste o programa para Aplicativos. Ele passa a abrir sozinho quando o Mac liga.",
  },
];

function detectOS(): OS {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) return "windows";
  if (ua.includes("mac")) return "mac";
  return "other";
}

const box = (background: string, border: string, color: string) =>
  ({
    background,
    border: `1px solid ${border}`,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    display: "flex",
    gap: 12,
    alignItems: "flex-start",
    fontSize: 14,
    color,
    lineHeight: 1.6,
    textAlign: "left",
  }) as const;

export default function DownloadsPage() {
  const userOS = useMemo(() => detectOS(), []);
  // o sistema deste computador aparece primeiro
  const platforms = [...PLATFORMS].sort((a, b) => Number(b.os === userOS) - Number(a.os === userOS));

  return (
    <PageContainer title="Downloads de Software">
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "0 16px" }}>
        <div style={box("#eff6ff", "#bfdbfe", "#1e3a8a")}>
          <FiInfo size={20} color="#1d4ed8" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Zapi10 Print Bridge</strong>: programa para o computador que tem a impressora térmica
            ligada por <strong>cabo USB</strong>. Com ele, os pedidos saem nessa impressora pelo painel da loja e
            pelo aplicativo <strong>Zapi10 Food</strong>.
          </div>
        </div>

        <div style={box("#f0fdf4", "#bbf7d0", "#14532d")}>
          <FiCheckCircle size={20} color="#15803d" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Sua impressora é Bluetooth ou Wi-Fi?</strong> Então você não precisa instalar nada aqui. O
            aplicativo Zapi10 Food imprime direto nela: no aplicativo, abra o menu e toque em{" "}
            <strong>Impressoras</strong>.
          </div>
        </div>

        {platforms.map((p) => (
          <PlatformCard key={p.os} platform={p} highlighted={p.os === userOS} />
        ))}

        <div style={box("#fff7ed", "#fed7aa", "#7c2d12")}>
          <FiInfo size={18} color="#c2410c" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Se o Mac bloquear o programa na primeira vez:</strong> abra Ajustes do Sistema,{" "}
            <strong>Privacidade e Segurança</strong>, role até o fim e clique em <strong>Abrir Mesmo Assim</strong>.
          </div>
        </div>

        <div
          style={{
            marginTop: 12,
            padding: 16,
            background: "#f8fafc",
            borderRadius: 12,
            border: "1px solid #e2e8f0",
            fontSize: 14,
            color: "#334155",
            lineHeight: 1.7,
            textAlign: "left",
          }}
        >
          <strong style={{ color: "#0f172a" }}>Depois de instalar</strong>
          <ol style={{ paddingLeft: 24, margin: "8px 0 0 0" }}>
            <li>
              <strong>No painel da loja, neste computador:</strong> abra um pedido e clique em{" "}
              <strong>Imprimir</strong>. O painel acha o programa sozinho.
            </li>
            <li>
              <strong>No aplicativo Zapi10 Food</strong> (celular no mesmo Wi-Fi do computador): menu,{" "}
              <strong>Impressoras</strong>, adicione uma impressora de rede com o endereço IP deste computador
              e a porta 9100, e toque em <strong>Teste</strong>.
            </li>
          </ol>
          <div style={{ marginTop: 8, color: "#475569" }}>
            O endereço IP do computador aparece no próprio programa: no Windows, Menu Iniciar,{" "}
            <strong>Zapi10 Status</strong>; no Mac, <strong>show-status</strong> na pasta do programa.
          </div>
        </div>
      </div>
    </PageContainer>
  );
}

function PlatformCard({ platform, highlighted }: { platform: Platform; highlighted: boolean }) {
  return (
    <div
      style={{
        background: "#fff",
        border: highlighted ? "2px solid #3b82f6" : "1px solid #e2e8f0",
        borderRadius: 12,
        padding: 20,
        marginBottom: 16,
        textAlign: "left",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#0f172a" }}>{platform.title}</h3>
        {highlighted && (
          <span
            style={{
              background: "#dbeafe",
              color: "#1e40af",
              padding: "4px 10px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <FiCheckCircle size={12} />
            Este computador
          </span>
        )}
      </div>

      <p style={{ margin: "0 0 14px 0", fontSize: 14, color: "#475569", lineHeight: 1.6 }}>{platform.steps}</p>

      <a
        href={`${RELEASE_BASE}/${platform.filename}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 10,
          padding: "12px 16px",
          borderRadius: 10,
          background: "var(--btn-primary-bg)",
          color: "#fff",
          textDecoration: "none",
          fontWeight: 600,
          fontSize: 14,
        }}
      >
        <FiDownload size={18} />
        {platform.button}
      </a>
    </div>
  );
}
