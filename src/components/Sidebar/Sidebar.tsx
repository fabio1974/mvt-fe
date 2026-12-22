import { useNavigate, useLocation } from "react-router-dom";
import React, { useState, useEffect } from "react";
import { getUserRole, getUserId } from "../../utils/auth";
import { api } from "../../services/api";
import { useNewOrderAlert } from "../../hooks/useNewOrderAlert";
import LOGO_PATH, { LOGO_PATH_DARK } from "../../config/logo";
import {
  FiSettings,
  FiBriefcase,
  FiChevronDown,
  FiChevronRight,
  FiTruck,
  FiShoppingBag,
  FiPackage,
  FiDollarSign,
  FiMapPin,
  FiUsers,
  FiCreditCard,
  FiTrendingUp,
  FiHome,
  FiGrid,
  FiFileText,
  FiInbox,
  FiAlertCircle,
  FiBell,
  FiMessageSquare,
  FiSmartphone,
  FiInstagram,
  FiZap,
  FiTag,
  FiBookOpen,
  FiShoppingCart,
  FiUserPlus,
  FiPlusCircle,
  FiClock,
} from "react-icons/fi";
import "./Sidebar.css";

interface MenuItem {
  label: string;
  icon: React.ReactNode;
  path: string;
  roles?: string[];
}

interface MenuGroup {
  label: string;
  icon: React.ReactNode;
  items: MenuItem[];
  roles?: string[];
}

// Itens de menu organizados por grupos
const menuStructure: (MenuItem | MenuGroup)[] = [
  // Início - visível para todos
  {
    label: "Início",
    icon: <FiHome size={22} color="var(--sb-ic-blue)" />,
    path: "/",
  },
  // Grupo - promovido para menu principal (apenas ORGANIZER)
  {
    label: "Grupo",
    icon: <FiSettings size={22} color="var(--sb-ic-blue)" />,
    path: "/organizacao",
    roles: ["ROLE_ORGANIZER"],
  },
  // Gerente convida loja e motorista (já entram no grupo dele)
  {
    label: "Convidar",
    icon: <FiUserPlus size={22} color="var(--sb-ic-purple)" />,
    roles: ["ROLE_ORGANIZER"],
    items: [
      {
        label: "Convidar estabelecimento",
        icon: <FiUserPlus size={22} color="var(--sb-ic-green)" />,
        path: "/estabelecimentos/convidar",
        roles: ["ROLE_ORGANIZER"],
      },
      {
        label: "Convidar motorista",
        icon: <FiUserPlus size={22} color="var(--sb-ic-blue)" />,
        path: "/motoristas/convidar",
        roles: ["ROLE_ORGANIZER"],
      },
    ],
  },
  // Itens de primeiro nível (ordem alfabética)
  {
    label: "Corridas",
    icon: <FiPackage size={22} color="var(--sb-ic-blue)" />,
    path: "/deliveries",
    // ROLE_CLIENT (loja) usa o grupo "Entregas" abaixo, do painel novo.
    roles: ["ROLE_ADMIN", "ROLE_ORGANIZER", "ROLE_COURIER", "CLIENT", "ROLE_CUSTOMER", "CUSTOMER"],
  },
  // Painel da loja (só ROLE_CLIENT): pedir, acompanhar, pagar e histórico
  {
    label: "Entregas",
    icon: <FiPackage size={22} color="var(--sb-ic-blue)" />,
    roles: ["ROLE_CLIENT"],
    items: [
      {
        label: "Pedir entrega",
        icon: <FiPlusCircle size={22} color="var(--sb-ic-blue-strong)" />,
        path: "/loja/pedir-entrega",
        roles: ["ROLE_CLIENT"],
      },
      {
        label: "Minhas entregas",
        icon: <FiTruck size={22} color="var(--sb-ic-blue)" />,
        path: "/loja/entregas",
        roles: ["ROLE_CLIENT"],
      },
      {
        label: "Pagar entregas",
        icon: <FiDollarSign size={22} color="var(--sb-ic-emerald)" />,
        path: "/loja/pagar",
        roles: ["ROLE_CLIENT"],
      },
      {
        label: "Histórico de entregas",
        icon: <FiClock size={22} color="var(--sb-ic-purple)" />,
        path: "/loja/historico",
        roles: ["ROLE_CLIENT"],
      },
    ],
  },
  // Grupo Pessoas (apenas ADMIN)
  {
    label: "Pessoas",
    icon: <FiUsers size={22} color="var(--sb-ic-blue)" />,
    roles: ["ROLE_ADMIN"],
    items: [
      {
        label: "Clientes",
        icon: <FiShoppingBag size={22} color="var(--sb-ic-blue)" />,
        path: "/estabelecimentos",
        roles: ["ROLE_ADMIN"],
      },
      {
        label: "Gerentes",
        icon: <FiUsers size={22} color="var(--sb-ic-purple)" />,
        path: "/gerentes",
        roles: ["ROLE_ADMIN"],
      },
      {
        label: "Convidar gerente",
        icon: <FiUserPlus size={22} color="var(--sb-ic-purple)" />,
        path: "/gerentes/convidar",
        roles: ["ROLE_ADMIN"],
      },
      {
        label: "Convidar estabelecimento",
        icon: <FiUserPlus size={22} color="var(--sb-ic-green)" />,
        path: "/estabelecimentos/convidar",
        roles: ["ROLE_ADMIN"],
      },
      {
        label: "Convidar motorista",
        icon: <FiUserPlus size={22} color="var(--sb-ic-blue)" />,
        path: "/motoristas/convidar",
        roles: ["ROLE_ADMIN"],
      },
      {
        label: "Convidar garçom",
        icon: <FiUserPlus size={22} color="var(--sb-ic-amber)" />,
        path: "/garcons/convidar",
        roles: ["ROLE_ADMIN"],
      },
      {
        label: "Grupos",
        icon: <FiBriefcase size={22} color="var(--sb-ic-blue)" />,
        path: "/organizacao/gerenciar",
        roles: ["ROLE_ADMIN"],
      },
      {
        label: "Motoristas / Entregadores",
        icon: <FiTruck size={22} color="var(--sb-ic-blue)" />,
        path: "/motoboy",
        roles: ["ROLE_ADMIN"],
      },
    ],
  },
  {
    label: "Pedidos",
    icon: <FiShoppingBag size={22} color="var(--sb-ic-amber)" />,
    path: "/pedidos",
    roles: ["ROLE_ADMIN", "ROLE_CLIENT", "CLIENT"],
  },
  // Grupo Minha Loja (apenas CLIENT) — autogestão do estabelecimento
  {
    label: "Minha Loja",
    icon: <FiShoppingCart size={22} color="var(--sb-ic-green)" />,
    roles: ["ROLE_CLIENT", "CLIENT"],
    items: [
      {
        label: "Meu Cardápio",
        icon: <FiBookOpen size={22} color="var(--sb-ic-amber)" />,
        path: "/cardapio",
        roles: ["ROLE_CLIENT", "CLIENT"],
      },
      {
        label: "Configurar Loja",
        icon: <FiSettings size={22} color="var(--sb-ic-blue)" />,
        path: "/configurar-loja",
        roles: ["ROLE_CLIENT", "CLIENT"],
      },
      {
        label: "Convidar garçom",
        icon: <FiUserPlus size={22} color="var(--sb-ic-amber)" />,
        path: "/garcons/convidar",
        roles: ["ROLE_CLIENT", "CLIENT"],
      },
    ],
  },
  {
    label: "Caixa/Mesas",
    icon: <FiInbox size={22} color="var(--sb-ic-green)" />,
    roles: ["ROLE_CLIENT", "CLIENT"],
    items: [
      {
        label: "Caixa",
        icon: <FiInbox size={22} color="var(--sb-ic-green)" />,
        path: "/caixa",
        roles: ["ROLE_CLIENT", "CLIENT"],
      },
      {
        label: "Mesas",
        icon: <FiGrid size={22} color="var(--sb-ic-purple)" />,
        path: "/mesas",
        roles: ["ROLE_CLIENT", "CLIENT"],
      },
      {
        label: "Relatório de Caixa",
        icon: <FiFileText size={22} color="var(--sb-ic-emerald)" />,
        path: "/relatorios/caixa",
        roles: ["ROLE_CLIENT", "CLIENT"],
      },
    ],
  },
  {
    label: "Pagamentos",
    icon: <FiDollarSign size={22} color="var(--sb-ic-cyan)" />,
    path: "/pagamentos",
    roles: ["ROLE_ADMIN", "ROLE_ORGANIZER", "ROLE_COURIER", "ROLE_CLIENT", "CLIENT", "ROLE_CUSTOMER", "CUSTOMER"],
  },
  {
    label: "Balanço Financeiro",
    icon: <FiDollarSign size={22} color="var(--sb-ic-emerald)" />,
    path: "/balanco-financeiro",
    roles: ["ROLE_ORGANIZER", "ORGANIZER"],
  },
  {
    label: "Meus Ganhos",
    icon: <FiTrendingUp size={22} color="var(--sb-ic-emerald)" />,
    path: "/meus-ganhos",
    roles: ["ROLE_COURIER", "COURIER"],
  },
  {
    label: "Minha Carteira",
    icon: <FiCreditCard size={22} color="var(--sb-ic-indigo)" />,
    path: "/minha-carteira",
    roles: ["ROLE_COURIER", "COURIER"],
  },
  {
    label: "Chave PIX",
    icon: <FiZap size={22} color="var(--sb-ic-emerald)" />,
    path: "/chave-pix",
    roles: ["ROLE_COURIER", "COURIER", "ROLE_ORGANIZER", "ORGANIZER", "ROLE_CLIENT", "CLIENT"],
  },
  {
    label: "Meus Cartões",
    icon: <FiCreditCard size={22} color="var(--sb-ic-purple)" />,
    path: "/meus-cartoes",
    roles: ["ROLE_CUSTOMER", "CUSTOMER"],
  },
  {
    label: "Preferências de Pagamento",
    icon: <FiSettings size={22} color="var(--sb-ic-cyan)" />,
    path: "/preferencias-pagamento",
    roles: ["ROLE_CUSTOMER", "CUSTOMER"],
  },
  {
    label: "Processar Pagamentos",
    icon: <FiDollarSign size={22} color="var(--sb-ic-purple)" />,
    path: "/processar-pagamentos",
    roles: ["ROLE_ADMIN"],
  },
  {
    label: "Repasses",
    icon: <FiAlertCircle size={22} color="var(--sb-ic-orange)" />,
    path: "/repasses",
    roles: ["ROLE_ADMIN"],
  },
  {
    label: "Ganhos",
    icon: <FiTrendingUp size={22} color="var(--sb-ic-emerald)" />,
    path: "/ganhos",
    roles: ["ROLE_ADMIN"],
  },
  {
    label: "Zonas Especiais",
    icon: <FiMapPin size={22} color="var(--sb-ic-red)" />,
    path: "/zonas-especiais",
    roles: ["ROLE_ADMIN"],
  },
  {
    label: "Anúncios",
    icon: <FiBell size={22} color="var(--sb-ic-blue)" />,
    path: "/anuncios",
    roles: ["ROLE_ADMIN"],
  },
  {
    label: "Marketing",
    icon: <FiInstagram size={22} color="var(--sb-ic-pink)" />,
    path: "/marketing",
    roles: ["ROLE_ADMIN"],
  },
  {
    label: "Cupons",
    icon: <FiTag size={22} color="var(--sb-ic-emerald)" />,
    path: "/cupons",
    roles: ["ROLE_ADMIN"],
  },
  {
    label: "Versões Mobile",
    icon: <FiSmartphone size={22} color="var(--sb-ic-cyan)" />,
    path: "/versoes-mobile",
    roles: ["ROLE_ADMIN"],
  },
  // Fale Conosco / Suporte — visível pra todos os roles autenticados
  {
    label: "Fale Conosco",
    icon: <FiMessageSquare size={22} color="var(--sb-ic-blue)" />,
    path: "/suporte",
  },
].sort((a, b) => {
  // "Início" sempre no topo absoluto
  if (a.label === "Início") return -1;
  if (b.label === "Início") return 1;
  // "Pessoas" sempre em segundo
  if (a.label === "Pessoas") return -1;
  if (b.label === "Pessoas") return 1;
  // Resto em ordem alfabética
  return a.label.localeCompare(b.label, "pt-BR");
});

interface SidebarProps {
  collapsed: boolean;
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  isMobile?: boolean;
  visible?: boolean;
  onClose?: () => void;
}

export default function Sidebar({
  collapsed,
  setCollapsed,
  isMobile = false,
  visible = true,
  onClose,
}: SidebarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const userRole = getUserRole();
  const [tableOrdersEnabled, setTableOrdersEnabled] = useState(false);
  const { placedOrders } = useNewOrderAlert();
  const newOrderCount = placedOrders.length;

  // Buscar store profile do CLIENT para saber se módulo de mesas está ativo
  useEffect(() => {
    if (userRole === "ROLE_CLIENT" || userRole === "CLIENT") {
      const userId = getUserId();
      if (userId) {
        api.get(`/api/users/${userId}`)
          .then((res) => {
            setTableOrdersEnabled(Boolean((res.data as any)?.storeProfile?.tableOrdersEnabled));
          })
          .catch(() => {});
      }
    }
  }, [userRole]);

  // Estado para controlar grupos expandidos
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    new Set() // Todos os grupos collapsed por padrão
  );

  // Verifica se item tem permissão
  const hasPermission = (item: MenuItem | MenuGroup): boolean => {
    if (!item.roles || item.roles.length === 0) return true;
    if (!item.roles.includes(userRole || "")) return false;
    // "Mesas" só aparece se tableOrdersEnabled
    if ("path" in item && item.path === "/mesas" && !tableOrdersEnabled) return false;
    // "Caixa" só aparece se tableOrdersEnabled
    if ("path" in item && item.path === "/caixa" && !tableOrdersEnabled) return false;
    // "Relatórios" e seus subitens só aparecem se tableOrdersEnabled
    if (item.label === "Relatórios" && !tableOrdersEnabled) return false;
    if ("path" in item && item.path.startsWith("/relatorios") && !tableOrdersEnabled) return false;
    return true;
  };

  // Verifica se grupo tem pelo menos um item com permissão
  const groupHasVisibleItems = (group: MenuGroup): boolean => {
    return group.items.some((item) => hasPermission(item));
  };

  // Toggle grupo expandido
  const toggleGroup = (groupLabel: string) => {
    if (collapsed) {
      // Se sidebar está colapsado, expande ao clicar
      setCollapsed(false);
    }

    setExpandedGroups((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(groupLabel)) {
        newSet.delete(groupLabel);
      } else {
        newSet.add(groupLabel);
      }
      return newSet;
    });
  };

  // Verifica se caminho está ativo
  const isActive = (path: string): boolean => {
    return location.pathname === path;
  };

  // Renderiza item de menu
  const renderMenuItem = (item: MenuItem, isSubItem = false) => {
    if (!hasPermission(item)) return null;

    const showOrderBadge = item.path === "/pedidos" && newOrderCount > 0;

    return (
      <button
        key={item.path}
        onClick={() => {
          navigate(item.path);
          if (isMobile && onClose) onClose();
        }}
        className={`sidebar-menu-item${isSubItem ? " sidebar-sub-item" : ""}${
          isActive(item.path) ? " active" : ""
        }`}
        data-item={item.label}
      >
        {item.icon}
        {!collapsed && <span className="sidebar-menu-label">{item.label}</span>}
        {showOrderBadge && (
          <span
            className="sidebar-menu-badge"
            aria-label={`${newOrderCount} ${newOrderCount === 1 ? "pedido novo" : "pedidos novos"}`}
            title={`${newOrderCount} ${newOrderCount === 1 ? "pedido novo" : "pedidos novos"}`}
          >
            {newOrderCount}
          </span>
        )}
      </button>
    );
  };

  // Renderiza grupo de menu
  const renderMenuGroup = (group: MenuGroup) => {
    if (!hasPermission(group) || !groupHasVisibleItems(group)) return null;

    const isExpanded = expandedGroups.has(group.label);

    return (
      <div key={group.label} className="sidebar-menu-group">
        <button
          onClick={() => toggleGroup(group.label)}
          className="sidebar-menu-item sidebar-group-header"
        >
          {group.icon}
          {!collapsed && (
            <>
              <span className="sidebar-menu-label">{group.label}</span>
              {isExpanded ? (
                <FiChevronDown className="sidebar-group-chevron" />
              ) : (
                <FiChevronRight className="sidebar-group-chevron" />
              )}
            </>
          )}
        </button>
        {isExpanded && !collapsed && (
          <div className="sidebar-sub-items">
            {group.items.map((item) => renderMenuItem(item, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Overlay para mobile */}
      {isMobile && visible && (
        <div
          className={`sidebar-overlay ${visible ? "visible" : ""}`}
          onClick={onClose}
        />
      )}

      <aside
        className={`sidebar${collapsed ? " collapsed" : ""}${
          isMobile && visible ? " mobile-visible" : ""
        }`}
      >
        <div className="sidebar-header">
          <img src={LOGO_PATH} alt="Logo" className="sidebar-logo sidebar-logo--on-light" />
          <img src={LOGO_PATH_DARK} alt="" aria-hidden="true" className="sidebar-logo sidebar-logo--on-dark" />
        </div>
        <nav className="sidebar-nav">
          {menuStructure.map((item) => {
            if ("items" in item) {
              // É um grupo
              return renderMenuGroup(item);
            } else {
              // É um item simples
              return renderMenuItem(item);
            }
          })}
        </nav>
        <div className={`sidebar-footer${collapsed ? " collapsed" : ""}`}>
          <span
            className="sidebar-close-btn"
            title="Fechar menu"
            onClick={() => {
              setCollapsed(!collapsed);
            }}
          >
            {collapsed ? (
              <svg
                width="32"
                height="32"
                viewBox="0 0 32 32"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M12 8L20 16L12 24"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg
                width="32"
                height="32"
                viewBox="0 0 32 32"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M20 8L12 16L20 24"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </span>
        </div>
      </aside>
    </>
  );
}
