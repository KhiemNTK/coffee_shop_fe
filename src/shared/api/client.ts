import { z } from 'zod'
import { i18n, currentLanguage } from '../i18n/index.js'

export class ApiError extends Error {
  readonly receivedAt = Date.now()
  readonly status: number
  readonly code?: string
  readonly requestId?: string
  readonly serverMessage?: string
  readonly validationIssues?: string[]
  readonly retryAt?: number
  readonly details?: unknown
  constructor(
    status: number,
    code?: string,
    requestId?: string,
    serverMessage?: string,
    validationIssues?: string[],
    retryAt?: number,
    details?: unknown
  ) {
    super(serverMessage || 'API request failed')
    this.status = status
    this.code = code
    this.requestId = requestId
    this.serverMessage = serverMessage
    this.validationIssues = validationIssues
    this.retryAt = retryAt
    this.details = details
  }
}

function retryDeadline(value: string | null) {
  if (!value?.trim()) return undefined
  const now = Date.now()
  const delay = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - now
  if (!Number.isFinite(delay) || delay <= 0) return undefined
  return now + Math.min(delay, 3_600_000)
}

let sessionRequests = new AbortController()
let refreshFlight: Promise<void> | undefined
export const sessionEvents = new EventTarget()

export function resetSessionRequests() {
  sessionRequests.abort()
  sessionRequests = new AbortController()
}

function csrfToken(cookieName = 'csrfToken') {
  return (
    document.cookie
      .split('; ')
      .find((value) => value.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1) ?? ''
  )
}

export function hasAuthSession(): boolean {
  if (typeof document === 'undefined') return false
  return Boolean(csrfToken())
}

export function withSessionLock<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks
    ? (navigator.locks.request('coffee-shop-auth', task) as Promise<T>)
    : task()
}

async function http(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  signal: AbortSignal,
  body?: unknown,
  timeoutMs = 10_000
) {
  const headers = new Headers({ Accept: 'application/json', 'Accept-Language': currentLanguage() })
  const multipart = body instanceof FormData
  if (method !== 'GET') {
    if (!multipart) headers.set('Content-Type', 'application/json')
    const csrf = csrfToken(path.startsWith('/customers/') ? 'customerCsrfToken' : 'csrfToken')
    if (csrf) headers.set('X-CSRF-Token', csrf)
  }
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers,
    credentials: 'include',
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
  })
  if (response.headers.get('cf-mitigated') === 'challenge') {
    throw new ApiError(503, 'CLOUDFLARE_CHALLENGE', response.headers.get('cf-ray') ?? undefined)
  }
  if (!response.ok) {
    const error = z
      .object({
        code: z.string().optional(),
        requestId: z.string().optional(),
        message: z.string().optional(),
        errors: z.array(z.object({ message: z.string() })).nullish(),
        details: z.unknown().optional(),
      })
      .safeParse(await response.json().catch(() => null))
    const serverMessage = error.success
      ? error.data.errors?.[0]?.message ||
        (typeof error.data.message === 'string' ? error.data.message : undefined)
      : undefined
    throw new ApiError(
      response.status,
      error.success ? error.data.code : undefined,
      response.headers.get('x-request-id') ?? (error.success ? error.data.requestId : undefined),
      serverMessage,
      undefined,
      retryDeadline(response.headers.get('retry-after')),
      error.success ? error.data.details : undefined
    )
  }
  return response
}

function refresh(observedCsrf: string, sessionSignal: AbortSignal) {
  if (!refreshFlight) {
    const flight = withSessionLock(async () => {
      sessionSignal.throwIfAborted()
      // Another tab may already have rotated this shared cookie while we waited.
      if (csrfToken() !== observedCsrf) return
      if (!observedCsrf) throw new ApiError(401)
      const response = await http('/auth/refresh', 'POST', sessionSignal, {})
      z.object({ errors: z.null() }).parse(await response.json())
    })
    refreshFlight = flight
    void flight
      .finally(() => {
        if (refreshFlight === flight) refreshFlight = undefined
      })
      .catch(() => {})
  }
  return refreshFlight
}

async function requestResponse(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  signal: AbortSignal | undefined,
  authenticated: boolean,
  body?: unknown,
  timeoutMs = 10_000
): Promise<{ response: Response; signal: AbortSignal }> {
  const sessionSignal = sessionRequests.signal
  const activeSignal = signal ?? new AbortController().signal
  const combined = authenticated ? AbortSignal.any([activeSignal, sessionSignal]) : activeSignal
  const observedCsrf = csrfToken()
  let response: Response
  try {
    try {
      response = await http(path, method, combined, body, timeoutMs)
    } catch (error) {
      if (!authenticated || !(error instanceof ApiError) || error.status !== 401) throw error
      await refresh(observedCsrf, sessionSignal)
      combined.throwIfAborted()
      response = await http(path, method, combined, body, timeoutMs)
    }
  } catch (error) {
    if (authenticated && !sessionSignal.aborted && error instanceof ApiError && error.status === 401)
      sessionEvents.dispatchEvent(new Event('expired'))
    if (
      authenticated &&
      !path.startsWith('/auth/') &&
      error instanceof ApiError &&
      error.status === 403
    )
      sessionEvents.dispatchEvent(new Event('forbidden'))
    throw error
  }
  return { response, signal: combined }
}

async function request<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  schema: z.ZodType<T>,
  signal: AbortSignal | undefined,
  authenticated: boolean,
  body?: unknown,
  timeoutMs = 10_000
): Promise<T> {
  const result = await requestResponse(path, method, signal, authenticated, body, timeoutMs)
  const parsed = z
    .object({ data: schema, errors: z.null() })
    .safeParse(await result.response.json())
  if (!parsed.success) {
    throw new ApiError(
      502,
      'CLIENT_RESPONSE_INVALID',
      result.response.headers.get('x-request-id') ?? undefined,
      'Phản hồi không hợp lệ. Vui lòng kiểm tra trạng thái giao dịch trước khi thử lại.',
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.code}`)
    )
  }
  result.signal.throwIfAborted()
  return parsed.data.data
}

export async function apiDownload(path: string, signal?: AbortSignal): Promise<Blob> {
  const result = await requestResponse(path, 'GET', signal, true)
  const blob = await result.response.blob()
  result.signal.throwIfAborted()
  return blob
}

export function apiGet<T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
  authenticated = false
): Promise<T> {
  return request(path, 'GET', schema, signal, authenticated)
}

export function apiMutate<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  schema: z.ZodType<T>,
  body?: unknown,
  signal?: AbortSignal,
  authenticated = true,
  timeoutMs = 10_000
): Promise<T> {
  return request(path, method, schema, signal, authenticated, body, timeoutMs)
}

// No automatic retries for auth commands, including timeout and 401.
export async function authCommand(
  path:
    | '/auth/sign-in'
    | '/auth/sign-up'
    | '/auth/google'
    | '/auth/logout'
    | '/auth/google/link'
    | '/auth/google/unlink',
  body: unknown,
  schema: z.ZodType = z.unknown()
) {
  const accountMutation = path === '/auth/google/link' || path === '/auth/google/unlink'
  const observedCsrf = csrfToken()
  return withSessionLock(async () => {
    // Another tab may have changed the shared cookies while this command waited.
    if (accountMutation && observedCsrf !== csrfToken()) throw new ApiError(401)
    resetSessionRequests()
    const response = await http(path, 'POST', sessionRequests.signal, body)
    // Validate the success envelope, but discard token data rather than caching it.
    const result = z
      .object({ errors: z.null(), data: schema })
      .safeParse(await response.json().catch(() => null))
    if (!result.success) {
      throw new ApiError(
        502,
        'CLIENT_RESPONSE_INVALID',
        response.headers.get('x-request-id') ?? undefined
      )
    }
  })
}

export function errorMessage(error: unknown) {
  const translate = i18n.t.bind(i18n)
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === 'TimeoutError')
  )
    return translate('error.connection')
  if (error instanceof Error && !(error instanceof ApiError) && error.message) return error.message
  if (!(error instanceof ApiError)) return translate('error.connection')
  if (error.code === 'CLOUDFLARE_CHALLENGE') return translate('error.cloudflareChallenge')
  if (error.code === 'AUTH_ORIGIN_NOT_ALLOWED' || error.code === 'AUTH_JSON_REQUIRED')
    return translate('auth.requestNotAllowed')
  if (error.code === 'GOOGLE_UNAVAILABLE') return translate('auth.googleServiceUnavailable')
  if (error.code === 'GOOGLE_EMAIL_MISMATCH') return translate('auth.googleEmailMismatch')
  if (error.code === 'GOOGLE_ALREADY_LINKED') return translate('auth.googleAlreadyLinked')
  if (error.code === 'GOOGLE_LINK_CHANGED') return translate('auth.googleLinkChanged')
  if (error.code === 'TURNSTILE_REQUIRED') return translate('auth.verificationRequired')
  if (error.code === 'TURNSTILE_EXPIRED') return translate('auth.verificationExpired')
  if (error.code === 'TURNSTILE_INVALID') return translate('auth.verificationFailed')
  if (error.code === 'TURNSTILE_UNAVAILABLE') return translate('auth.verificationUnavailable')
  if (error.code === 'ONLINE_ORDER_RECOVERY_NOT_FOUND')
    return translate('takeaway.recoveryNotFound')
  if (error.code === 'ONLINE_ORDER_PICKUP_REQUIRED') return translate('takeaway.posManaged')
  if (error.code === 'ONLINE_ORDER_PENDING_RECOVERY')
    return translate('takeaway.pendingRecoveryInfo')
  if (error.code === 'CLIENT_RESPONSE_INVALID') return translate('error.invalidResponse')
  if (error.code === 'AUTHORIZATION_CHANGED') return translate('permissions.changed')
  if (error.code === 'TRANSACTION_CONFLICT') return translate('error.transactionConflict')
  if (error.code === 'DATABASE_BUSY') return translate('error.databaseBusy')
  if (error.code === 'ROLE_IN_USE') return translate('roles.inUse')
  if (error.code === 'ROLE_CHANGED') return translate('roles.changed')
  if (error.code === 'CASH_HANDOVER_FUND_BUSY') return translate('cash.handoverFundBusy')
  if (error.code === 'POSITION_IN_USE') return translate('positions.inUse')
  if (error.code === 'PRINT_JOB_REQUIRES_REVIEW') return translate('receipt.status.REQUIRES_REVIEW')
  if (error.code === 'IMAGE_UPLOAD_DISABLED') return translate('menu.image.disabled')
  if (error.code === 'IMAGE_STORAGE_UNAVAILABLE') return translate('menu.image.unavailable')
  if (error.code === 'IMAGE_UPLOAD_INVALID') return translate('menu.image.invalid')
  if (error.code === 'IMAGE_UPLOAD_NOT_AVAILABLE') return translate('menu.image.expired')
  if (error.code === 'IMAGE_UPLOAD_TOO_LARGE') return translate('menu.image.tooLarge')
  if (error.code === 'WISHLIST_LIMIT_REACHED') return translate('wishlist.limit')
  if (error.code === 'CUSTOMER_SESSION_CHANGED') return translate('wishlist.accountChanged')
  if (error.code === 'CASHIER_SHIFT_CHANGED') return translate('error.shiftChanged')
  if (error.code === 'DINING_TABLE_UNAVAILABLE') return translate('pos.tableUnavailable')
  if (error.code === 'DINING_TABLE_DELETE_BLOCKED') return translate('pos.tableDeleteBlocked')
  if (error.status === 400 && error.message === 'Check-in opens 30 minutes before the reservation.')
    return translate('reservation.checkInTooEarly')
  if (error.code === 'SHIFT_CLOSE_PENDING_EXPENSES') return translate('cash.closePendingExpenses')
  if (error.code === 'SHIFT_CLOSE_PENDING_PAYMENTS') return translate('cash.closePendingPayments')
  if (error.code === 'SHIFT_EMPLOYEE_ALREADY_OPEN') return translate('cash.employeeShiftAlreadyOpen')
  if (error.code === 'SHIFT_FUND_ALREADY_OPEN') return translate('cash.fundShiftAlreadyOpen')
  if (error.code === 'SHIFT_FUND_PENDING_HANDOVER') return translate('cash.fundShiftPendingHandover')
  if (error.code === 'SHIFT_CLOSE_ACTIVE_SESSIONS') return translate('cash.closeActiveSessions')
  if (error.code === 'SHIFT_CLOSING_NOTE_REQUIRED') return translate('cash.closeNoteRequired')
  if (error.code === 'CASH_COMMAND_LEGACY') return translate('error.legacyCashCommand')
  if (error.code === 'EQUIPMENT_CHANGED') return translate('error.equipmentChanged')
  if (error.code === 'CASHIER_SHIFT_REQUIRED') return translate('error.shiftRequired')
  if (error.code === 'CASHIER_SHIFT_FUND_INVALID') return translate('error.shiftFundInvalid')
  if (error.code === 'ONLINE_INTAKE_PAUSED') return translate('takeaway.intakePaused')
  if (error.code === 'ONLINE_INTAKE_CHANGED') return translate('intake.changed')
  if (error.code === 'INVENTORY_STOCKTAKE_COUNTS_CHANGED') return translate('error.countsChanged')
  if (error.code === 'INVENTORY_PURCHASE_RECEIPT_CHANGED') return translate('error.receiptChanged')
  if (error.code === 'INVENTORY_STOCKTAKE_RESERVED_STOCK')
    return translate('error.reservedStockCount')
  if (error.code === 'INVENTORY_STOCKTAKE_SNAPSHOT_STALE') return translate('error.snapshotStale')
  if (error.code === 'INVENTORY_INSUFFICIENT_STOCK') return translate('error.insufficientStock')
  if (error.status === 401) return translate('error.unauthorized')
  if (error.status === 403) return translate('error.forbidden')
  if (error.status === 429) {
    const seconds = Math.max(0, Math.ceil(((error.retryAt ?? 0) - Date.now()) / 1000))
    return seconds ? translate('error.rateLimitWait', { seconds }) : translate('error.rateLimit')
  }
  if (error.serverMessage && (error.status === 400 || error.status === 404 || error.status === 409))
    return error.serverMessage
  if (error.status === 400) return translate('error.badRequest')
  if (error.status === 409) return translate('error.conflict')
  if (error.status === 404) return translate('error.notFound')
  return translate('error.unavailable')
}
