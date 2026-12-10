import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import BrandName from "../Brand/BrandName";
import { Zap, Clock, MapPin, X, Car, Package, QrCode } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import deliveryHeroImage from "../../assets/hero-delivery.jpg";
import rideHeroImage from "../../assets/hero-ride.jpg";
import type { LandingMode } from "./landingMode";

// Tipos de usuário para o wizard
type UserTypeOption = {
  value: string;
  label: string;
  description: string;
  icon: string;
};

const getUserTypeOptions = (mode: LandingMode): UserTypeOption[] => [
  {
    value: "CUSTOMER",
    label: "Cliente Pessoa Física",
    description:
      mode === "corridas"
        ? "Quero pedir corridas e entregas para uso pessoal"
        : "Quero solicitar entregas para uso pessoal",
    icon: "👤",
  },
  {
    value: "COURIER",
    label: "Motorista / Entregador",
    description: "Faço entregas ou levo passageiros, de moto ou de carro",
    icon: "🏍️",
  },
];

type HeroStat = { icon: LucideIcon; value: string; label: string };

type HeroContent = {
  image: string;
  /** Enquadramento da foto no cartão do celular (zoom e foco no veículo) */
  mobileImageSize: string;
  mobileImagePosition: string;
  badgeIcon: LucideIcon;
  badge: string;
  /** Título em 3 linhas: antes do destaque / destaque em degradê / depois do destaque / última linha */
  titleBefore: string;
  titleHighlight: string;
  titleAfter: string;
  titleLast: string;
  paragraphBefore: string;
  paragraphAfter: string;
  primaryCta: string;
  stats: HeroStat[];
};

const HERO_CONTENT: Record<LandingMode, HeroContent> = {
  corridas: {
    image: rideHeroImage,
    mobileImageSize: "190%",
    mobileImagePosition: "74% 64%",
    badgeIcon: Car,
    badge: "Corridas de carro ou moto",
    titleBefore: "Mobilidade que",
    titleHighlight: "aproxima",
    titleAfter: "você",
    titleLast: "do destino",
    paragraphBefore: "Peça sua corrida pelo",
    paragraphAfter:
      "e um motorista da sua cidade vai até você. De carro ou de moto, com o trajeto acompanhado no mapa do início ao fim.",
    primaryCta: "Pedir Corrida",
    stats: [
      { icon: Clock, value: "Minutos", label: "Motorista até você" },
      { icon: Zap, value: "24/7", label: "Disponível" },
      { icon: QrCode, value: "Pix", label: "Pagamento pelo app" },
    ],
  },
  entregas: {
    image: deliveryHeroImage,
    mobileImageSize: "cover",
    mobileImagePosition: "center",
    badgeIcon: Zap,
    badge: "Entrega em até 10 minutos",
    titleBefore: "Velocidade que",
    titleHighlight: "transforma",
    titleAfter: "sua",
    titleLast: "entrega",
    paragraphBefore: "Conectamos você ao destino com a velocidade e segurança que só o",
    paragraphAfter: "oferece. Entregas rápidas via moto em toda a cidade.",
    primaryCta: "Solicitar Entrega",
    stats: [
      { icon: Clock, value: "10min", label: "Entrega média" },
      { icon: Zap, value: "24/7", label: "Disponível" },
      { icon: MapPin, value: "100%", label: "Cobertura" },
    ],
  },
};

const MODE_TABS: { value: LandingMode; label: string; icon: LucideIcon }[] = [
  { value: "corridas", label: "Corridas", icon: Car },
  { value: "entregas", label: "Entregas", icon: Package },
];

type HeroProps = {
  mode: LandingMode;
  onModeChange: (mode: LandingMode) => void;
};

const Hero = ({ mode, onModeChange }: HeroProps) => {
  const content = HERO_CONTENT[mode];
  const BadgeIcon = content.badgeIcon;
  const userTypeOptions = getUserTypeOptions(mode);
  const navigate = useNavigate();
  const [isPrimaryHovered, setIsPrimaryHovered] = useState(false);
  const [isSecondaryHovered, setIsSecondaryHovered] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  
  // Estados do modal wizard
  const [showModal, setShowModal] = useState(false);
  const [wizardStep, setWizardStep] = useState<"initial" | "selectType">("initial");
  const [selectedUserType, setSelectedUserType] = useState<string>("");
  const [modalFlow, setModalFlow] = useState<"delivery" | "partner">("delivery");

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const isMobile = windowWidth < 768;

  const styles: { [key: string]: React.CSSProperties } = {
    section: {
      position: "relative",
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      overflow: "hidden",
      color: "#ffffff",
      textAlign: "left",
    },
    background: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    backgroundLayer: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundSize: "cover",
      backgroundPosition: "center",
      filter: "brightness(1.2)",
      transition: "opacity 0.7s ease-in-out",
    },
    modeSwitch: {
      display: "inline-flex",
      gap: "0.25rem",
      padding: "0.375rem",
      marginBottom: "2rem",
      backgroundColor: "rgba(17, 24, 39, 0.6)",
      border: "1px solid rgba(255, 255, 255, 0.15)",
      borderRadius: "9999px",
      backdropFilter: "blur(10px)",
      boxShadow: "0 10px 30px rgba(0, 0, 0, 0.35)",
    },
    modeButton: {
      display: "inline-flex",
      alignItems: "center",
      gap: "0.5rem",
      padding: isMobile ? "0.625rem 1.25rem" : "0.75rem 1.75rem",
      borderRadius: "9999px",
      border: "none",
      cursor: "pointer",
      fontSize: isMobile ? "1rem" : "1.0625rem",
      fontWeight: 600,
      color: "#d1d5db",
      background: "transparent",
      transition: "background 0.3s, color 0.3s, box-shadow 0.3s",
    },
    modeButtonActive: {
      color: "#ffffff",
      background: "linear-gradient(to right, #3b82f6, #f59e0b)",
      boxShadow: "0 0 20px rgba(59, 130, 246, 0.45)",
    },
    overlay: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      background: isMobile
        ? "linear-gradient(to bottom, rgba(0, 0, 0, 0.78), rgba(0, 0, 0, 0.88))"
        : "linear-gradient(to right, rgba(0, 0, 0, 0.8) 20%, rgba(0, 0, 0, 0.3) 70%, transparent)",
    },
    mobileImage: {
      width: "100%",
      aspectRatio: "16 / 10",
      borderRadius: "1rem",
      marginBottom: "2rem",
      backgroundRepeat: "no-repeat",
      border: "1px solid rgba(255, 255, 255, 0.12)",
      boxShadow: "0 20px 40px rgba(0, 0, 0, 0.5)",
    },
    container: {
      position: "relative",
      zIndex: 10,
      padding: isMobile ? "4rem 1.5rem" : "5rem 8rem",
      maxWidth: "1400px",
      margin: "0",
      width: "100%",
    },
    content: {
      maxWidth: "48rem",
      animation: "fadeUp 1s ease-out",
    },
    badge: {
      display: "inline-flex",
      alignItems: "center",
      gap: "0.5rem",
      backgroundColor: "rgba(59, 130, 246, 0.15)",
      border: "1px solid rgba(59, 130, 246, 0.3)",
      borderRadius: "9999px",
      padding: "0.5rem 1rem",
      marginBottom: "1.5rem",
    },
    badgeText: {
      fontSize: "0.875rem",
      fontWeight: 500,
      color: "#60a5fa",
    },
    title: {
      fontSize: isMobile ? "2.5rem" : "3.5rem",
      fontWeight: "bold",
      marginBottom: "1.5rem",
      lineHeight: 1.2,
      color: "#ffffff",
      opacity: 0.95,
    },
    titleSpan: {
      background:
        "linear-gradient(to right, #3b82f6, #60a5fa, #eab308, #f97316)",
      WebkitBackgroundClip: "text",
      WebkitTextFillColor: "transparent",
    },
    paragraph: {
      fontSize: isMobile ? "1rem" : "1.125rem",
      color: "#d1d5db",
      marginBottom: "2.5rem",
      lineHeight: 1.6,
      maxWidth: "36rem",
    },
    buttonContainer: {
      display: "flex",
      flexDirection: isMobile ? "column" : "row",
      gap: "1rem",
      marginBottom: "3rem",
    },
    primaryButton: {
      background: "linear-gradient(to right, #3b82f6, #f59e0b)",
      color: "#ffffff",
      padding: "0.75rem 2rem",
      borderRadius: "0.5rem",
      fontSize: "1.125rem",
      fontWeight: 600,
      border: "none",
      cursor: "pointer",
      transition: "transform 0.2s, box-shadow 0.2s",
      textAlign: "center",
    },
    secondaryButton: {
      background: "linear-gradient(to right, #8b5cf6, #ec4899)",
      color: "#ffffff",
      padding: "0.75rem 2rem",
      borderRadius: "0.5rem",
      fontSize: "1.125rem",
      border: "none",
      cursor: "pointer",
      transition: "transform 0.2s, box-shadow 0.2s",
      textAlign: "center",
    },
    statsContainer: {
      display: "flex",
      flexDirection: isMobile ? "column" : "row",
      gap: "2rem",
      padding: "1.5rem",
      backgroundColor: "rgba(17, 24, 39, 0.5)",
      borderRadius: "0.75rem",
      backdropFilter: "blur(10px)",
      border: "1px solid rgba(255, 255, 255, 0.1)",
      maxWidth: "fit-content",
    },
    statItem: {
      display: "flex",
      alignItems: "center",
      gap: "0.75rem",
    },
    statIconContainer: {
      backgroundColor: "rgba(59, 130, 246, 0.1)",
      padding: "0.75rem",
      borderRadius: "9999px",
    },
    statTextContainer: {},
    statValue: {
      fontSize: "1.5rem",
      fontWeight: "bold",
      color: "#ffffff",
    },
    statLabel: {
      fontSize: "0.875rem",
      color: "#9ca3af",
    },
  };

  const primaryButtonStyle = {
    ...styles.primaryButton,
    transform: isPrimaryHovered ? "scale(1.05)" : "scale(1)",
    boxShadow: isPrimaryHovered ? "0 0 20px rgba(59, 130, 246, 0.5)" : "none",
  };

  const secondaryButtonStyle = {
    ...styles.secondaryButton,
    transform: isSecondaryHovered ? "scale(1.05)" : "scale(1)",
    boxShadow: isSecondaryHovered
      ? "0 0 20px rgba(139, 92, 246, 0.5)"
      : "none",
  };

  // Funções do wizard
  const openModal = (flow: "delivery" | "partner" = "delivery") => {
    setModalFlow(flow);
    setShowModal(true);
    setWizardStep("initial");
    setSelectedUserType("");
  };

  const closeModal = () => {
    setShowModal(false);
    setWizardStep("initial");
    setSelectedUserType("");
  };

  const handleAlreadyRegistered = () => {
    closeModal();
    navigate("/login");
  };

  const handleNotRegistered = () => {
    closeModal();
    if (modalFlow === "delivery") {
      navigate("/parceiro-cliente");
    } else {
      navigate("/parceiros");
    }
  };

  const handleContinueToRegister = () => {
    if (selectedUserType) {
      closeModal();
      navigate(`/login?tab=register&role=${selectedUserType}&lockRole=true`);
    }
  };

  // Modal styles
  const modalStyles: { [key: string]: React.CSSProperties } = {
    overlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0, 0, 0, 0.7)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 1000,
      padding: "1rem",
    },
    modal: {
      backgroundColor: "#ffffff",
      borderRadius: "1rem",
      maxWidth: "500px",
      width: "100%",
      maxHeight: "90vh",
      overflow: "auto",
      position: "relative",
      boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
    },
    header: {
      padding: "1.5rem",
      borderBottom: "1px solid #e5e7eb",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
    },
    title: {
      fontSize: "1.25rem",
      fontWeight: 600,
      color: "#111827",
      margin: 0,
    },
    closeButton: {
      background: "none",
      border: "none",
      cursor: "pointer",
      padding: "0.5rem",
      borderRadius: "0.5rem",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      transition: "background-color 0.2s",
    },
    body: {
      padding: "1.5rem",
    },
    question: {
      fontSize: "1.125rem",
      color: "#374151",
      marginBottom: "1.5rem",
      textAlign: "center",
    },
    buttonGroup: {
      display: "flex",
      gap: "1rem",
      justifyContent: "center",
    },
    yesButton: {
      padding: "0.875rem 2rem",
      backgroundColor: "#3b82f6",
      color: "#ffffff",
      border: "none",
      borderRadius: "0.5rem",
      fontSize: "1rem",
      fontWeight: 500,
      cursor: "pointer",
      transition: "background-color 0.2s",
      flex: 1,
      maxWidth: "200px",
    },
    noButton: {
      padding: "0.875rem 2rem",
      backgroundColor: "#f3f4f6",
      color: "#374151",
      border: "1px solid #d1d5db",
      borderRadius: "0.5rem",
      fontSize: "1rem",
      fontWeight: 500,
      cursor: "pointer",
      transition: "background-color 0.2s",
      flex: 1,
      maxWidth: "200px",
    },
    optionsList: {
      display: "flex",
      flexDirection: "column",
      gap: "0.75rem",
    },
    optionButton: {
      display: "flex",
      alignItems: "center",
      gap: "1rem",
      padding: "1rem",
      backgroundColor: "#f9fafb",
      border: "2px solid #e5e7eb",
      borderRadius: "0.75rem",
      cursor: "pointer",
      transition: "all 0.2s",
      textAlign: "left",
    },
    optionButtonSelected: {
      backgroundColor: "#eff6ff",
      borderColor: "#3b82f6",
    },
    optionIcon: {
      fontSize: "1.75rem",
      width: "48px",
      height: "48px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#ffffff",
      borderRadius: "0.5rem",
      boxShadow: "0 1px 3px rgba(0, 0, 0, 0.1)",
    },
    optionContent: {
      flex: 1,
    },
    optionLabel: {
      fontSize: "1rem",
      fontWeight: 600,
      color: "#111827",
      marginBottom: "0.25rem",
    },
    optionDescription: {
      fontSize: "0.875rem",
      color: "#6b7280",
    },
    continueButton: {
      marginTop: "1.5rem",
      width: "100%",
      padding: "0.875rem",
      backgroundColor: "#3b82f6",
      color: "#ffffff",
      border: "none",
      borderRadius: "0.5rem",
      fontSize: "1rem",
      fontWeight: 600,
      cursor: "pointer",
      transition: "background-color 0.2s",
    },
    continueButtonDisabled: {
      backgroundColor: "#9ca3af",
      cursor: "not-allowed",
    },
    backButton: {
      marginTop: "0.75rem",
      width: "100%",
      padding: "0.75rem",
      backgroundColor: "transparent",
      color: "#6b7280",
      border: "none",
      borderRadius: "0.5rem",
      fontSize: "0.875rem",
      fontWeight: 500,
      cursor: "pointer",
      transition: "color 0.2s",
    },
  };

  return (
    <section style={styles.section}>
      <div style={styles.background}>
        {(Object.keys(HERO_CONTENT) as LandingMode[]).map((m) => (
          <div
            key={m}
            aria-hidden="true"
            style={{
              ...styles.backgroundLayer,
              backgroundImage: `url(${HERO_CONTENT[m].image})`,
              opacity: m === mode ? 1 : 0,
            }}
          />
        ))}
        <div style={styles.overlay} />
      </div>

      <div style={styles.container}>
        <div style={styles.content}>
          <div role="tablist" aria-label="Escolha o serviço" style={styles.modeSwitch}>
            {MODE_TABS.map((tab) => {
              const active = tab.value === mode;
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  style={{ ...styles.modeButton, ...(active ? styles.modeButtonActive : {}) }}
                  onClick={() => onModeChange(tab.value)}
                >
                  <TabIcon width={18} height={18} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div key={mode} style={{ animation: "fadeIn 0.5s ease-out" }}>
            <div style={styles.badge}>
              <BadgeIcon width={16} height={16} color="#60a5fa" />
              <span style={styles.badgeText}>{content.badge}</span>
            </div>

            <h1 style={styles.title}>
              {content.titleBefore} <br />
              <span style={styles.titleSpan}>{content.titleHighlight}</span> {content.titleAfter} <br />
              {content.titleLast}
            </h1>

            <p style={styles.paragraph}>
              {content.paragraphBefore} <BrandName onDark /> {content.paragraphAfter}
            </p>

            {isMobile && (
              <div
                role="img"
                aria-label={mode === "corridas" ? "Carro com adesivo Zapi10 Mobilidade" : "Entregador Zapi10"}
                style={{
                  ...styles.mobileImage,
                  backgroundImage: `url(${content.image})`,
                  backgroundSize: content.mobileImageSize,
                  backgroundPosition: content.mobileImagePosition,
                }}
              />
            )}

            <div style={styles.buttonContainer}>
              <button
                style={primaryButtonStyle}
                onMouseEnter={() => setIsPrimaryHovered(true)}
                onMouseLeave={() => setIsPrimaryHovered(false)}
                onClick={() => openModal("delivery")}
              >
                {content.primaryCta}
              </button>
              <button
                style={secondaryButtonStyle}
                onMouseEnter={() => setIsSecondaryHovered(true)}
                onMouseLeave={() => setIsSecondaryHovered(false)}
                onClick={() => window.open("/apresentacao-gerentes.html", "_blank")}
              >
                Seja um Parceiro
              </button>
            </div>

            <div style={styles.statsContainer}>
              {content.stats.map((stat) => {
                const StatIcon = stat.icon;
                return (
                  <div key={stat.label} style={styles.statItem}>
                    <div style={styles.statIconContainer}>
                      <StatIcon width={24} height={24} color="#60a5fa" />
                    </div>
                    <div style={styles.statTextContainer}>
                      <div style={styles.statValue}>{stat.value}</div>
                      <div style={styles.statLabel}>{stat.label}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Modal Wizard */}
      {showModal && (
        <div style={modalStyles.overlay} onClick={closeModal}>
          <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={modalStyles.header}>
              <h2 style={modalStyles.title}>
                {wizardStep === "initial" ? (
                  <>Bem-vindo ao <BrandName />!</>
                ) : (
                  "Qual é o seu perfil?"
                )}
              </h2>
              <button
                style={modalStyles.closeButton}
                onClick={closeModal}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f3f4f6")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
              >
                <X size={20} color="#6b7280" />
              </button>
            </div>

            <div style={modalStyles.body}>
              {wizardStep === "initial" ? (
                <>
                  <p style={modalStyles.question}>Você já possui uma conta cadastrada?</p>
                  <div style={modalStyles.buttonGroup}>
                    <button
                      style={modalStyles.yesButton}
                      onClick={handleAlreadyRegistered}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#2563eb")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#3b82f6")}
                    >
                      Sim, já tenho conta
                    </button>
                    <button
                      style={modalStyles.noButton}
                      onClick={handleNotRegistered}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#e5e7eb")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "#f3f4f6")}
                    >
                      Não, quero me cadastrar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p style={modalStyles.question}>Selecione a opção que melhor descreve você:</p>
                  <div style={modalStyles.optionsList}>
                    {userTypeOptions.map((option) => (
                      <button
                        key={option.value}
                        style={{
                          ...modalStyles.optionButton,
                          ...(selectedUserType === option.value ? modalStyles.optionButtonSelected : {}),
                        }}
                        onClick={() => setSelectedUserType(option.value)}
                      >
                        <div style={modalStyles.optionIcon}>{option.icon}</div>
                        <div style={modalStyles.optionContent}>
                          <div style={modalStyles.optionLabel}>{option.label}</div>
                          <div style={modalStyles.optionDescription}>{option.description}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                  <button
                    style={{
                      ...modalStyles.continueButton,
                      ...(selectedUserType ? {} : modalStyles.continueButtonDisabled),
                    }}
                    onClick={handleContinueToRegister}
                    disabled={!selectedUserType}
                    onMouseEnter={(e) => {
                      if (selectedUserType) e.currentTarget.style.backgroundColor = "#2563eb";
                    }}
                    onMouseLeave={(e) => {
                      if (selectedUserType) e.currentTarget.style.backgroundColor = "#3b82f6";
                    }}
                  >
                    Continuar
                  </button>
                  <button
                    style={modalStyles.backButton}
                    onClick={() => setWizardStep("initial")}
                    onMouseEnter={(e) => (e.currentTarget.style.color = "#374151")}
                    onMouseLeave={(e) => (e.currentTarget.style.color = "#6b7280")}
                  >
                    ← Voltar
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default Hero;
