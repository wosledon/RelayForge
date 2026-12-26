export class ApiError extends Error {
  status: number
  title?: string
  errors?: Record<string, string[]>
  requestId?: string

  constructor(
    message: string,
    status: number,
    options: { title?: string; errors?: Record<string, string[]>; requestId?: string } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.title = options.title
    this.errors = options.errors
    this.requestId = options.requestId
  }
}

const API_BASE = '/api/v1'
const UNAUTHORIZED_EVENT = 'relayforge:unauthorized'
let accessToken: string | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function getAccessToken() {
  return accessToken
}

export function onUnauthorized(listener: () => void) {
  window.addEventListener(UNAUTHORIZED_EVENT, listener)
  return () => window.removeEventListener(UNAUTHORIZED_EVENT, listener)
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  timeoutMs?: number
  skipAuth?: boolean
}

function errorMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object') return fallback
  const value = payload as Record<string, unknown>
  const detail = typeof value.detail === 'string' ? value.detail : undefined
  const message = typeof value.message === 'string' ? value.message : undefined
  const title = typeof value.title === 'string' ? value.title : undefined
  return detail || message || title || fallback
}

async function parseError(response: Response) {
  const fallback = `请求失败（HTTP ${response.status}）`
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    payload = undefined
  }
  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {}
  const rawErrors = record.errors
  const errors =
    rawErrors && typeof rawErrors === 'object'
      ? Object.fromEntries(
          Object.entries(rawErrors).map(([key, value]) => [
            key,
            Array.isArray(value) ? value.map(String) : [String(value)],
          ]),
        )
      : undefined
  return new ApiError(errorMessage(payload, fallback), response.status, {
    title: typeof record.title === 'string' ? record.title : undefined,
    errors,
    requestId: response.headers.get('X-RelayForge-Request-Id') || undefined,
  })
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, timeoutMs = 20_000, skipAuth = false, headers, signal, ...init } = options
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort('timeout'), timeoutMs)
  const abort = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort', abort, { once: true })

  try {
    const requestHeaders = new Headers(headers)
    requestHeaders.set('Accept', 'application/json')
    if (body !== undefined) requestHeaders.set('Content-Type', 'application/json')
    if (!skipAuth && accessToken) requestHeaders.set('Authorization', `Bearer ${accessToken}`)

    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })

    if (!response.ok) {
      if (response.status === 401 && !skipAuth && accessToken) {
        setAccessToken(null)
        window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
      }
      throw await parseError(response)
    }
    if (response.status === 204) return undefined as T
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (controller.signal.aborted && !signal?.aborted) {
      throw new ApiError('请求超时，请检查服务连接后重试', 408)
    }
    if (error instanceof TypeError) {
      throw new ApiError('无法连接 RelayForge 服务，请检查网络或服务状态', 0)
    }
    throw error
  } finally {
    window.clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
  }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, body, method: 'POST' }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, body, method: 'PATCH' }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, body, method: 'PUT' }),
}

export function queryString(values: Record<string, string | number | boolean | undefined | null>) {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  })
  const query = params.toString()
  return query ? `?${query}` : ''
}

export function idempotencyHeaders(key: string) {
  return { 'Idempotency-Key': key }
}
