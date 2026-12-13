import { useState, useEffect, type CSSProperties } from "react";
import BrandMark from "../Brand/BrandMark";
import { buildSupportWhatsappUrl } from "../../config/support";
import { signupPath } from "../../config/apps";

type FooterLink = { label: string; href: string; external?: boolean };

/** Só links que levam a algum lugar (antes eram 18 links "#" sem destino). */
const FOOTER_COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Apps",
    links: [
      { label: "Zapi10 · Corridas e entregas", href: "/#zapi10-corridas" },
      { label: "Zapi10 Food · Comida e delivery", href: "/#zapi10-food" },
      { label: "Promoções", href: "/promocoes" },
    ],
  },
  {
    title: "Cadastro",
    links: [
      { label: "Criar conta", href: "/#cadastro" },
      { label: "Seja motorista ou entregador", href: signupPath("zapi10", "COURIER") },
      { label: "Para estabelecimentos", href: "/apresentacao-restaurantes.html", external: true },
      { label: "Seja um gerente", href: "/apresentacao-gerentes.html", external: true },
    ],
  },
  {
    title: "Suporte",
    links: [
      {
        label: "Fale conosco no WhatsApp",
        href: buildSupportWhatsappUrl("Olá! Tenho uma dúvida sobre o Zapi10."),
        external: true,
      },
      { label: "Entrar", href: "/login" },
      { label: "Política de Privacidade", href: "/privacy-policy.html", external: true },
    ],
  },
];

const linkStyle: CSSProperties = {
  color: "#cbd5e1",
  textDecoration: "none",
  fontSize: "0.95rem",
  transition: "color 0.2s ease",
};

export default function LandingFooter() {
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isMobile = windowWidth < 768;

  return (
    <footer
      style={{
        background:
          "linear-gradient(180deg, hsl(220, 25%, 12%), hsl(220, 25%, 10%))",
        borderTop: "1px solid rgba(59, 130, 246, 0.2)",
        padding: isMobile ? "3rem 1rem" : "4rem 2rem 2rem",
        color: "#e2e8f0",
      }}
    >
      <div
        style={{
          maxWidth: "1280px",
          margin: "0 auto",
          padding: isMobile ? "0 1.5rem" : "0 16px",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isMobile
              ? "1fr"
              : "repeat(auto-fit, minmax(250px, 1fr))",
            gap: isMobile ? "2.5rem" : "3rem",
            marginBottom: "3rem",
          }}
        >
          {/* Coluna Logo e Descrição */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
            }}
          >
            <div style={{ marginBottom: "1rem" }}>
              <BrandMark onDark height={40} />
            </div>
            <p
              style={{
                fontSize: "0.95rem",
                color: "#cbd5e1",
                lineHeight: "1.7",
                margin: 0,
              }}
            >
              Conectando pessoas e empresas através de uma plataforma moderna e
              eficiente de delivery e logística.
            </p>
          </div>

          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h4
                style={{
                  fontSize: "1.1rem",
                  fontWeight: 600,
                  color: "#f1f5f9",
                  marginBottom: "1.25rem",
                  marginTop: 0,
                }}
              >
                {col.title}
              </h4>
              <ul
                style={{
                  listStyle: "none",
                  padding: 0,
                  margin: 0,
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.75rem",
                }}
              >
                {col.links.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.href}
                      target={l.external ? "_blank" : undefined}
                      rel={l.external ? "noopener noreferrer" : undefined}
                      style={linkStyle}
                      onMouseEnter={(e) => (e.currentTarget.style.color = "#60a5fa")}
                      onMouseLeave={(e) => (e.currentTarget.style.color = "#cbd5e1")}
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Linha de Separação */}
        <div
          style={{
            height: "1px",
            background:
              "linear-gradient(90deg, transparent, rgba(59, 130, 246, 0.3), transparent)",
            margin: "2rem 0",
          }}
        />

        {/* Rodapé Final */}
        <div
          style={{
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            justifyContent: "space-between",
            alignItems: isMobile ? "flex-start" : "center",
            gap: isMobile ? "1.5rem" : "1rem",
            paddingTop: "1rem",
          }}
        >
          <p
            style={{
              fontSize: "0.9rem",
              color: "#94a3b8",
              margin: 0,
            }}
          >
            © {new Date().getFullYear()} Moveltrack Sistemas. Todos os direitos reservados.
          </p>

          <div
            style={{
              display: "flex",
              gap: isMobile ? "1.5rem" : "2rem",
              flexWrap: "wrap",
            }}
          >
            <a
              href="/privacy-policy.html"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "#94a3b8", textDecoration: "none", fontSize: "0.9rem" }}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#60a5fa")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#94a3b8")}
            >
              Política de Privacidade
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
