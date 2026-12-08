import { auth } from '@/lib/firebase';
import {
  AdminOverview,
  AgentMemoryItem,
  AgentStepTrace,
  AnswerStyle,
  ChartArtifact,
  EpistemicReport,
  KnowledgeGraphData,
  QueryPlan,
  ResearchCollection,
  ResearchMessage,
  ResearchMode,
  ResearchRoomState,
  ResearchThreadSummary,
  RoomOnlinePeer,
  RoomSummary,
  SavedSearchItem,
  SearchFilters,
  SourceItem,
  UploadedDocument,
  UserPreferences,
} from '@/types/research';

export const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';

export async function getFirebaseIdToken(): Promise<string | null> {
  const user = auth?.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const user = auth?.currentUser;
  if (user) {
    headers['x-user-id'] = user.uid;
    if (user.email) headers['x-user-email'] = user.email;
    if (user.displayName) headers['x-user-name'] = user.displayName;
    const token = await getFirebaseIdToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const headers: Record<string, string> = {
    ...authHeaders,
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...((init.headers as Record<string, string>) || {}),
  };

  const res = await fetch(`${BACKEND_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

export interface StreamHandlers {
  onMeta?: (data: { thread_id: string; mode: string; style: string }) => void;
  onTrace?: (trace: AgentStepTrace) => void;
  onQueryPlan?: (plan: QueryPlan) => void;
  onSources?: (sources: SourceItem[]) => void;
  onToken?: (text: string) => void;
  onComplete?: (payload: {
    thread_id: string;
    message_id: string;
    model_used: string;
    tokens_used: number;
    latency_ms: number;
    epistemic: EpistemicReport;
    knowledge_graph: KnowledgeGraphData;
    chart_data: ChartArtifact;
    related_questions: string[];
    trace: AgentStepTrace[];
  }) => void;
}

export async function streamResearchQuery(
  payload: {
    query: string;
    thread_id?: string | null;
    research_mode: ResearchMode;
    answer_style: AnswerStyle;
    filters: SearchFilters;
    document_ids: string[];
    provider_override?: string | null;
    urls_to_compare?: string[];
    language?: string;
  },
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(`${BACKEND_URL}/api/research/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Research request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n'));
      if (eventName === 'meta') handlers.onMeta?.(parsed);
      else if (eventName === 'trace') handlers.onTrace?.(parsed);
      else if (eventName === 'query_plan') handlers.onQueryPlan?.(parsed);
      else if (eventName === 'sources') handlers.onSources?.(parsed.sources || []);
      else if (eventName === 'token') handlers.onToken?.(parsed.text || '');
      else if (eventName === 'complete') handlers.onComplete?.(parsed);
    } catch {
      // Ignore partial malformed SSE chunks
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let splitIdx = buffer.indexOf('\n\n');
    while (splitIdx !== -1) {
      const block = buffer.slice(0, splitIdx).trim();
      buffer = buffer.slice(splitIdx + 2);
      if (block) dispatchBlock(block);
      splitIdx = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) dispatchBlock(buffer.trim());
}

export const ResearchAPI = {
  suggest: (q: string) => apiFetch<{ suggestions: string[] }>(`/api/research/suggest?q=${encodeURIComponent(q)}`),
  listThreads: (q = '', bookmarkedOnly = false) =>
    apiFetch<{ threads: ResearchThreadSummary[] }>(
      `/api/research/threads?q=${encodeURIComponent(q)}&bookmarked_only=${bookmarkedOnly}`
    ),
  getThread: (id: string) => apiFetch<{ thread: ResearchThreadSummary; messages: ResearchMessage[] }>(`/api/research/threads/${id}`),
  getSharedThread: (slug: string) => apiFetch<{ thread: ResearchThreadSummary; messages: ResearchMessage[] }>(`/api/research/shared/${slug}`),
  updateThread: (id: string, body: { title?: string; pinned?: boolean; create_share_link?: boolean }) =>
    apiFetch<ResearchThreadSummary>(`/api/research/threads/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteThread: (id: string) => apiFetch<{ deleted: boolean }>(`/api/research/threads/${id}`, { method: 'DELETE' }),
  toggleBookmark: (msgId: string) => apiFetch<{ id: string; bookmarked: boolean }>(`/api/research/messages/${msgId}/bookmark`, { method: 'POST' }),
  sendFeedback: (msgId: string, feedback: 'up' | 'down' | null) =>
    apiFetch<{ id: string; feedback: string | null }>(`/api/research/messages/${msgId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ feedback }),
    }),
  summarizeYouTube: (url: string) =>
    apiFetch<{ source: SourceItem; summary: string; model_used: string }>(`/api/research/youtube`, {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  visualSearch: (file: File, question: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('question', question);
    return apiFetch<{ filename: string; analysis: string; search_query: string; related_sources: SourceItem[] }>(
      '/api/research/visual-search',
      { method: 'POST', body: fd }
    );
  },
  requestApproval: (body: { thread_id?: string | null; action_type: string; description: string; payload: Record<string, unknown> }) =>
    apiFetch<{ approval_id: string; status: string; description: string }>('/api/research/approvals/request', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  decideApproval: (approvalId: string, approved: boolean) =>
    apiFetch<{ approval_id: string; status: string; result?: { message?: string } }>(
      `/api/research/approvals/${approvalId}/decide`,
      { method: 'POST', body: JSON.stringify({ approved }) }
    ),

  // Documents
  uploadDocument: (file: File, threadId?: string | null) => {
    const fd = new FormData();
    fd.append('file', file);
    if (threadId) fd.append('thread_id', threadId);
    return apiFetch<UploadedDocument>('/api/documents/upload', { method: 'POST', body: fd });
  },
  listDocuments: () => apiFetch<{ documents: UploadedDocument[] }>('/api/documents'),
  searchDocuments: (query: string, documentIds: string[] = []) =>
    apiFetch<{ results: SourceItem[] }>('/api/documents/search', {
      method: 'POST',
      body: JSON.stringify({ query, document_ids: documentIds }),
    }),
  compareDocuments: (documentIds: string[], focusPrompt?: string) =>
    apiFetch<{ summary: string; agreements: string[]; differences: string[]; contradictions: string[]; gaps: string[] }>(
      '/api/documents/compare',
      { method: 'POST', body: JSON.stringify({ document_ids: documentIds, focus_prompt: focusPrompt }) }
    ),
  deleteDocument: (docId: string) => apiFetch<{ deleted: boolean }>(`/api/documents/${docId}`, { method: 'DELETE' }),

  // Collections & Workflows
  listCollections: () => apiFetch<{ collections: ResearchCollection[] }>('/api/collections'),
  createCollection: (name: string, description: string, color = '#3b82f6') =>
    apiFetch<ResearchCollection>('/api/collections', { method: 'POST', body: JSON.stringify({ name, description, color }) }),
  addCollectionItem: (colId: string, itemType: string, title: string, refIdOrUrl: string) =>
    apiFetch(`/api/collections/${colId}/items`, {
      method: 'POST',
      body: JSON.stringify({ item_type: itemType, title, ref_id_or_url: refIdOrUrl }),
    }),
  deleteCollection: (colId: string) => apiFetch(`/api/collections/${colId}`, { method: 'DELETE' }),
  listSavedSearches: () => apiFetch<{ saved_searches: SavedSearchItem[] }>('/api/collections/saved-searches'),
  createSavedSearch: (query: string, mode = 'deep_research', scheduleLabel = 'Daily Digest') =>
    apiFetch<SavedSearchItem>('/api/collections/saved-searches', {
      method: 'POST',
      body: JSON.stringify({ query, mode, schedule_label: scheduleLabel }),
    }),
  runSavedSearch: (id: string) => apiFetch<{ id: string; last_summary: string }>(`/api/collections/saved-searches/${id}/run`, { method: 'POST' }),

  // Exports
  downloadThreadExport: async (threadId: string, fmt: 'markdown' | 'pdf' | 'docx' | 'bibtex' | 'apa' | 'json') => {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${BACKEND_URL}/api/exports/thread/${threadId}?fmt=${fmt}`, { headers: authHeaders });
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const ext = fmt === 'markdown' ? 'md' : fmt === 'bibtex' ? 'bib' : fmt === 'apa' ? 'txt' : fmt;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sutradhar_research_${threadId.slice(-6)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  },
  generateSlides: async (threadId: string, downloadPptx = false) => {
    const authHeaders = await getAuthHeaders();
    const res = await fetch(`${BACKEND_URL}/api/exports/slides/${threadId}?download_pptx=${downloadPptx}`, {
      method: 'POST',
      headers: authHeaders,
    });
    if (!res.ok) throw new Error('Slide generation failed');
    if (downloadPptx) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sutradhar_slides_${threadId.slice(-6)}.pptx`;
      a.click();
      URL.revokeObjectURL(url);
      return null;
    }
    return res.json() as Promise<{ outline: { deck_title: string; slides: { title: string; bullets: string[]; speaker_notes: string }[] } }>;
  },

  // User Profile & Memory
  getMe: () => apiFetch<{ uid: string; email: string; display_name: string; role: string; preferences: UserPreferences; token_quota: number; tokens_used: number }>('/api/users/me'),
  updatePreferences: (prefs: Partial<UserPreferences>) =>
    apiFetch<{ preferences: UserPreferences }>('/api/users/me/preferences', { method: 'PUT', body: JSON.stringify(prefs) }),
  listMemories: () => apiFetch<{ memories: AgentMemoryItem[] }>('/api/users/me/memories'),
  addMemory: (content: string, category = 'preference') =>
    apiFetch<AgentMemoryItem>('/api/users/me/memories', { method: 'POST', body: JSON.stringify({ content, category }) }),
  deleteMemory: (id: string) => apiFetch(`/api/users/me/memories/${id}`, { method: 'DELETE' }),
  purgeMyData: () => apiFetch('/api/users/me/data', { method: 'DELETE' }),

  // Admin
  getAdminOverview: () => apiFetch<AdminOverview>('/api/admin/overview'),
  updateAdminKeys: (body: Record<string, string>) => apiFetch('/api/admin/keys', { method: 'POST', body: JSON.stringify(body) }),
  updateUserRole: (uid: string, role: string) =>
    apiFetch(`/api/admin/users/${uid}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),

  // Collaborative Research Meet Rooms
  listRooms: () => apiFetch<{ rooms: RoomSummary[] }>('/api/rooms'),
  createRoom: (title: string, topic: string, roomId?: string) =>
    apiFetch<{ room: ResearchRoomState }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ title, topic, room_id: roomId || undefined }),
    }),
  getRoom: (roomId: string) => apiFetch<{ room: ResearchRoomState; online_peers: RoomOnlinePeer[] }>(`/api/rooms/${roomId}`),
  postRoomMessage: (
    roomId: string,
    body: {
      sender: string;
      sender_id?: string;
      text: string;
      kind?: string;
      trigger_ai?: boolean;
      research_mode?: string;
      document_ids?: string[];
    }
  ) =>
    apiFetch<{ room: ResearchRoomState }>(`/api/rooms/${roomId}/message`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  triggerRoomResearch: (
    roomId: string,
    body: { query: string; requester: string; research_mode?: string; document_ids?: string[] }
  ) =>
    apiFetch<{ room: ResearchRoomState }>(`/api/rooms/${roomId}/research`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};
