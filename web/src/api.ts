export type Role = "admin" | "member";
export type DocStatus = "pending" | "processing" | "ready" | "failed";

export interface Me {
  id: string;
  email: string;
  role: Role;
  is_active: boolean;
  must_change_password: boolean;
  tenant_id: string;
  tenant_name: string;
}

export interface User {
  id: string;
  email: string;
  role: Role;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
}

export interface Doc {
  id: string;
  filename: string;
  size_bytes: number;
  page_count: number | null;
  chunk_count: number;
  status: DocStatus;
  error: string | null;
  category_id: string | null;
  category_name: string | null;
  created_at: string;
}

export interface Passage {
  id: string;
  ordinal: number;
  page_no: number | null;
  token_count: number;
  content: string;
}

export interface Citation {
  id?: string;
  index?: number;
  document_id: string | null;
  source_filename?: string;
  filename?: string;
  page_no: number | null;
  cited_text: string;
  verified?: boolean;
}

export type Rating = "up" | "down" | null;

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  abstained: boolean;
  rating?: Rating;
  created_at: string;
  citations: Citation[];
}

export interface Conversation {
  id: string;
  title: string;
  category_id: string | null;
  created_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export interface Tenant {
  id: string;
  name: string;
  voice_prompt: string;
  abstention_message: string;
}

export interface EvalCaseResult {
  question: string;
  expect: string | null;
  hit: boolean | null;
  abstained: boolean;
  best_dense: number;
  best_lexical: number;
  retrieved: string[];
  verdict: "ok" | "miss" | "wrongly_refused" | "leaked";
}

export interface EvalResult {
  counts: { total: number; answerable: number; unanswerable: number };
  current_floor: number;
  lexical_floor: number;
  metrics: {
    recall: number;
    recall_n: number;
    wrongly_refused: number;
    wrongly_refused_n: number;
    correctly_refused: number;
    correctly_refused_n: number;
  };
  recommended_floor: number | null;
  sweep: {
    floor: number;
    answered_ok: number;
    wrongly_refused: number;
    correctly_refused: number;
    is_current: boolean;
  }[];
  cases: EvalCaseResult[];
}

export interface Analytics {
  days: number;
  summary: {
    questions: number;
    answered: number;
    refused: number;
    abstention_rate: number;
    active_users: number;
    thumbs_up: number;
    thumbs_down: number;
    satisfaction: number | null;
  };
  series: { day: string; questions: number; refused: number }[];
  top_documents: { document_id: string; filename: string; answers: number }[];
  unused_documents: { document_id: string; filename: string }[];
  content_gaps: { question: string; times: number; last_at: string }[];
  disliked_answers: { message_id: string; question: string; answer: string; at: string }[];
}

export interface SystemPromptPreview {
  grounding_rules: string;
  voice_prompt: string;
  composed: string;
  provider: string;
  model: string;
  verified_citations: boolean;
  dense_floor: number;
  lexical_floor: number;
}

export interface TenantAISettings {
  provider: "openai" | "anthropic";
  openai_api_key_configured: boolean;
  anthropic_api_key_configured: boolean;
  openai_api_key_saved: boolean;
  anthropic_api_key_saved: boolean;
}

export interface TenantAIReadiness {
  provider: "openai" | "anthropic";
  openai_api_key_configured: boolean;
  anthropic_api_key_configured: boolean;
  ready: boolean;
}

export interface AuthMessage {
  message: string;
}

const TOKEN_KEY = "ka.access";
const REFRESH_KEY = "ka.refresh";
const API_BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

export const tokens = {
  get access() {
    return localStorage.getItem(TOKEN_KEY);
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY);
  },
  set(access: string, refresh: string) {
    localStorage.setItem(TOKEN_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function refreshTokens(): Promise<boolean> {
  const refresh = tokens.refresh;
  if (!refresh) return false;
  const r = await fetch(apiUrl("/api/auth/refresh"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refresh }),
  });
  if (!r.ok) return false;
  const data = await r.json();
  tokens.set(data.access_token, data.refresh_token);
  return true;
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const access = tokens.access;
  return access ? { ...extra, Authorization: `Bearer ${access}` } : extra;
}

/** Fetch with one transparent refresh-and-retry on 401. */
async function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  let r = await fetch(apiUrl(path), { ...init, headers: authHeaders(init.headers as Record<string, string>) });
  if (r.status === 401 && (await refreshTokens())) {
    r = await fetch(apiUrl(path), { ...init, headers: authHeaders(init.headers as Record<string, string>) });
  }
  return r;
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = init.body instanceof FormData;
  const r = await authedFetch(path, {
    ...init,
    headers: isForm ? (init.headers as Record<string, string>) : { "Content-Type": "application/json", ...(init.headers as Record<string, string>) },
  });

  if (!r.ok) {
    let detail = r.statusText;
    try {
      const body = await r.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(r.status, detail);
  }
  if (r.status === 204) return undefined as T;
  return r.json() as Promise<T>;
}

export const Api = {
  async login(email: string, password: string) {
    const r = await fetch(apiUrl("/api/auth/login"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!r.ok) {
      let message = "Incorrect email or password.";
      if (r.status === 403) {
        const body = await r.json();
        if (typeof body.detail === "string") message = body.detail;
      }
      throw new ApiError(r.status, message);
    }
    const data = await r.json();
    tokens.set(data.access_token, data.refresh_token);
  },
  signup: (organization_name: string, email: string, password: string) =>
    api<AuthMessage>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ organization_name, email, password }),
    }),
  resendVerification: (email: string) =>
    api<AuthMessage>("/api/auth/resend-verification", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verifyEmail: (token: string) =>
    api<AuthMessage>("/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    }),
  me: () => api<Me>("/api/auth/me"),
  changePassword: (current_password: string, new_password: string) =>
    api<void>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  tenant: () => api<Tenant>("/api/tenant"),
  aiReadiness: () => api<TenantAIReadiness>("/api/tenant/ai-readiness"),
  aiSettings: () => api<TenantAISettings>("/api/tenant/ai-settings"),
  updateAISettings: (body: {
    openai_api_key?: string;
    anthropic_api_key?: string;
    clear_openai_api_key?: boolean;
    clear_anthropic_api_key?: boolean;
  }) => api<TenantAISettings>("/api/tenant/ai-settings", {
    method: "PATCH",
    body: JSON.stringify(body),
  }),
  updateTenant: (body: Partial<Tenant>) =>
    api<Tenant>("/api/tenant", { method: "PATCH", body: JSON.stringify(body) }),
  systemPrompt: () => api<SystemPromptPreview>("/api/tenant/system-prompt"),

  users: () => api<User[]>("/api/users"),
  createUser: (email: string, role: Role) =>
    api<{ user: User; temporary_password: string }>("/api/users", {
      method: "POST",
      body: JSON.stringify({ email, role }),
    }),
  deleteUser: (id: string) => api<void>(`/api/users/${id}`, { method: "DELETE" }),

  categories: () => api<Category[]>("/api/categories"),
  createCategory: (name: string) =>
    api<Category>("/api/categories", { method: "POST", body: JSON.stringify({ name }) }),
  deleteCategory: (id: string) => api<void>(`/api/categories/${id}`, { method: "DELETE" }),

  documents: () => api<Doc[]>("/api/documents"),
  uploadDocument: (file: File, categoryId: string | null) => {
    const form = new FormData();
    form.append("file", file);
    if (categoryId) form.append("category_id", categoryId);
    return api<Doc>("/api/documents", { method: "POST", body: form });
  },
  passages: (id: string) => api<Passage[]>(`/api/documents/${id}/passages`),

  /**
   * Fetch the original file as an object URL.
   *
   * It has to go through fetch, not straight into an <iframe src>: the endpoint is
   * authenticated and an iframe cannot send an Authorization header. So we pull the
   * bytes with the token, wrap them in a blob URL, and point the viewer at that.
   * The caller MUST revokeObjectURL when done or the blob leaks for the life of the tab.
   */
  documentObjectUrl: async (id: string): Promise<string> => {
    const r = await authedFetch(`/api/documents/${id}/file`);
    if (!r.ok) {
      throw new ApiError(r.status, r.status === 410 ? "The original file is missing." : "Could not load the file.");
    }
    return URL.createObjectURL(await r.blob());
  },

  setDocumentCategory: (id: string, categoryId: string | null) =>
    api<Doc>(`/api/documents/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ category_id: categoryId }),
    }),
  deleteDocument: (id: string) => api<void>(`/api/documents/${id}`, { method: "DELETE" }),
  reingestDocument: (id: string) => api<Doc>(`/api/documents/${id}/reingest`, { method: "POST" }),

  analytics: (days: number) => api<Analytics>(`/api/analytics?days=${days}`),

  rateMessage: (messageId: string, rating: Rating) =>
    api<void>(`/api/messages/${messageId}/feedback`, {
      method: "POST",
      body: JSON.stringify({ rating }),
    }),

  evaluate: (cases: { question: string; expect: string | null }[]) =>
    api<EvalResult>("/api/retrieval/evaluate", {
      method: "POST",
      body: JSON.stringify({ cases }),
    }),

  conversations: () => api<Conversation[]>("/api/conversations"),
  conversation: (id: string) => api<ConversationDetail>(`/api/conversations/${id}`),
  createConversation: (categoryId: string | null) =>
    api<Conversation>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ category_id: categoryId }),
    }),
  deleteConversation: (id: string) =>
    api<void>(`/api/conversations/${id}`, { method: "DELETE" }),
};

export interface TracePassage {
  filename: string;
  page_no: number | null;
  document_id: string;
  dense_sim: number;
  lexical_score: number;
  rerank_score: number | null;
  snippet: string;
}

export interface RetrievalTrace {
  abstain: boolean;
  reason: string;
  reranked: boolean;
  best_dense: number;
  best_lexical: number;
  dense_floor: number;
  lexical_floor: number;
  passages: TracePassage[];
  // Present only when a follow-up was rewritten into a standalone search query.
  search_query?: string;
  // Present only when a compound question was split into several sub-searches.
  hops?: { query: string; abstain: boolean; best_dense: number; passages: number }[];
}

export interface Faithfulness {
  grounded: boolean;
  unsupported: string[];
}

export interface StreamHandlers {
  onMeta?: (meta: { provider: string; model: string; verified_citations: boolean }) => void;
  onStatus?: (stage: string, label: string) => void;
  onRetrieval?: (trace: RetrievalTrace) => void;
  onToken: (text: string) => void;
  onCitation: (citation: Citation) => void;
  onFaithfulness?: (f: Faithfulness) => void;
  onAbstained: (reason: string) => void;
  onDone: (info: { message_id: string; abstained: boolean }) => void;
  onError: (message: string) => void;
}

/**
 * Stream an answer over SSE.
 *
 * Uses fetch + ReadableStream rather than EventSource: EventSource cannot send an
 * Authorization header (and cannot POST), which makes it useless for an
 * authenticated API. The trade is that we parse the SSE framing ourselves.
 */
export async function askStream(
  conversationId: string,
  question: string,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const r = await authedFetch(`/api/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
  });

  if (!r.ok || !r.body) {
    handlers.onError(`Request failed (${r.status}).`);
    return;
  }

  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // SSE frames are separated by a blank line. A frame can arrive split across
    // chunks, so only consume complete ones and keep the remainder buffered.
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const line = frame.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      const event = JSON.parse(line.slice(6));

      switch (event.type) {
        case "meta":
          handlers.onMeta?.(event);
          break;
        case "status":
          console.log("[sse status]", event.stage, event.label);
          handlers.onStatus?.(event.stage, event.label);
          break;
        case "retrieval":
          handlers.onRetrieval?.(event);
          break;
        case "token":
          handlers.onToken(event.text);
          break;
        case "citation":
          handlers.onCitation(event);
          break;
        case "faithfulness":
          handlers.onFaithfulness?.(event);
          break;
        case "abstained":
          handlers.onAbstained(event.reason);
          break;
        case "done":
          handlers.onDone(event);
          break;
        case "error":
          handlers.onError(event.message);
          break;
      }
    }
  }
}
