export type ResearchMode =
  | 'standard'
  | 'deep_research'
  | 'literature_review'
  | 'market_research'
  | 'competitor_analysis'
  | 'swot'
  | 'pros_cons'
  | 'timeline'
  | 'trend_analysis'
  | 'website_compare';

export type AnswerStyle =
  | 'balanced'
  | 'short'
  | 'detailed'
  | 'bullets'
  | 'step_by_step'
  | 'summary'
  | 'compare'
  | 'table'
  | 'code'
  | 'math'
  | 'simplify'
  | 'eli5';

export interface SearchFilters {
  date_range: 'any' | 'day' | 'week' | 'month' | 'year';
  source_type: 'all' | 'web' | 'academic' | 'video' | 'docs';
  domains: string[];
  language: string;
  min_credibility: number;
}

export interface SourceItem {
  id: number;
  title: string;
  url: string;
  domain: string;
  source_type: string;
  snippet: string;
  extracted_content: string;
  supporting_passages: string[];
  published_date?: string | null;
  credibility_score: number;
  citation_quality_score: number;
  relevance_score: number;
  rank_explanation: string;
  page_num?: number | null;
  document_id?: string | null;
}

export interface VerifiedClaim {
  statement: string;
  category: string;
  confidence: string;
  supporting_source_ids: number[];
}

export interface ContradictionItem {
  topic: string;
  description: string;
  side_a: string;
  side_a_sources: number[];
  side_b: string;
  side_b_sources: number[];
  severity: string;
}

export interface ResearchTimelineEvent {
  date_or_step: string;
  event: string;
  source_ids: number[];
}

export interface EpistemicReport {
  facts: VerifiedClaim[];
  hypotheses: VerifiedClaim[];
  opinions: VerifiedClaim[];
  contradictions: ContradictionItem[];
  timeline: ResearchTimelineEvent[];
  overall_confidence: number;
  hallucination_risk: 'low' | 'medium' | 'high' | string;
  uncertainty_notes: string[];
  verification_summary: string;
}

export interface GraphNode {
  id: string;
  label: string;
  node_type: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  relation: string;
}

export interface KnowledgeGraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface ChartSeriesPoint {
  label: string;
  value: number;
  secondary_value?: number | null;
}

export interface ChartArtifact {
  title: string;
  chart_type: string;
  unit: string;
  points: ChartSeriesPoint[];
}

export interface AgentStepTrace {
  step: number;
  phase: string;
  tool: string;
  detail: string;
  status: string;
}

export interface QueryPlan {
  original_query: string;
  rewritten_queries: string[];
  intent: string;
  detected_language: string;
  operators: Record<string, unknown>;
  sub_tasks: string[];
}

export interface ResearchMessage {
  id: string;
  thread_id: string;
  role: 'user' | 'assistant';
  content: string;
  query_metadata?: Partial<QueryPlan>;
  citations: SourceItem[];
  epistemic?: Partial<EpistemicReport>;
  knowledge_graph?: Partial<KnowledgeGraphData>;
  agent_trace: AgentStepTrace[];
  related_questions: string[];
  chart_data?: Partial<ChartArtifact>;
  bookmarked?: boolean;
  feedback?: 'up' | 'down' | null;
  model_used?: string;
  tokens_used?: number;
  created_at?: string | null;
}

export interface ResearchThreadSummary {
  id: string;
  title: string;
  pinned: boolean;
  shared_slug?: string | null;
  mode: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface UploadedDocument {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  page_count: number;
  summary: string;
  extracted_info: {
    key_points?: string[];
    entities?: string[];
    metrics?: string[];
  };
  created_at?: string | null;
}

export interface ResearchCollection {
  id: string;
  name: string;
  description: string;
  color: string;
  items: { item_type: string; title: string; ref: string }[];
  created_at?: string | null;
}

export interface SavedSearchItem {
  id: string;
  query: string;
  mode: string;
  schedule_label: string;
  last_run_at?: string | null;
  last_summary: string;
}

export interface UserPreferences {
  tone: string;
  response_length: string;
  language: string;
  favorite_sources: string[];
  default_mode: string;
  provider: string;
  memory_enabled: boolean;
  theme: 'dark' | 'light';
}

export interface AgentMemoryItem {
  id: string;
  category: string;
  content: string;
  created_at?: string | null;
}

export interface AdminOverview {
  metrics: {
    total_requests: number;
    total_tokens: number;
    prompt_tokens: number;
    completion_tokens: number;
    avg_latency_ms: number;
    error_count: number;
    threads_count: number;
    documents_count: number;
  };
  api_keys: Record<string, { configured: boolean; preview: string }>;
  active_provider: string;
  users: {
    uid: string;
    email: string;
    display_name: string;
    role: string;
    tokens_used: number;
    token_quota: number;
  }[];
  recent_logs: {
    id: string;
    user_id: string;
    endpoint: string;
    query_preview: string;
    model_used: string;
    tokens: number;
    latency_ms: number;
    status_code: number;
    error_message: string;
    created_at?: string | null;
  }[];
}

export interface RoomMessage {
  id: string;
  sender: string;
  sender_id: string;
  text: string;
  kind: 'chat' | 'transcript' | 'ai_research' | string;
  query?: string;
  citations?: SourceItem[];
  model_used?: string;
  timestamp: string;
}

export interface ResearchRoomState {
  id: string;
  title: string;
  topic: string;
  host_user_id: string;
  participants: string[];
  messages: RoomMessage[];
  sources: SourceItem[];
  epistemic: {
    facts: { statement: string; source?: string; confidence?: string }[];
    hypotheses: { statement: string; owner?: string }[];
    contradictions: { topic: string; description: string; side_a: string; side_b: string }[];
    actions: { description: string; owner?: string; priority?: string }[];
    decisions: { statement: string; owner?: string }[];
  };
  knowledge_graph: KnowledgeGraphData;
  document_ids: string[];
  updated_at?: string;
}

export interface RoomSummary {
  id: string;
  title: string;
  topic: string;
  participants_count: number;
  online_count: number;
  messages_count: number;
  updated_at?: string | null;
}

export interface RoomOnlinePeer {
  peer_id: string;
  name: string;
  voice?: boolean;
}
