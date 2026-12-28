import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolvePublicQuoteRequestApiPath, submitPublicQuoteRequest } from './publicQuoteRequestApi'
import type { QuoteRequestNormalizedInput } from './types'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('public quote request API path', () => {
  it('uses the product endpoint by default', () => {
    expect(resolvePublicQuoteRequestApiPath()).toBe('/api/public-quote-request')
  })

  it('accepts a same-origin API path for an isolated Preview adapter', () => {
    expect(resolvePublicQuoteRequestApiPath('/api/public-quote-request-qa')).toBe('/api/public-quote-request-qa')
  })

  it.each([
    'https://example.invalid/api/public-quote-request',
    '//example.invalid/api/public-quote-request',
    '/api/../public-quote-request',
    '/api/public-quote-request?target=qa',
    '/api/public-quote-request#fragment',
  ])('falls back to the product endpoint for unsafe path %s', (path) => {
    expect(resolvePublicQuoteRequestApiPath(path)).toBe('/api/public-quote-request')
  })

  it.each(['particular', 'empresa'] as const)(
    'sends the selected customer type (%s) in the normalized request',
    async (customerType) => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(
        JSON.stringify({ error: 'expected test rejection' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ))
      vi.stubGlobal('fetch', fetchMock)

      const normalizedInput = { customerType } as QuoteRequestNormalizedInput
      await expect(submitPublicQuoteRequest(normalizedInput, {
        startedAt: new Date().toISOString(),
        website: '',
      }, { privacyNoticeAccepted: true })).rejects.toThrow('expected test rejection')

      const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined
      expect(JSON.parse(String(requestInit?.body))).toMatchObject({
        normalizedInput: { customerType },
        consents: { privacyNoticeAccepted: true },
      })
    },
  )
})
