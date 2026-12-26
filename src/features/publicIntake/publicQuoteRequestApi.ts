import type {
  PublicQuotePricingBreakdown,
  PublicQuoteRequestConsents,
  PublicQuoteRequestProtectionInput,
  QuoteRequestNormalizedInput,
} from './types'

export interface PublicQuoteRequestSuccess {
  ok: true
  message: string
  publicReference: string
  intakeSubmissionId?: string
  leadDraftId?: string
  quoteDraftId?: string
  leadId?: string
  quoteId?: string | null
  matchedExistingLead?: boolean
  pricing: PublicQuotePricingBreakdown
}

const pendingSubmissionStorageKey = 'costa-clean-public-quote-pending-submission'
let inMemoryPendingSubmission: string | null = null

function createSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  throw new Error('No se pudo preparar la referencia de la solicitud.')
}

function getPendingSubmissionId(): string {
  try {
    const stored = sessionStorage.getItem(pendingSubmissionStorageKey)
    if (stored && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(stored)) return stored
    const id = createSubmissionId()
    sessionStorage.setItem(pendingSubmissionStorageKey, id)
    inMemoryPendingSubmission = id
    return id
  } catch {
    if (inMemoryPendingSubmission) return inMemoryPendingSubmission
    const id = createSubmissionId()
    inMemoryPendingSubmission = id
    return id
  }
}

function clearPendingSubmissionId(submissionId: string): void {
  try {
    const stored = sessionStorage.getItem(pendingSubmissionStorageKey)
    if (stored === submissionId) {
      sessionStorage.removeItem(pendingSubmissionStorageKey)
    }
  } catch {
    // The in-memory fallback still preserves retry idempotency for this tab.
  }
  if (inMemoryPendingSubmission === submissionId) inMemoryPendingSubmission = null
}

function isPublicQuoteRequestSuccess(value: unknown): value is Record<string, unknown> & { ok: true; message: string; pricing: PublicQuotePricingBreakdown } {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'ok' in value &&
    value.ok === true &&
    'message' in value &&
    'pricing' in value &&
    ('publicReference' in value || 'leadDraftId' in value),
  )
}

function getErrorMessage(value: unknown): string {
  if (value && typeof value === 'object' && 'error' in value && typeof value.error === 'string') {
    return value.error
  }

  return 'No se pudo enviar la solicitud de presupuesto.'
}

export function resolvePublicQuoteRequestApiPath(configuredPath?: string): string {
  if (
    !configuredPath ||
    !/^\/api\/[a-z0-9/_-]+$/i.test(configuredPath) ||
    configuredPath.includes('..')
  ) {
    return '/api/public-quote-request'
  }

  return configuredPath
}

export async function submitPublicQuoteRequest(
  normalizedInput: QuoteRequestNormalizedInput,
  protection: PublicQuoteRequestProtectionInput,
  consents: PublicQuoteRequestConsents,
): Promise<PublicQuoteRequestSuccess> {
  const submissionId = getPendingSubmissionId()
  const response = await fetch(resolvePublicQuoteRequestApiPath(import.meta.env.VITE_PUBLIC_QUOTE_REQUEST_API_PATH), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      source: 'public_quote_form',
      submissionId,
      normalizedInput,
      consents,
      startedAt: protection.startedAt,
      website: protection.website,
    }),
  })

  const responseBody = await response.json().catch(() => null) as unknown

  if (!response.ok || !isPublicQuoteRequestSuccess(responseBody)) {
    if (response.status === 409) clearPendingSubmissionId(submissionId)
    throw new Error(getErrorMessage(responseBody))
  }

  const publicReference = typeof responseBody.publicReference === 'string'
    ? responseBody.publicReference
    : typeof responseBody.leadDraftId === 'string'
      ? responseBody.leadDraftId
      : submissionId
  clearPendingSubmissionId(submissionId)
  return { ...responseBody, publicReference } as PublicQuoteRequestSuccess
}
