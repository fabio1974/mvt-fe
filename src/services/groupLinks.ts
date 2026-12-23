import { api } from "./api";
import { clearPendingGroupCode, getPendingGroupCode, normalizeGroupCode } from "../config/groupLink";

export type GroupLinkKind = "COURIER" | "CLIENT";
export type GroupLinkStatus = "ACTIVE" | "REVOKED" | "EXPIRED" | "EXHAUSTED";

/** O que qualquer pessoa vê ao abrir o link (sem login). */
export interface GroupLinkPublic {
  code: string;
  kind: GroupLinkKind;
  app: "ZAPI10" | "FOOD";
  status: GroupLinkStatus;
  groupName: string;
  managerName?: string | null;
  message?: string | null;
}

/** O que o gerente/admin vê do link do grupo. */
export interface GroupLinkView {
  id: number;
  code: string;
  url: string;
  kind: GroupLinkKind;
  app: "ZAPI10" | "FOOD";
  status: GroupLinkStatus;
  expiresAt?: string | null;
  maxUses?: number | null;
  uses: number;
  organizationId: number;
  organizationName: string;
}

export interface GroupJoinResult {
  status: "JOINED" | "ALREADY_MEMBER" | "NEEDS_CONFIRMATION";
  message: string;
  organizationId: number;
  groupName: string;
  currentGroups: string[];
}

export interface MyGroup {
  organizationId: number;
  name: string;
  managerName?: string | null;
  kind: GroupLinkKind;
  primary: boolean;
  since?: string | null;
}

export async function lookupGroupLink(code: string): Promise<GroupLinkPublic> {
  const { data } = await api.get<GroupLinkPublic>(`/auth/group-links/${normalizeGroupCode(code)}`);
  return data;
}

export async function joinGroup(code: string, confirm = false): Promise<GroupJoinResult> {
  const { data } = await api.post<GroupJoinResult>(
    `/group-links/${normalizeGroupCode(code)}/join${confirm ? "?confirm=true" : ""}`,
  );
  return data;
}

export async function listGroupLinks(organizationId?: number): Promise<GroupLinkView[]> {
  const { data } = await api.get<GroupLinkView[]>("/group-links", {
    params: organizationId ? { organizationId } : undefined,
  });
  return data;
}

export async function createGroupLink(input: {
  kind: GroupLinkKind;
  validityDays?: number | null;
  maxUses?: number | null;
  organizationId?: number;
}): Promise<GroupLinkView> {
  const { data } = await api.post<GroupLinkView>("/group-links", input);
  return data;
}

export async function revokeGroupLink(id: number): Promise<GroupLinkView> {
  const { data } = await api.delete<GroupLinkView>(`/group-links/${id}`);
  return data;
}

export async function myGroups(): Promise<MyGroup[]> {
  const { data } = await api.get<MyGroup[]>("/users/me/groups");
  return data;
}

export async function leaveGroup(organizationId: number): Promise<MyGroup[]> {
  const { data } = await api.delete<MyGroup[]>(`/users/me/groups/${organizationId}`);
  return data;
}

/** ADMIN: grupos de um motorista/motoboy ou de uma loja. */
export async function adminGroupsOf(userId: string): Promise<MyGroup[]> {
  const { data } = await api.get<MyGroup[]>(`/admin/groups/members/${userId}`);
  return data;
}

/** ADMIN: vincula direto, sem aceite. A pessoa é avisada por push e e-mail. */
export async function adminLink(organizationId: number, userId: string): Promise<MyGroup[]> {
  const { data } = await api.post<MyGroup[]>(`/admin/groups/${organizationId}/members/${userId}`);
  return data;
}

export async function adminUnlink(organizationId: number, userId: string): Promise<MyGroup[]> {
  const { data } = await api.delete<MyGroup[]>(`/admin/groups/${organizationId}/members/${userId}`);
  return data;
}

/**
 * Depois de entrar (login ou cadastro com Google): se a pessoa veio de um link de grupo, entra no
 * grupo. Só entra direto quando não há troca de grupo a confirmar; nesse caso devolve o aviso e
 * mantém o código guardado para a tela do link decidir. Nunca lança.
 */
export async function joinPendingGroup(): Promise<GroupJoinResult | null> {
  const code = getPendingGroupCode();
  if (!code) return null;
  try {
    const result = await joinGroup(code, false);
    if (result.status !== "NEEDS_CONFIRMATION") clearPendingGroupCode();
    return result;
  } catch {
    clearPendingGroupCode();
    return null;
  }
}

/** Texto do tipo do link, nas mesmas palavras do cadastro. */
export function groupLinkKindLabel(kind: GroupLinkKind): string {
  return kind === "CLIENT" ? "Lojas" : "Motoristas e motoboys";
}

export function groupLinkStatusLabel(status: GroupLinkStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Em vigor";
    case "REVOKED":
      return "Cancelado";
    case "EXPIRED":
      return "Vencido";
    case "EXHAUSTED":
      return "Limite atingido";
  }
}

/** Mensagem pronta para colar no WhatsApp. */
export function groupLinkShareText(link: Pick<GroupLinkView, "url" | "kind" | "organizationName" | "code">): string {
  const group = /^grupo /i.test(link.organizationName) ? link.organizationName : `Grupo ${link.organizationName}`;
  const who = link.kind === "CLIENT" ? "sua loja" : "você";
  return `Entre no ${group} no Zapi10: abra ${link.url} e ${who} já entra no grupo. Código: ${link.code}`;
}
