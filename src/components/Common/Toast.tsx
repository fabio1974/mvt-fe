import { useEffect, useState } from "react";

interface ToastProps {
  message: string;
  type?: "success" | "error" | "warning" | "info";
  duration?: number;
  onClose: () => void;
}

export default function Toast({
  message,
  type = "info",
  duration,
  onClose,
}: ToastProps) {
  const [visible, setVisible] = useState(true);

  // Calcula duração baseada no tamanho da mensagem
  // Mensagens mais longas ficam visíveis por mais tempo
  const calculatedDuration = duration || Math.max(5000, message.length * 50);

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      setTimeout(onClose, 300); // Wait for animation to finish
    }, calculatedDuration);

    return () => clearTimeout(timer);
  }, [calculatedDuration, onClose]);

  const colors = {
    // Fundos com texto branco >= 4.5:1 (os anteriores iam de 2.2:1 a 3.8:1).
    success: { bg: "#047857", border: "#065f46" },
    error: { bg: "#b91c1c", border: "#991b1b" },
    warning: { bg: "#b45309", border: "#92400e" },
    info: { bg: "#0369a1", border: "#075985" },
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 24,
        right: 24,
        zIndex: 9999,
        background: colors[type].bg,
        color: "#fff",
        padding: "16px 24px",
        borderRadius: 12,
        boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
        border: `2px solid ${colors[type].border}`,
        minWidth: 300,
        maxWidth: 500,
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(-20px)",
        transition: "opacity 0.3s ease, transform 0.3s ease",
        fontWeight: 500,
        fontSize: "0.95rem",
        display: "flex",
        alignItems: "center",
        gap: 12,
      }}
    >
      <span style={{ fontSize: "1.2rem" }}>
        {type === "success" && "✓"}
        {type === "error" && "✕"}
        {type === "warning" && "⚠"}
        {type === "info" && "ℹ"}
      </span>
      <span>{message}</span>
    </div>
  );
}
