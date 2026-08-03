/** Wire types. These mirror the server's serialisers in
 *  `server/src/services/serialize.ts` — change one and change the other. */

export type Role = 'owner' | 'admin' | 'supervisor' | 'agent';
export type Presence = 'online' | 'away' | 'offline';
export type ConversationStatus = 'ai_handling' | 'open' | 'pending' | 'escalated' | 'resolved' | 'closed';
export type CustodyActor = 'ai' | 'agent';
export type MessageRole = 'customer' | 'agent' | 'ai' | 'system';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'in_progress' | 'waiting' | 'resolved' | 'closed';
export type Sentiment = 'positive' | 'neutral' | 'negative' | 'frustrated';
export type PublishStatus = 'draft' | 'published' | 'archived';
export type PromptScope = 'system' | 'summary' | 'suggest' | 'sentiment' | 'categorize' | 'ticket';
export type Channel = 'web' | 'widget' | 'email' | 'api';
export type ProviderName = 'openai' | 'fallback';

export interface AgentBrief {
  id: string;
  name: string;
  role: Role;
  title: string;
  avatarColor: string;
  presence: Presence;
}

export interface Agent extends AgentBrief {
  email: string;
  departments: string[];
  acceptingChats: boolean;
  maxConcurrentChats: number;
  activeChatCount: number;
  isActive: boolean;
  lastSeenAt: string | null;
  stats?: {
    handled: number;
    resolved: number;
    avgFirstResponseMs: number;
    avgResolutionMs: number;
    csat: number | null;
    csatCount: number;
  };
  createdAt: string | null;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  avatarColor: string;
  externalId: string | null;
  locale: string;
  tags: string[];
  notes: string;
  attributes: Record<string, unknown>;
  stats: { conversations: number; tickets: number; csat: number | null };
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  isBlocked: boolean;
  createdAt: string | null;
}

export interface Department {
  id: string;
  name: string;
  key: string;
  description: string;
  categories: string[];
  isDefault: boolean;
  color: string;
  hasPromptOverride: boolean;
  systemPromptOverride: string;
  sla: { firstResponseMinutes: number; resolutionMinutes: number };
  isActive: boolean;
  queueDepth?: number;
  agents?: number;
  agentsOnline?: number;
}

/** One stretch of time during which the assistant or a person held the
 *  conversation. Rendered as the custody track. */
export interface CustodySegment {
  actor: CustodyActor;
  agent: string | null;
  from: string;
  to: string | null;
  durationMs: number;
  reason: 'start' | 'keyword' | 'low_confidence' | 'sentiment' | 'manual' | 'assign' | 'return_to_ai' | 'timeout';
  messages: number;
  open: boolean;
}

export interface ConversationMetrics {
  messageCount: number;
  customerMessageCount: number;
  aiMessageCount: number;
  agentMessageCount: number;
  firstResponseMs: number;
  avgResponseMs: number;
  resolutionMs: number;
  handoffs: number;
  aiTokens: number;
  aiCostUsd: number;
}

export interface Conversation {
  id: string;
  reference: string;
  subject: string;
  channel: Channel;
  status: ConversationStatus;
  handledBy: CustodyActor;
  priority: Priority;
  category: string;
  categorySource: 'ai' | 'agent' | 'default';
  tags: string[];
  customer: Customer | string | null;
  assignedAgent: AgentBrief | string | null;
  department: Department | string | null;
  custody: CustodySegment[];
  aiShare: number;
  sentiment: { label: Sentiment; score: number; updatedAt: string | null };
  summary: { text: string; generatedAt: string | null; model: string; stale: boolean };
  metrics: ConversationMetrics;
  unreadForAgent: number;
  unreadForCustomer: number;
  lastMessageAt: string | null;
  lastMessagePreview: string;
  lastMessageRole: string;
  firstResponseDueAt: string | null;
  resolutionDueAt: string | null;
  slaBreached: boolean;
  resolvedAt: string | null;
  resolvedBy: string | null;
  csat: number | null;
  aiVerdict: 'accurate' | 'inaccurate' | 'unrated';
  createdAt: string | null;
  updatedAt: string | null;
}

export interface Attachment {
  kind: 'image' | 'file' | 'audio';
  name: string;
  url: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
}

export interface AiMeta {
  model: string;
  provider: ProviderName;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  cached: boolean;
  latencyMs: number;
  confidence: number | null;
  sources: Array<{ article: string | null; title: string; score: number }>;
}

export interface Message {
  id: string;
  conversation: string;
  role: MessageRole;
  body: string;
  attachments: Attachment[];
  agent: AgentBrief | string | null;
  customer: Customer | string | null;
  ai: AiMeta | null;
  fromSuggestion: boolean;
  streaming: boolean;
  internal: boolean;
  deliveredAt: string | null;
  readByCustomerAt: string | null;
  readByAgentAt: string | null;
  editedAt: string | null;
  createdAt: string | null;
}

export interface TicketEvent {
  type: string;
  actor: 'agent' | 'ai' | 'customer' | 'system';
  by: string | null;
  from: string | null;
  to: string | null;
  note: string;
  at: string;
}

export interface Ticket {
  id: string;
  number: number;
  subject: string;
  description: string;
  status: TicketStatus;
  priority: Priority;
  category: string;
  tags: string[];
  source: 'manual' | 'ai_auto' | 'api';
  aiReason: string;
  conversation: string | null;
  customer: Customer | string | null;
  department: Department | string | null;
  assignee: AgentBrief | string | null;
  createdBy: AgentBrief | string | null;
  events: TicketEvent[];
  dueAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  resolutionMs: number;
  overdue: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  summary: string;
  body?: string;
  category: string;
  tags: string[];
  keywords: string[];
  status: PublishStatus;
  embedded: boolean;
  author: AgentBrief | string | null;
  updatedBy: AgentBrief | string | null;
  views: number;
  citations: number;
  helpfulUp: number;
  helpfulDown: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
  category: string;
  tags: string[];
  status: PublishStatus;
  order: number;
  views: number;
  citations: number;
  helpfulUp: number;
  helpfulDown: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AiSettings {
  model: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  confidenceThreshold: number;
  handoffKeywords: string[];
  streaming: boolean;
  cacheEnabled: boolean;
  autoCategorize: boolean;
  autoTicket: boolean;
  sentimentAnalysis: boolean;
  suggestReplies: boolean;
  conversationSummary: boolean;
  memoryWindow: number;
  monthlyBudgetUsd: number;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  categories: string[];
  timezone: string;
  widgetKey?: string;
  ai: AiSettings;
  sla: { firstResponseMinutes: number; resolutionMinutes: number };
  branding: { displayName: string; accent: string; welcomeMessage: string; offlineMessage: string };
  isActive: boolean;
  createdAt: string | null;
}

export interface PromptTemplate {
  id: string;
  scope: PromptScope;
  name: string;
  description: string;
  template: string;
  variables: string[];
  model: string;
  temperature: number | null;
  maxTokens: number | null;
  isActive: boolean;
  version: number;
  usageCount: number;
  lastUsedAt: string | null;
  updatedBy: AgentBrief | string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ModelOption {
  id: string;
  label: string;
  inputPerMillion: number;
  outputPerMillion: number;
  context: number;
}

export interface AiStatus {
  provider: ProviderName;
  supportsEmbeddings: boolean;
  model: string;
  configuredModel: string;
  cacheTtlSeconds: number;
  features: Record<string, boolean>;
  spend: { monthToDateUsd: number; limitUsd: number; exceeded: boolean };
}

export interface Paged<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasMore: boolean;
}

export interface Overview {
  window: { days: number; from: string; to: string };
  volume: { total: number; change: number };
  resolved: { total: number; change: number; rate: number; avgResolutionMs: number };
  responseTime: { avgFirstResponseMs: number; avgResponseMs: number; change: number; sample: number };
  custody: { ai: number; agent: number; aiShare: number };
  deflection: { resolvedByAiAlone: number; rate: number };
  aiAccuracy: { rated: number; accurate: number; rate: number | null };
  csat: { score: number | null; responses: number };
  aiSpend: { costUsd: number; savedUsd: number; tokens: number; calls: number; cacheHitRate: number };
  liveQueue: { aiHandling: number; open: number; pending: number; escalated: number; total: number };
}

export interface TimeseriesPoint {
  key: string;
  opened: number;
  openedAi: number;
  openedAgent: number;
  resolved: number;
  avgResolutionMs: number;
  avgFirstResponseMs: number;
  messages: number;
  customerMessages: number;
  aiMessages: number;
  agentMessages: number;
}

export interface AgentPerformance {
  agent: AgentBrief | null;
  resolved: number;
  avgFirstResponseMs: number;
  avgResolutionMs: number;
  avgMessages: number;
  csat: number | null;
  csatResponses: number;
  escalationsReceived: number;
  load: { active: number; capacity: number } | null;
}

export interface Breakdown {
  window: { days: number };
  categories: Array<{ key: string; count: number }>;
  sentiments: Array<{ key: string; count: number }>;
  channels: Array<{ key: string; count: number }>;
  priorities: Array<{ key: string; count: number }>;
  handoffReasons: Array<{ key: string; count: number }>;
  ticketSources: Array<{ key: string; count: number }>;
}

export interface ConversationCounts {
  statuses: Record<string, number>;
  active: number;
  mine: number;
  unassigned: number;
  slaBreached: number;
}

export interface TicketCounts {
  statuses: Record<string, number>;
  priorities: Record<string, number>;
  openAll: number;
  mine: number;
  overdue: number;
  aiOpened: number;
}

export interface UsageSeries {
  days: number;
  groupBy: string;
  series: Array<{
    key: string;
    calls: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number;
    savedUsd: number;
    cached: number;
    errors: number;
    avgLatencyMs: number;
  }>;
  totals: {
    calls: number;
    totalTokens: number;
    costUsd: number;
    savedUsd: number;
    cached: number;
    cacheHitRate: number;
    avgLatencyMs: number;
    avgTtfbMs: number;
  };
}

export interface FeedbackSummary {
  days: number;
  csat: {
    score: number | null;
    responses: number;
    distribution: Record<string, number>;
    satisfiedRate: number | null;
  };
  aiAccuracy: { rated: number; accurate: number; rate: number | null };
  failureReasons: Array<{ reason: string; count: number }>;
}

/** Narrows a field that may arrive populated or as a bare id. */
export function isPopulated<T extends { id: string }>(value: T | string | null | undefined): value is T {
  return typeof value === 'object' && value !== null;
}

export function nameOf(value: { name: string } | string | null | undefined, fallback = 'Unassigned'): string {
  return typeof value === 'object' && value !== null ? value.name : fallback;
}
