import type {
  Admin,
  ApiKey,
  BillingAccount,
  CatalogModel,
  CatalogProvider,
  CatalogStatus,
  CreatedApiKey,
  DashboardSummary,
  LedgerEntry,
  ModelPrice,
  Page,
  Provider,
  ProviderModel,
  TimeseriesPoint,
  UsageAttempt,
  UsageRequest,
} from './types'

type RecordValue = Record<string, unknown>

const asRecord = (value: unknown): RecordValue =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {}

const text = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback

const optionalText = (value: unknown) => (value === undefined || value === null ? undefined : text(value))

const numeric = (value: unknown, fallback = 0) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

const optionalNumeric = (value: unknown) => (value === undefined || value === null ? undefined : numeric(value))

const bool = (value: unknown, fallback = false) => {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

const strings = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map((item) => text(item)).filter(Boolean)
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .filter(([, enabled]) => enabled === true)
      .map(([key]) => key)
  }
  return []
}

const pick = (record: RecordValue, keys: string[]) => {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key]
  }
  return undefined
}

export function normalizeList<T>(payload: unknown, mapper: (value: unknown) => T): Page<T> {
  if (Array.isArray(payload)) return { items: payload.map(mapper), nextCursor: null }
  const root = asRecord(payload)
  const data = asRecord(root.data)
  const pagination = { ...asRecord(root.pagination), ...asRecord(root.pageInfo), ...asRecord(root.meta) }
  const rawItems = [root.items, root.results, root.points, root.data, data.items, data.results, data.points].find(Array.isArray)
  const items = Array.isArray(rawItems) ? rawItems.map(mapper) : []
  return {
    items,
    nextCursor:
      optionalText(pick(root, ['nextCursor', 'continuationToken'])) ||
      optionalText(pick(data, ['nextCursor', 'continuationToken'])) ||
      optionalText(pick(pagination, ['nextCursor', 'continuationToken'])) ||
      null,
    total: optionalNumeric(pick(root, ['total', 'totalCount'])) ?? optionalNumeric(pick(pagination, ['total', 'totalCount'])),
  }
}

export function normalizeAdmin(value: unknown): Admin {
  const wrapper = asRecord(value)
  const root = Object.keys(asRecord(wrapper.data)).length ? asRecord(wrapper.data) : wrapper
  const item = Object.keys(asRecord(root.admin)).length ? asRecord(root.admin) : Object.keys(asRecord(root.user)).length ? asRecord(root.user) : root
  return {
    id: text(item.id, 'admin'),
    username: text(pick(item, ['username', 'userName', 'name']), 'admin'),
    displayName: optionalText(pick(item, ['displayName', 'display_name'])),
    role: optionalText(item.role),
  }
}

export function normalizeCatalogProvider(value: unknown): CatalogProvider {
  const item = asRecord(value)
  const compatibility = text(item.compatibility, 'manual_required') as CatalogProvider['compatibility']
  return {
    id: text(item.id),
    name: text(item.name, text(item.id)),
    doc: optionalText(pick(item, ['doc', 'documentation', 'docUrl'])),
    baseUrl: optionalText(pick(item, ['baseUrl', 'api', 'apiEndpoint', 'endpoint'])),
    npm: optionalText(item.npm),
    env: strings(item.env),
    compatibility: ['openai', 'openai_compatible', 'manual_required'].includes(compatibility)
      ? compatibility
      : 'manual_required',
    modelCount: optionalNumeric(pick(item, ['modelCount', 'modelsCount'])),
    description: optionalText(item.description),
  }
}

export function normalizeCatalogModel(value: unknown): CatalogModel {
  const item = asRecord(value)
  const cost = asRecord(pick(item, ['cost', 'referenceCost', 'referencePrice']))
  const limits = asRecord(item.limit)
  const capabilities = new Set(strings(item.capabilities))
  if (bool(item.toolCall)) capabilities.add('tools')
  if (bool(item.reasoning)) capabilities.add('reasoning')
  const modalities = strings(item.modalities).length
    ? strings(item.modalities)
    : [...new Set([...strings(item.inputModalities), ...strings(item.outputModalities)])]
  return {
    id: text(pick(item, ['catalogModelId', 'id'])),
    providerModelId: text(pick(item, ['providerModelId', 'modelId', 'id'])),
    canonicalModelId: optionalText(item.canonicalModelId),
    name: text(item.name, text(pick(item, ['providerModelId', 'modelId', 'id']))),
    capabilities: [...capabilities],
    modalities,
    contextLimit: optionalNumeric(pick(item, ['contextLimit', 'contextWindow', 'context'])) ?? optionalNumeric(limits.context),
    maxInputTokens: optionalNumeric(item.maxInputTokens),
    outputLimit: optionalNumeric(pick(item, ['outputLimit', 'maxOutput', 'maxOutputTokens'])) ?? optionalNumeric(limits.output),
    cost: {
      input: optionalNumeric(pick(cost, ['input', 'inputPerMillion', 'inputPerMillionTokens'])),
      cachedInput: optionalNumeric(pick(cost, ['cachedInput', 'cacheRead', 'cache_read', 'cachedInputPerMillionTokens'])),
      output: optionalNumeric(pick(cost, ['output', 'outputPerMillion', 'outputPerMillionTokens'])),
    },
    currency: text(pick(cost, ['currency']) ?? item.currency, 'USD'),
    source: optionalText(item.source),
    selected: typeof item.selected === 'boolean' ? item.selected : undefined,
    inCatalog: typeof item.inCatalog === 'boolean' ? item.inCatalog : undefined,
    inProviderApi: typeof item.inProviderApi === 'boolean' ? item.inProviderApi : undefined,
  }
}

export function normalizeAvailableModel(value: unknown): CatalogModel {
  const item = asRecord(value)
  const catalog = asRecord(item.catalogModel)
  const providerModelId = text(item.providerModelId)
  const model = normalizeCatalogModel({
    ...catalog,
    id: pick(catalog, ['id']) || providerModelId,
    providerModelId,
    source: item.source,
  })
  return {
    ...model,
    name: text(item.name, model.name),
    selected: bool(item.selected),
    inCatalog: bool(item.inCatalog),
    inProviderApi: bool(item.inProviderApi),
  }
}

export function normalizePrice(value: unknown): ModelPrice {
  const item = asRecord(value)
  return {
    id: text(item.id),
    currency: text(item.currency, 'USD'),
    inputPerMillionTokens: numeric(pick(item, ['inputPerMillionTokens', 'inputPerMillion', 'inputPrice', 'input'])),
    cachedInputPerMillionTokens: numeric(
      pick(item, ['cachedInputPerMillionTokens', 'cachedInputPerMillion', 'cachedInputPrice', 'cacheRead', 'cachedInput']),
    ),
    outputPerMillionTokens: numeric(pick(item, ['outputPerMillionTokens', 'outputPerMillion', 'outputPrice', 'output'])),
    effectiveFrom: optionalText(pick(item, ['effectiveFrom', 'validFrom', 'startsAt'])),
    effectiveTo: optionalText(pick(item, ['effectiveTo', 'validTo', 'endsAt', 'closedAt'])),
    createdAt: optionalText(item.createdAt),
    isCurrent: bool(pick(item, ['isCurrent', 'current', 'active']), !pick(item, ['effectiveTo', 'validTo', 'endsAt', 'closedAt'])),
  }
}

export function normalizeProviderModel(value: unknown): ProviderModel {
  const item = asRecord(value)
  const rawPrice = pick(item, ['currentPrice', 'salePrice', 'activePrice'])
  const status = text(item.status, 'active')
  const supportsChat = bool(item.supportsChat, true)
  const supportsResponses = bool(item.supportsResponses)
  const supportsEmbeddings = bool(item.supportsEmbeddings)
  const capabilityRecord = asRecord(item.capabilities)
  const inputModalities = strings(item.inputModalities ?? capabilityRecord.inputModalities)
  const outputModalities = strings(item.outputModalities ?? capabilityRecord.outputModalities)
  const capabilities = new Set(strings(item.capabilities))
  if (supportsChat) capabilities.add('chat')
  if (supportsResponses) capabilities.add('responses')
  if (supportsEmbeddings) capabilities.add('embeddings')
  const displayName = optionalText(pick(item, ['displayName', 'name']))
  return {
    id: text(pick(item, ['id', 'providerModelId'])),
    providerId: text(item.providerId),
    providerModelId: text(pick(item, ['providerModelId', 'modelId', 'id'])),
    catalogModelId: optionalText(pick(item, ['catalogModelId', 'canonicalModelId'])),
    publicName: text(pick(item, ['publicName', 'name']), text(pick(item, ['providerModelId', 'modelId', 'id']))),
    displayName,
    name: displayName,
    enabled: bool(item.enabled, status !== 'disabled'),
    status,
    capabilities: [...capabilities],
    modalities: strings(item.modalities).length ? strings(item.modalities) : [...inputModalities, ...outputModalities],
    inputModalities,
    outputModalities,
    toolCall: bool(item.toolCall ?? capabilityRecord.toolCall),
    reasoning: bool(item.reasoning ?? capabilityRecord.reasoning),
    supportsChat,
    supportsResponses,
    supportsEmbeddings,
    supportsStreamUsage: bool(item.supportsStreamUsage, true),
    contextLimit: optionalNumeric(pick(item, ['contextLimit', 'contextWindow', 'context'])),
    maxInputTokens: optionalNumeric(item.maxInputTokens),
    outputLimit: optionalNumeric(pick(item, ['outputLimit', 'maxOutput', 'maxOutputTokens'])),
    currentPrice: rawPrice ? normalizePrice(rawPrice) : undefined,
    createdAt: optionalText(item.createdAt),
  }
}

export function normalizeProvider(value: unknown): Provider {
  const item = asRecord(value)
  const models = Array.isArray(item.models) ? item.models.map(normalizeProviderModel) : undefined
  const status = text(item.status, bool(item.enabled, true) ? 'active' : 'disabled')
  return {
    id: text(item.id),
    providerId: text(pick(item, ['providerId', 'slug']), text(item.id)),
    catalogProviderId: optionalText(item.catalogProviderId),
    name: text(item.name, text(item.id)),
    baseUrl: text(pick(item, ['baseUrl', 'api', 'endpoint'])),
    enabled: bool(item.enabled, !['disabled', 'inactive', 'revoked'].includes(status)),
    status,
    credentialMasked: optionalText(pick(item, ['credentialMasked', 'maskedCredential', 'credentialHint'])) || (bool(item.hasCredential) ? '已配置' : undefined),
    hasCredential: bool(item.hasCredential),
    authHeader: optionalText(pick(item, ['authHeaderName', 'authHeader', 'authorizationHeader'])),
    authScheme: optionalText(item.authScheme),
    organization: optionalText(item.organization),
    project: optionalText(item.project),
    connectTimeoutMs: optionalNumeric(item.connectTimeoutMs) ?? (optionalNumeric(item.connectTimeoutSeconds) === undefined ? undefined : optionalNumeric(item.connectTimeoutSeconds)! * 1000),
    responseTimeoutMs: optionalNumeric(item.responseTimeoutMs) ?? (optionalNumeric(item.responseTimeoutSeconds) === undefined ? undefined : optionalNumeric(item.responseTimeoutSeconds)! * 1000),
    maxConcurrentRequests: optionalNumeric(pick(item, ['maxConcurrentRequests', 'maxConcurrency'])),
    connectTimeoutSeconds: optionalNumeric(pick(item, ['connectTimeoutSeconds', 'connectionTimeoutSeconds'])) ?? (optionalNumeric(item.connectTimeoutMs) === undefined ? undefined : optionalNumeric(item.connectTimeoutMs)! / 1000),
    responseTimeoutSeconds: optionalNumeric(pick(item, ['responseTimeoutSeconds', 'requestTimeoutSeconds'])) ?? (optionalNumeric(item.responseTimeoutMs) === undefined ? undefined : optionalNumeric(item.responseTimeoutMs)! / 1000),
    maxConcurrency: optionalNumeric(pick(item, ['maxConcurrency', 'maxConcurrentRequests'])),
    modelCount: numeric(pick(item, ['modelCount', 'modelsCount']), models?.length ?? 0),
    models,
    lastTestAt: optionalText(pick(item, ['lastTestAt', 'lastTestedAt'])),
    lastTestStatus: optionalText(pick(item, ['lastTestStatus', 'healthStatus'])),
    lastTestMessage: optionalText(pick(item, ['lastTestMessage', 'healthMessage'])),
    createdAt: optionalText(item.createdAt),
  }
}

export function normalizeAccount(value: unknown): BillingAccount {
  const item = asRecord(value)
  const status = text(item.status, bool(item.enabled, true) ? 'active' : 'disabled')
  return {
    id: text(item.id),
    name: text(item.name),
    enabled: bool(item.enabled, status !== 'disabled'),
    status,
    balance: numeric(pick(item, ['balance', 'currentBalance', 'availableBalance'])),
    currency: text(item.currency, 'USD'),
    createdAt: optionalText(item.createdAt),
  }
}

export function normalizeApiKey(value: unknown): ApiKey {
  const item = asRecord(value)
  const status = text(item.status, bool(item.enabled, true) ? 'active' : 'disabled')
  return {
    id: text(item.id),
    name: text(item.name),
    prefix: text(pick(item, ['prefix', 'keyPrefix', 'maskedKey']), 'rf_••••••••'),
    enabled: bool(item.enabled, !['disabled', 'revoked', 'inactive'].includes(status)),
    status,
    billingAccountId: text(pick(item, ['accountId', 'billingAccountId'])),
    billingAccountName: optionalText(pick(item, ['billingAccountName', 'accountName'])),
    allowedModelIds: strings(pick(item, ['modelIds', 'allowedModelIds', 'providerModelIds'])),
    expiresAt: optionalText(pick(item, ['expiresAt', 'expires_at'])),
    rpm: optionalNumeric(pick(item, ['rpmLimit', 'rpm', 'requestsPerMinute'])),
    maxConcurrency: optionalNumeric(pick(item, ['maxConcurrentRequests', 'maxConcurrency'])),
    totalCostLimit: optionalNumeric(pick(item, ['quotaLimit', 'totalCostLimit', 'costLimit', 'quota'])),
    totalCostUsed: optionalNumeric(pick(item, ['quotaUsed', 'totalCostUsed', 'costUsed', 'usedCost'])),
    lastUsedAt: optionalText(item.lastUsedAt),
    createdAt: optionalText(item.createdAt),
  }
}

export function normalizeCreatedApiKey(value: unknown): CreatedApiKey {
  const root = asRecord(value)
  const item = Object.keys(asRecord(root.apiKey)).length ? { ...asRecord(root.apiKey), secret: pick(root, ['secret', 'key', 'plaintextKey']) } : root
  return { ...normalizeApiKey(item), secret: text(pick(item, ['secret', 'key', 'plaintextKey'])) }
}

export function normalizeUsage(value: unknown): UsageRequest {
  const item = asRecord(value)
  const account = asRecord(item.account)
  const apiKey = asRecord(item.apiKey)
  const provider = asRecord(item.provider)
  const inputTokens = optionalNumeric(pick(item, ['inputTokens', 'promptTokens']))
  const outputTokens = optionalNumeric(pick(item, ['outputTokens', 'completionTokens']))
  const publicModelName = optionalText(pick(item, ['publicModelName', 'model', 'publicName']))
  const providerModelIdSnapshot = optionalText(pick(item, ['providerModelIdSnapshot', 'providerModelId']))
  const costAmount = optionalNumeric(pick(item, ['costAmount', 'cost', 'amount', 'totalCost']))
  const errorCode = optionalText(pick(item, ['errorCode', 'error', 'errorMessage', 'failureReason']))
  return {
    id: text(pick(item, ['id', 'requestId'])),
    requestId: text(pick(item, ['requestId', 'id'])),
    createdAt: optionalText(pick(item, ['startedAt', 'createdAt', 'timestamp'])),
    accountId: optionalText(pick(item, ['accountId', 'billingAccountId']) ?? account.id),
    accountName: optionalText(pick(item, ['accountName', 'billingAccountName']) ?? account.name),
    apiKeyId: optionalText(item.apiKeyId ?? apiKey.id),
    apiKeyName: optionalText(pick(item, ['apiKeyName', 'keyName']) ?? apiKey.name),
    providerId: optionalText(item.providerId ?? provider.id),
    providerName: optionalText(pick(item, ['providerName']) ?? provider.name),
    model: publicModelName,
    publicModelName,
    providerModelId: optionalText(item.providerModelId),
    providerModelIdSnapshot,
    endpoint: optionalText(item.endpoint),
    providerRequestId: optionalText(item.providerRequestId),
    status: text(item.status, 'unknown'),
    httpStatus: optionalNumeric(pick(item, ['httpStatus', 'statusCode'])),
    billingStatus: text(pick(item, ['billingStatus', 'billing_status']), 'unknown'),
    inputTokens,
    cachedInputTokens: optionalNumeric(pick(item, ['cachedInputTokens', 'cacheReadTokens'])),
    outputTokens,
    reasoningTokens: optionalNumeric(item.reasoningTokens),
    totalTokens: optionalNumeric(item.totalTokens) ?? (inputTokens ?? 0) + (outputTokens ?? 0),
    cost: costAmount,
    costAmount,
    currency: text(item.currency, 'USD'),
    durationMs: optionalNumeric(pick(item, ['durationMs', 'latencyMs', 'elapsedMs'])),
    error: errorCode,
    errorCode,
    usageSource: optionalText(item.usageSource),
    firstTokenAt: optionalText(item.firstTokenAt),
    completedAt: optionalText(item.completedAt),
    attempts: [],
  }
}

export function normalizeUsageAttempt(value: unknown, index = 0): UsageAttempt {
  const item = asRecord(value)
  const httpStatus = optionalNumeric(pick(item, ['httpStatus', 'statusCode']))
  const errorCode = optionalText(pick(item, ['errorCode', 'error', 'errorMessage']))
  const attemptNo = numeric(pick(item, ['attemptNo', 'attempt']), index + 1)
  return {
    id: optionalText(item.id),
    attempt: attemptNo,
    attemptNo,
    providerId: optionalText(item.providerId),
    providerModelId: optionalText(item.providerModelId),
    status: optionalText(item.status) || (errorCode || (httpStatus !== undefined && httpStatus >= 400) ? 'failed' : httpStatus !== undefined ? 'success' : 'pending'),
    httpStatus,
    startedAt: optionalText(item.startedAt),
    completedAt: optionalText(item.completedAt),
    durationMs: optionalNumeric(item.durationMs),
    error: errorCode,
    errorCode,
    providerRequestId: optionalText(item.providerRequestId),
  }
}

export function normalizeUsageDetail(value: unknown): UsageRequest {
  const root = asRecord(value)
  const request = Object.keys(asRecord(root.request)).length ? normalizeUsage(root.request) : normalizeUsage(root)
  const attempts = Array.isArray(root.attempts) ? root.attempts.map((attempt, index) => normalizeUsageAttempt(attempt, index)) : request.attempts
  const price = pick(root, ['price', 'priceSnapshot', 'salePriceSnapshot'])
  return { ...request, attempts, priceSnapshot: price ? normalizePrice(price) : request.priceSnapshot }
}

export function normalizeLedger(value: unknown): LedgerEntry {
  const item = asRecord(value)
  const account = asRecord(item.account)
  return {
    id: text(item.id),
    createdAt: optionalText(item.createdAt),
    billingAccountId: text(pick(item, ['billingAccountId', 'accountId']) ?? account.id),
    accountName: optionalText(pick(item, ['accountName', 'billingAccountName']) ?? account.name),
    type: text(pick(item, ['type', 'entryType']), 'adjustment'),
    amount: numeric(item.amount),
    balanceAfter: optionalNumeric(pick(item, ['balanceAfter', 'resultingBalance'])),
    currency: text(item.currency, 'USD'),
    requestId: optionalText(item.requestId),
    reference: optionalText(pick(item, ['reference', 'referenceId'])),
    reason: optionalText(item.reason),
    description: optionalText(pick(item, ['description', 'memo'])),
    apiKeyId: optionalText(item.apiKeyId),
    createdBy: optionalText(pick(item, ['createdBy', 'operator'])),
  }
}

export function normalizeSummary(value: unknown): DashboardSummary {
  const root = asRecord(value)
  const item = Object.keys(asRecord(root.summary)).length ? asRecord(root.summary) : root
  const requests = numeric(pick(item, ['requests', 'totalRequests', 'requestCount']))
  const successCount = numeric(pick(item, ['successCount']))
  const inputTokens = numeric(item.inputTokens)
  const outputTokens = numeric(item.outputTokens)
  const rate = optionalNumeric(item.successRate) ?? (requests > 0 ? (successCount / requests) * 100 : undefined)
  return {
    requests,
    successCount,
    tokens: numeric(pick(item, ['tokens', 'totalTokens', 'tokenCount']), inputTokens + outputTokens),
    inputTokens,
    outputTokens,
    cost: numeric(pick(item, ['cost', 'totalCost', 'totalAmount'])),
    successRate: rate === undefined ? undefined : rate <= 1 && successCount === 0 ? rate * 100 : rate,
    averageDurationMs: optionalNumeric(item.averageDurationMs),
    balance: numeric(pick(item, ['balance', 'totalBalance', 'accountsBalance'])),
    currency: text(item.currency, 'USD'),
    usageMissing: numeric(pick(item, ['usageMissing', 'usageMissingCount'])),
    pendingRequests: numeric(pick(item, ['pendingRequests', 'pendingCount'])),
    activeProviders: numeric(pick(item, ['activeProviders', 'healthyProviders', 'providerCount'])),
    activeModelCount: numeric(item.activeModelCount),
    providerErrors: numeric(pick(item, ['providerErrors', 'unhealthyProviders'])),
    catalogIssues: numeric(pick(item, ['catalogIssues', 'catalogErrorCount'])),
    catalogFetchedAt: optionalText(item.catalogFetchedAt),
  }
}

export function normalizeTimeseries(value: unknown): TimeseriesPoint[] {
  return normalizeList<unknown>(value, (item) => item).items.map((point) => {
    const item = asRecord(point)
    const rate = optionalNumeric(item.successRate)
    return {
      timestamp: text(pick(item, ['timestamp', 'time', 'date', 'bucket', 'period'])),
      requests: numeric(pick(item, ['requests', 'requestCount'])),
      tokens: numeric(pick(item, ['tokens', 'totalTokens']), numeric(item.inputTokens) + numeric(item.outputTokens)),
      cost: numeric(pick(item, ['cost', 'costAmount', 'totalCost'])),
      successRate: rate === undefined ? undefined : rate <= 1 ? rate * 100 : rate,
    }
  })
}

export function normalizeCatalogStatus(value: unknown): CatalogStatus {
  const root = asRecord(value)
  const item = Object.keys(asRecord(root.status)).length ? asRecord(root.status) : root
  const error = optionalText(pick(item, ['error', 'lastError', 'message']))
  return {
    snapshotAt: optionalText(pick(item, ['snapshotAt', 'fetchedAt', 'catalogFetchedAt', 'lastSuccessAt'])),
    lastAttemptAt: optionalText(pick(item, ['lastAttemptAt', 'lastSyncAt'])),
    status: optionalText(pick(item, ['status', 'lastSyncStatus', 'result'])) || (error ? 'error' : bool(item.hasSnapshot) ? 'ready' : 'pending'),
    hash: optionalText(pick(item, ['hash', 'contentHash'])),
    error,
    providerCount: optionalNumeric(pick(item, ['providerCount', 'providersCount'])),
    modelCount: optionalNumeric(pick(item, ['modelCount', 'modelsCount'])),
    changed: typeof root.changed === 'boolean' ? root.changed : typeof item.changed === 'boolean' ? item.changed : undefined,
  }
}
