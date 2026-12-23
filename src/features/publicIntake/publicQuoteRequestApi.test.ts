import { describe, expect, it } from 'vitest'
import { resolvePublicQuoteRequestApiPath } from './publicQuoteRequestApi'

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
})
