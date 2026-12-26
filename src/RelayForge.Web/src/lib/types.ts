export interface Page<T> {
  items: T[]
  nextCursor: string | null
  total?: number
}

export interface Admin {
  id: string
  username: string
  displayName?: string
  role?: string
}

export type Compatibility = 'openai' | 'openai_compatible' | 'manual_required'

export interface CatalogProvider {
  id: string
  name: string
  doc?: string
  baseUrl?: string
  npm?: string
  env: string[]
  compatibility: Compatibility
  modelCount?: number
  description?: string
}

export interface ModelCost {
  input?: number
  cachedInput?: number
  output?: number
}

export interface CatalogModel {
  id: string
  providerModelId: string
  canonicalModelId?: string
  name: string
  capabilities: string[]
  modalities: string[]
  contextLimit?: number
  maxInputTokens?: number
  outputLimit?: number
  cost: ModelCost
  currency: string
  source?: string
  selected?: boolean
  inCatalog?: boolean
  inProviderApi?: boolean
}

export interface CatalogStatus {
  snapshotAt?: string
  lastAttemptAt?: string
  status?: string
  hash?: string
  error?: string
  providerCount?: number
  modelCount?: number
  changed?: boolean
}

export interface ModelPrice {
  id: string
  currency: string
  inputPerMillionTokens: number
  cachedInputPerMillionTokens: number
  outputPerMillionTokens: number
  effectiveFrom?: string
  effectiveTo?: string
  createdAt?: string
  isCurrent: boolean
}

export interface ProviderModel {
  id: string
  providerId: string
  providerModelId: string
  catalogModelId?: string
  publicName: string
  displayName?: string
  name?: string
  enabled: boolean
  status?: string
  capabilities: string[]
  modalities: string[]
  inputModalities?: string[]
  outputModalities?: string[]
  toolCall?: boolean
  reasoning?: boolean
  supportsChat?: boolean
  supportsResponses?: boolean
  supportsEmbeddings?: boolean
  supportsStreamUsage?: boolean
  contextLimit?: number
  maxInputTokens?: number
  outputLimit?: number
  currentPrice?: ModelPrice
  createdAt?: string
}

export interface Provider {
  id: string
  providerId: string
  catalogProviderId?: string
  name: string
  baseUrl: string
  enabled: boolean
  status: string
  credentialMasked?: string
  hasCredential?: boolean
  authHeader?: string
  authScheme?: string
  organization?: string
  project?: string
  connectTimeoutMs?: number
  responseTimeoutMs?: number
  maxConcurrentRequests?: number
  connectTimeoutSeconds?: number
  responseTimeoutSeconds?: number
  maxConcurrency?: number
  modelCount: number
  models?: ProviderModel[]
  lastTestAt?: string
  lastTestStatus?: string
  lastTestMessage?: string
  createdAt?: string
}

export interface ConnectionTestResult {
  success: boolean
  message?: string
  statusCode?: number
  elapsedMs?: number
  latencyMs?: number
  modelCount?: number
}

export interface BillingAccount {
  id: string
  name: string
  enabled: boolean
  status: string
  balance: number
  currency: string
  createdAt?: string
}

export interface ApiKey {
  id: string
  name: string
  prefix: string
  enabled: boolean
  status: string
  billingAccountId: string
  billingAccountName?: string
  allowedModelIds: string[]
  expiresAt?: string
  rpm?: number
  maxConcurrency?: number
  totalCostLimit?: number
  totalCostUsed?: number
  lastUsedAt?: string
  createdAt?: string
}

export interface CreatedApiKey extends ApiKey {
  secret: string
}

export interface UsageAttempt {
  id?: string
  attempt: number
  attemptNo?: number
  providerId?: string
  providerModelId?: string
  status?: string
  httpStatus?: number
  startedAt?: string
  completedAt?: string
  durationMs?: number
  error?: string
  errorCode?: string
  providerRequestId?: string
}

export interface UsageRequest {
  id: string
  requestId: string
  createdAt?: string
  accountId?: string
  accountName?: string
  apiKeyId?: string
  apiKeyName?: string
  providerId?: string
  providerName?: string
  model?: string
  publicModelName?: string
  providerModelId?: string
  providerModelIdSnapshot?: string
  endpoint?: string
  providerRequestId?: string
  status: string
  httpStatus?: number
  billingStatus: string
  inputTokens?: number
  cachedInputTokens?: number
  outputTokens?: number
  totalTokens?: number
  cost?: number
  costAmount?: number
  currency: string
  durationMs?: number
  error?: string
  errorCode?: string
  reasoningTokens?: number
  usageSource?: string
  firstTokenAt?: string
  completedAt?: string
  priceSnapshot?: ModelPrice
  attempts: UsageAttempt[]
}

export interface LedgerEntry {
  id: string
  createdAt?: string
  billingAccountId: string
  accountName?: string
  type: string
  amount: number
  balanceAfter?: number
  currency: string
  requestId?: string
  reference?: string
  reason?: string
  description?: string
  apiKeyId?: string
  createdBy?: string
}

export interface DashboardSummary {
  requests: number
  successCount: number
  tokens: number
  inputTokens: number
  outputTokens: number
  cost: number
  successRate?: number
  averageDurationMs?: number
  balance: number
  currency: string
  usageMissing: number
  pendingRequests: number
  activeProviders: number
  activeModelCount: number
  providerErrors: number
  catalogIssues: number
  catalogFetchedAt?: string
}

export interface TimeseriesPoint {
  timestamp: string
  requests: number
  tokens: number
  cost: number
  successRate?: number
}

export interface SalePriceInput {
  currency: string
  inputPerMillionTokens: number
  cachedInputPerMillionTokens: number
  outputPerMillionTokens: number
}

export interface SelectedModelInput extends SalePriceInput {
  catalogModelId?: string
  providerModelId: string
  publicName: string
  displayName?: string
  enabled: boolean
  capabilities: string[]
  supportsStreamUsage?: boolean
  contextWindow?: number
  maxInputTokens?: number
  maxOutputTokens?: number
  initializeSalePriceFromCatalog: boolean
}
