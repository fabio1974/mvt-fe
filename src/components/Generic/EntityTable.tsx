import { useState, useEffect, useCallback, useRef } from "react";
import { FiEye, FiEdit, FiTrash2, FiColumns } from "react-icons/fi";
import { api } from "../../services/api";
import { useMetadata } from "../../hooks/useMetadata";
import type { EntityMetadata, FieldMetadata } from "../../types/metadata";
import EntityFilters from "./EntityFilters";
import { applyAutoMask } from "../../utils/masks";
import { translateLabel } from "../../utils/labelTranslations";
import "./EntityTable.css";

interface Pageable {
  pageNumber: number;
  pageSize: number;
  sort: {
    empty: boolean;
    sorted: boolean;
    unsorted: boolean;
  };
  offset: number;
  paged: boolean;
  unpaged: boolean;
}

interface EntityResponse<T> {
  content: T[];
  pageable: Pageable;
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
  sort: {
    empty: boolean;
    sorted: boolean;
    unsorted: boolean;
  };
  first: boolean;
  last: boolean;
  numberOfElements: number;
  empty: boolean;
}

interface EntityTableProps {
  entityName: string;
  apiEndpoint?: string; // Opcional - usa o endpoint do metadata se não fornecido
  onView?: (id: number) => void;
  onEdit?: (id: number) => void;
  onDelete?: (id: number) => void;
  showActions?: boolean;
  customRenderers?: {
    [fieldName: string]: (value: any, row: any) => React.ReactNode;
  };
  customActions?: (row: any) => React.ReactNode; // Ações customizadas adicionais
  hideHeader?: boolean; // Opcional - esconde o header quando usado dentro do EntityCRUD
  initialFilters?: Record<string, string>; // Filtros iniciais a serem aplicados
  noWrapper?: boolean; // Opcional - remove o container entity-table-page
  hideFilters?: boolean; // Opcional - esconde apenas os filtros (mantém header)
  hideFields?: string[]; // Opcional - array de nomes de campos a serem escondidos
  hideFilterFields?: string[]; // Opcional - filtros a esconder (sem esconder a coluna)
  showFields?: string[]; // Opcional - array de nomes de campos a serem forçadamente exibidos (mesmo com visible:false)
  canDelete?: (row: any) => boolean; // Opcional - função que determina se uma linha pode ser deletada
  canEdit?: (row: any) => boolean; // Opcional - função que determina se uma linha pode ser editada
  excludeFilterOptions?: Record<string, string[]>; // Opcional - exclui opções de filtros select
  multiSelectFilters?: string[]; // Opcional - filtros select que usam multi-seleção com checkboxes
  hideIdColumn?: boolean; // Opcional - oculta a coluna "Número" (id) da tabela
  defaultHiddenColumns?: string[]; // Opcional - colunas escondidas por padrão na 1ª visita (depois localStorage manda)
  refreshSignal?: number; // Opcional - quando muda, re-busca os dados em background (refresh suave, sem flash de loading)
  editIcon?: React.ReactNode; // Opcional - ícone customizado da ação de editar (default: FiEdit). Ex.: lupa para "ver"
  editTitle?: string; // Opcional - tooltip da ação de editar (default: "Editar")
}

const EntityTable: React.FC<EntityTableProps> = ({
  entityName,
  apiEndpoint,
  onView,
  onEdit,
  onDelete,
  showActions = true,
  customRenderers = {},
  customActions,
  hideHeader = false,
  canDelete,
  canEdit,
  initialFilters = {},
  noWrapper = false,
  hideFilters = false,
  hideFields = [],
  hideFilterFields = [],
  showFields = [],
  excludeFilterOptions = {},
  multiSelectFilters = [],
  hideIdColumn = false,
  defaultHiddenColumns,
  refreshSignal,
  editIcon,
  editTitle,
}) => {
  const {
    getEntityMetadata,
    isLoading: metadataLoading,
    metadata: globalMetadata,
  } = useMetadata();
  const [metadata, setMetadata] = useState<EntityMetadata | null>(null);
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [itemsPerPage, setItemsPerPage] = useState(5);
  const [filters, setFilters] =
    useState<Record<string, string>>(initialFilters);
  const filtersRef = useRef<Record<string, string>>(initialFilters);
  // Filtros efetivamente enviados à API (após debounce)
  const [appliedFilters, setAppliedFilters] =
    useState<Record<string, string>>(initialFilters);
  const appliedFiltersRef = useRef<Record<string, string>>(initialFilters);
  const [filterClearKey, setFilterClearKey] = useState(0);
  const debounceRef = useRef<number | null>(null);
  // Sort: clicar no header de uma coluna sortable cicla asc → desc → unset
  const [sortBy, setSortBy] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc' | null>(null);
  const handleHeaderSort = (fieldName: string) => {
    if (sortBy !== fieldName) {
      setSortBy(fieldName);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortBy(null);
      setSortDir(null);
    }
    setCurrentPage(1);
  };

  // Colunas escondidas pelo usuário — persistidas por entidade no localStorage.
  // Independente de hideFields (que é do dev): aqui é preferência do usuário.
  const colStorageKey = `entity_hidden_cols::${entityName}`;
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(`entity_hidden_cols::${entityName}`);
      // Já customizou antes → respeita a escolha salva (mesmo que seja "nada escondido", "[]").
      if (raw != null) return new Set<string>(JSON.parse(raw));
      // 1ª visita → semeia com o default fornecido (ex.: estabelecimento esconde Estabelecimento/Mesa/...).
      return new Set<string>(defaultHiddenColumns ?? []);
    } catch {
      return new Set<string>(defaultHiddenColumns ?? []);
    }
  });
  const [showColMenu, setShowColMenu] = useState(false);
  const colMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(colStorageKey, JSON.stringify([...hiddenCols]));
    } catch {
      /* quota/private mode — ignora */
    }
  }, [hiddenCols, colStorageKey]);

  // Fecha o menu de colunas ao clicar fora
  useEffect(() => {
    if (!showColMenu) return;
    const onDocClick = (e: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setShowColMenu(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [showColMenu]);

  const toggleCol = (name: string) =>
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  // Carrega metadata do contexto
  useEffect(() => {
    if (!metadataLoading) {
      const entityMetadata = getEntityMetadata(entityName);
      if (entityMetadata) {

        // Garante que filters seja um array mesmo quando backend envia null
        const normalizedMetadata = {
          ...entityMetadata,
          filters: entityMetadata.filters || [],
        };

        setMetadata(normalizedMetadata);
        setItemsPerPage(normalizedMetadata.pagination?.defaultPageSize || 10);
      } else {
        const errorMsg = `Metadata não encontrada para entidade: ${entityName}`;
        setError(errorMsg);
        console.error("❌ Metadata não encontrada:", entityName);
        console.error(
          "❌ Entidades disponíveis:",
          Array.from(globalMetadata.keys())
        );
      }
    }
  }, [entityName, metadataLoading, getEntityMetadata, globalMetadata]);

  // Busca dados
  const fetchData = useCallback(
    async (filterValues: Record<string, string>, opts?: { silent?: boolean }) => {
      if (!metadata) return;

      // silent: refresh em background (polling) — não pisca o spinner nem mostra erro;
      // mantém os dados atuais na tela até a nova resposta chegar.
      const silent = opts?.silent ?? false;
      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        // Usa endpoint do metadata se disponível, senão usa o prop, senão gera erro
        let endpoint = metadata.endpoint || apiEndpoint;

        if (!endpoint) {
          throw new Error(
            `Nenhum endpoint configurado para a entidade ${entityName}`
          );
        }

        // Garante que o endpoint começa com /
        if (!endpoint.startsWith("/")) {
          endpoint = `/${endpoint}`;
        }

        const params = new URLSearchParams({
          page: String(currentPage - 1), // Spring usa 0-based
          size: String(itemsPerPage),
          ...Object.entries(filterValues).reduce((acc, [key, value]) => {
            if (value) acc[key] = value;
            return acc;
          }, {} as Record<string, string>),
        });
        if (sortBy && sortDir) {
          params.append('sort', `${sortBy},${sortDir}`);
        }

        const response = await api.get(`${endpoint}?${params}`);
        const responseData = response.data as any[] | EntityResponse<any>;

        // Suporta array direto ou estrutura paginada
        if (Array.isArray(responseData)) {
          // Endpoint sem paginação (ex.: /api/coupons devolve array): pagina no cliente,
          // senão a tabela mostrava todas as linhas em toda página e ignorava o tamanho.
          const start = (currentPage - 1) * itemsPerPage;
          setData(responseData.slice(start, start + itemsPerPage));
          setTotalPages(Math.ceil(responseData.length / itemsPerPage));
          setTotalElements(responseData.length);
        } else {
          setData(responseData.content || []);
          setTotalPages(responseData.totalPages || 1);
          setTotalElements(responseData.totalElements || 0);
        }
        if (silent) setError(null); // refresh suave deu certo → limpa erro anterior, se houver
      } catch (err) {
        if (!silent) setError("Erro ao carregar dados. Tente novamente.");
        console.error("Erro ao buscar dados:", err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [metadata, currentPage, itemsPerPage, apiEndpoint, sortBy, sortDir]
  );

  // Referência sempre atual do fetchData pro refresh externo (evita closure stale
  // sem precisar re-disparar o efeito a cada mudança de página/sort).
  const fetchDataRef = useRef(fetchData);
  useEffect(() => {
    fetchDataRef.current = fetchData;
  }, [fetchData]);

  // UMA requisição por mudança: os campos (filters) atualizam na hora, mas a API só vê
  // appliedFilters, que muda após o debounce (300ms). Antes o efeito disparava com `filters`
  // e o debounce disparava de novo — 2 requisições idênticas a cada mudança de filtro.
  useEffect(() => {
    if (metadata) {
      fetchData(appliedFilters);
    }
  }, [metadata, fetchData, appliedFilters]);

  // Refresh SUAVE disparado de fora (polling de pedidos): re-busca em background sem
  // remontar a tabela — sem o flash de "Carregando...", preservando filtros, paginação
  // e scroll. Ignora o valor inicial (o fetch de mount já roda no efeito acima).
  const firstRefreshSignal = useRef(true);
  useEffect(() => {
    if (refreshSignal === undefined) return;
    if (firstRefreshSignal.current) {
      firstRefreshSignal.current = false;
      return;
    }
    fetchDataRef.current(appliedFiltersRef.current, { silent: true });
  }, [refreshSignal]);

  // Cancela debounce pendente ao desmontar
  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
  }, []);

  const applyFilters = useCallback((next: Record<string, string>) => {
    appliedFiltersRef.current = next;
    // Mesmo tick (batch do React 18): página 1 + filtros novos → um único fetch
    setCurrentPage(1);
    setAppliedFilters(next);
  }, []);

  const handleFilterChange = useCallback(
    (field: string, value: string) => {
      const newFilters = { ...filtersRef.current, [field]: value };
      setFilters(newFilters);
      filtersRef.current = newFilters;

      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        applyFilters(newFilters);
      }, 300);
    },
    [applyFilters]
  );

  const clearFilters = useCallback(() => {
    // Restaura os initialFilters (ex: status=PENDING,PAID) em vez de limpar tudo
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const resetFilters: Record<string, string> = { ...initialFilters };
    setFilters(resetFilters);
    filtersRef.current = resetFilters;
    setFilterClearKey(k => k + 1); // Força re-mount dos componentes de filtro (typeahead, etc)
    applyFilters(resetFilters);
  }, [applyFilters, initialFilters]);

  const getFieldValue = (row: any, field: FieldMetadata): any => {
    const fieldPath = field.name.split(".");
    let value = row;
    for (const key of fieldPath) {
      value = value?.[key];
      if (value === undefined || value === null) break;
    }

    // 📱 Concatena automaticamente DDD + Telefone quando ambos existirem
    // Detecta campos phone/telefone e busca por DDD correspondente
    const fieldNameLower = field.name.toLowerCase();
    const isPhoneNumber = fieldNameLower.includes('phone') || fieldNameLower.includes('telefone');
    const isNotDDD = !fieldNameLower.includes('ddd');
    
    if (isPhoneNumber && isNotDDD && value) {
      // Procura por campo DDD correspondente
      // Padrões: phoneDdd, phone_ddd, ddd, telefone_ddd, etc
      const possibleDddFields = [
        field.name.replace(/phone|telefone/gi, '') + 'Ddd',
        field.name.replace(/phone|telefone/gi, '') + 'ddd',
        field.name + 'Ddd',
        field.name + 'ddd',
        'phoneDdd',
        'ddd',
        'phone_ddd',
        'telefoneDdd',
        'telefone_ddd'
      ];

      for (const dddFieldName of possibleDddFields) {
        const dddValue = row[dddFieldName];
        if (dddValue) {
          // Remove caracteres não numéricos do DDD e telefone
          const cleanDdd = String(dddValue).replace(/\D/g, '');
          const cleanPhone = String(value).replace(/\D/g, '');
          
          if (cleanDdd && cleanPhone) {
            // Retorna telefone completo formatado: (85) 99999-9999
            const fullPhone = cleanDdd + cleanPhone;
            return fullPhone;
          }
        }
      }
    }

    return value;
  };

  const formatValue = (value: any, field: FieldMetadata): string => {

    // Para campos boolean, trata undefined/null como false
    if (field.type?.toLowerCase() === "boolean") {
      if (value === null || value === undefined) {
        return "Não";
      }
    }

    if (value === null || value === undefined) return "-";

    // Se o valor é um array (ex: payments), exibe o último item relevante
    if (Array.isArray(value)) {
      if (value.length === 0) return "-";
      // Para payments: mostra status + valor do último pagamento
      const last = value[value.length - 1];
      if (last && typeof last === "object") {
        const statusMap: Record<string, string> = {
          PAID: "Pago",
          PENDING: "Pendente",
          EXPIRED: "Expirado",
          CANCELLED: "Cancelado",
          FAILED: "Falhou",
          PROCESSING: "Processando",
          REFUNDED: "Estornado",
        };
        const status = last.status ? (statusMap[last.status] || last.status) : "";
        const amount = last.amount != null
          ? ` R$ ${Number(last.amount).toFixed(2).replace(".", ",")}`
          : "";
        return status + amount || `${value.length} item(s)`;
      }
      return `${value.length} item(s)`;
    }

    // Se o valor é um objeto (relacionamento), tenta extrair o campo apropriado
    if (typeof value === "object" && !Array.isArray(value)) {
      // Se o field tem relationship com labelField definido, usa ele
      if (field.relationship?.labelField) {
        const displayValue = value[field.relationship.labelField];
        if (displayValue) return String(displayValue);
      }

      // Fallback: tenta campos comuns de display em ordem de prioridade
      const displayValue =
        value.name ||
        value.title ||
        value.label ||
        value.displayName ||
        value.username ||
        value.email;
      if (displayValue) return String(displayValue);

      // Último fallback para ID
      return value.id ? `ID: ${value.id}` : String(value);
    }

    // Detecção automática de datas ISO (independente do tipo declarado no metadata)
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
      const d = new Date(value);
      if (!isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, "0");
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const yyyy = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, "0");
        const min = String(d.getMinutes()).padStart(2, "0");
        return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
      }
    }

    if (!field.type) return String(value);

    // ✅ PRIORIDADE 1: Se o campo tem options (enum/select), traduz SEMPRE
    // Independente do tipo declarado, se tem options, é um enum/select
    if (field.options && field.options.length > 0) {
      const option = field.options.find((opt) => opt.value === String(value));
      if (option) {
        // Aplica tradução customizada se houver (ex: "Concluída" -> "Pago" para payments)
        return translateLabel(option.label);
      }
      // Se não encontrou a opção, retorna o valor original
      return String(value);
    }

    // PRIORIDADE 2: Aplica máscaras para CPF, telefone, CEP, CNPJ
    const maskedValue = applyAutoMask(String(value), field.name);
    if (maskedValue !== String(value)) {
      return maskedValue;
    }

    // PRIORIDADE 3: Formatação por tipo
    switch (field.type.toLowerCase()) {
      case "enum":
      case "select":
        // Já tratado acima com options
        return String(value);
      case "date":
      case "datetime": {
        const d = new Date(value);
        if (isNaN(d.getTime())) return String(value);
        const dd = String(d.getDate()).padStart(2, "0");
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const yyyy = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, "0");
        const min = String(d.getMinutes()).padStart(2, "0");
        return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
      }
      case "boolean":
        // Converte string para boolean se necessário
        if (typeof value === "string") {
          const lowerValue = value.toLowerCase();
          return lowerValue === "true" ||
            lowerValue === "1" ||
            lowerValue === "sim"
            ? "Sim"
            : "Não";
        }
        return value ? "Sim" : "Não";
      case "double":
        return typeof value === "number" ? value.toFixed(2) : String(value);
      default:
        return String(value);
    }
  };

  const getAlignment = (align?: string): "left" | "center" | "right" => {
    if (!align) return "left";
    return align.toLowerCase() as "left" | "center" | "right";
  };

  // Loading do metadata global
  if (metadataLoading) {
    return (
      <div className="entity-table-loading">
        <div className="loading-spinner"></div>
        <p>Carregando configurações do sistema...</p>
      </div>
    );
  }

  // Metadata não encontrada
  if (!metadata) {
    return (
      <div className="entity-table-loading">
        <div className="loading-spinner"></div>
        <p>Carregando configuração da entidade...</p>
      </div>
    );
  }

  // Valida se metadata tem a estrutura correta
  // Usa tableFields se disponível (novo formato), senão usa fields (formato antigo)
  const fieldsSource =
    metadata.tableFields &&
    Array.isArray(metadata.tableFields) &&
    metadata.tableFields.length > 0
      ? metadata.tableFields
      : metadata.fields;

  if (!fieldsSource || !Array.isArray(fieldsSource)) {
    return (
      <div className="entity-table-error">
        Erro: Metadata inválida para entidade {entityName}. Estrutura esperada
        não encontrada.
        <pre>{JSON.stringify(metadata, null, 2)}</pre>
      </div>
    );
  }

  // Adiciona campos ausentes do metadata que estão em showFields
  const fieldsWithForcedVisible = [...fieldsSource];
  showFields.forEach((fieldName) => {
    const existsInMetadata = fieldsSource.some((f) => f.name === fieldName);
    if (!existsInMetadata) {
      // Cria um campo básico para exibição
      fieldsWithForcedVisible.push({
        name: fieldName,
        type: "string",
        label: fieldName,
        visible: true,
        align: "left",
        sortable: false,
        searchable: false,
      });
    }
  });

  // Colunas candidatas: (visible=true OU está em showFields) E não está em hideFields.
  // `candidateFields` = tudo que PODE aparecer (alimenta o seletor de colunas).
  const candidateFields = (fieldsWithForcedVisible.filter((f) =>
    f.visible || showFields.includes(f.name)
  ) || []).filter((f) => !hideFields.includes(f.name));
  // `visibleFields` = candidatas menos as que o usuário escondeu (localStorage).
  const visibleFields = candidateFields.filter((f) => !hiddenCols.has(f.name));

  // Determina se deve mostrar coluna ID (todas entidades exceto 'user' ou se prop hideIdColumn=true)
  const showIdColumn = !hideIdColumn && entityName.toLowerCase() !== "user";

  // Função para formatar ID com zeros à esquerda (8 dígitos)
  const formatId = (id: number | string): string => {
    const idStr = String(id);
    return idStr.padStart(8, '0');
  };

  const tableContent = (
    <>
      {!hideHeader && (
        <div className="entity-table-header">
          <h1>{metadata.label || entityName}</h1>
          <p>
            Visualize e gerencie todos os{" "}
            {(metadata.label || entityName).toLowerCase()} da plataforma
          </p>
        </div>
      )}

      {!hideFilters && metadata.filters && metadata.filters.length > 0 && (
        <EntityFilters
          key={filterClearKey}
          filters={metadata.filters.filter((f) => !hideFields.includes(f.field) && !hideFields.includes(f.name) && !hideFilterFields.includes(f.name))}
          values={filters}
          onChange={handleFilterChange}
          onClear={clearFilters}
          excludeOptions={excludeFilterOptions}
          multiSelectFilters={multiSelectFilters}
        />
      )}

      {loading ? (
        <div className="entity-table-loading">
          <div className="loading-spinner"></div>
          <p>Carregando...</p>
        </div>
      ) : error ? (
        <div className="entity-table-error">{error}</div>
      ) : (
        <div className="entity-table-container">
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              padding: "0 2px 8px",
            }}
          >
            <div ref={colMenuRef} style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => setShowColMenu((s) => !s)}
                title="Mostrar/esconder colunas"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 12px",
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--card-bg)",
                  color: "var(--text-label)",
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                <FiColumns />
                Colunas
                {hiddenCols.size > 0 && (
                  <span style={{ color: "#1d4ed8", fontWeight: 600 }}>
                    {" "}
                    ({visibleFields.length}/{candidateFields.length})
                  </span>
                )}
              </button>
              {showColMenu && (
                <div
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "100%",
                    marginTop: 4,
                    zIndex: 50,
                    background: "var(--card-bg)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                    boxShadow: "0 8px 24px rgba(0,0,0,.12)",
                    padding: 8,
                    maxHeight: 360,
                    overflowY: "auto",
                    minWidth: 240,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "4px 6px 8px",
                      borderBottom: "1px solid var(--border-subtle)",
                      marginBottom: 4,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>Colunas visíveis</strong>
                    <button
                      type="button"
                      onClick={() => setHiddenCols(new Set())}
                      disabled={hiddenCols.size === 0}
                      style={{
                        fontSize: 12,
                        color: hiddenCols.size === 0 ? "#94a3b8" : "#1d4ed8",
                        background: "none",
                        border: "none",
                        cursor: hiddenCols.size === 0 ? "default" : "pointer",
                      }}
                    >
                      Mostrar todas
                    </button>
                  </div>
                  {candidateFields.map((f) => (
                    <label
                      key={f.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "5px 6px",
                        fontSize: 13,
                        cursor: "pointer",
                        borderRadius: 6,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={!hiddenCols.has(f.name)}
                        onChange={() => toggleCol(f.name)}
                      />
                      <span>{translateLabel(f.label)}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="entity-table-scroll">
            <table className="entity-table">
              <thead>
                <tr>
                  {showActions && (
                    <th style={{ textAlign: "left" }}>Ações</th>
                  )}
                  {showIdColumn && (
                    <th style={{ textAlign: "center", width: "100px" }}>
                      Número
                    </th>
                  )}
                  {visibleFields.map((field) => {
                    const isSortable = field.sortable !== false;
                    const isActive = sortBy === field.name;
                    const arrow = !isActive ? '' : sortDir === 'asc' ? ' ▲' : sortDir === 'desc' ? ' ▼' : '';
                    return (
                      <th
                        key={field.name}
                        style={{
                          textAlign: getAlignment(field.align),
                          cursor: isSortable ? 'pointer' : 'default',
                          userSelect: 'none',
                        }}
                        onClick={isSortable ? () => handleHeaderSort(field.name) : undefined}
                        title={isSortable ? 'Clique pra ordenar' : undefined}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span>{translateLabel(field.label)}{arrow}</span>
                          <span
                            className="col-hide-x"
                            role="button"
                            title="Esconder coluna"
                            onClick={(e) => { e.stopPropagation(); toggleCol(field.name); }}
                          >
                            ×
                          </span>
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {!data || data.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        (showIdColumn ? 1 : 0) +
                        visibleFields.length +
                        (showActions ? 1 : 0)
                      }
                      className="no-data"
                    >
                      Nenhum registro encontrado
                    </td>
                  </tr>
                ) : (
                  data.map((row, index) => (
                    <tr key={row?.id ?? index}>
                      {showActions && (
                        <td style={{ textAlign: "left" }}>
                          <div className="actions">
                            {onView && (
                              <button
                                className="btn-action btn-view"
                                onClick={() => {
                                  const id = row.id || row.paymentId || row.ID;
                                  if (id) onView(id);
                                }}
                                title="Visualizar"
                              >
                                <FiEye />
                              </button>
                            )}
                            {onEdit && (!canEdit || canEdit(row)) && (
                              <button
                                className="btn-action btn-edit"
                                onClick={() => {
                                  const id = row.id || row.paymentId || row.ID;
                                  if (id) onEdit(id);
                                }}
                                title={editTitle ?? "Editar"}
                              >
                                {editIcon ?? <FiEdit />}
                              </button>
                            )}
                            {customActions && customActions(row)}
                            {onDelete && (!canDelete || canDelete(row)) && (
                              <button
                                className="btn-action btn-delete"
                                onClick={() => {
                                  const id = row.id || row.paymentId || row.ID;
                                  if (!id) return;
                                  if (window.confirm("Tem certeza que deseja excluir este registro?")) {
                                    onDelete(id);
                                  }
                                }}
                                title="Excluir"
                              >
                                <FiTrash2 />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                      {showIdColumn && (
                        <td style={{ textAlign: "center", fontFamily: "monospace", fontWeight: "600", color: "var(--text-muted)" }}>
                          {customRenderers?.['id']
                            ? customRenderers['id'](row?.id, row)
                            : formatId(row?.id)
                          }
                        </td>
                      )}
                      {visibleFields.map((field) => {
                        const value = getFieldValue(row, field);
                        const customRenderer = customRenderers?.[field.name];

                        return (
                          <td
                            key={field.name}
                            style={{ textAlign: getAlignment(field.align) }}
                          >
                            {customRenderer
                              ? customRenderer(value, row)
                              : formatValue(value, field)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Footer com paginação */}
          <div className="table-footer">
            <div className="table-footer-left">
              <span className="pagination-info-text">
                Mostrando{" "}
                {data.length > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0} -{" "}
                {Math.min(currentPage * itemsPerPage, totalElements)} de{" "}
                {totalElements} registros
              </span>
            </div>

            <div className="table-footer-center">
              <div className="pagination-controls">
                <button
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="pagination-btn"
                >
                  ««
                </button>
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="pagination-btn"
                >
                  ‹
                </button>
                <span className="pagination-info">
                  Página {currentPage} de {totalPages}
                </span>
                <button
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  disabled={currentPage === totalPages}
                  className="pagination-btn"
                >
                  ›
                </button>
                <button
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages}
                  className="pagination-btn"
                >
                  »»
                </button>
              </div>
            </div>

            <div className="table-footer-right">
              <label htmlFor="pageSize" className="page-size-label">
                Itens por página:
              </label>
              <select
                id="pageSize"
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="page-size-select"
              >
                {(
                  metadata.pagination?.pageSizeOptions || [5, 10, 20, 50, 100]
                ).map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // Se noWrapper=true, retorna apenas o conteúdo sem o container entity-table-page
  if (noWrapper) {
    return tableContent;
  }

  // Caso contrário, envolve no container padrão
  return <div className="entity-table-page">{tableContent}</div>;
};

export default EntityTable;
