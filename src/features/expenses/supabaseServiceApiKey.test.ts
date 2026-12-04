import { describe, expect, it, vi } from 'vitest'
import { invokeSupabaseServiceRpc, resolveSupabaseLegacyServiceRoleJwt, resolveSupabaseServiceApiKey, supabaseServiceApiHeaders } from '../../../supabase/functions/_shared/supabaseServiceApiKey.ts'

describe('resolveSupabaseLegacyServiceRoleJwt', () => {
  it('returns the server-only legacy service-role JWT when configured', () => {
    const jwt = 'header.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signature'

    expect(resolveSupabaseLegacyServiceRoleJwt((name) => name === 'SUPABASE_SERVICE_ROLE_KEY' ? jwt : undefined)).toBe(jwt)
  })

  it('does not substitute a modern secret API key for a JWT claim', () => {
    expect(resolveSupabaseLegacyServiceRoleJwt((name) => name === 'SUPABASE_SECRET_KEYS' ? '{"default":"sb_secret_test"}' : undefined)).toBeNull()
  })

  it('fails closed for malformed service-role values', () => {
    expect(resolveSupabaseLegacyServiceRoleJwt((name) => name === 'SUPABASE_SERVICE_ROLE_KEY' ? 'sb_secret_test' : undefined)).toBeNull()
  })

  it('rejects JWTs without the service_role claim', () => {
    expect(resolveSupabaseLegacyServiceRoleJwt((name) => name === 'SUPABASE_SERVICE_ROLE_KEY' ? 'header.eyJyb2xlIjoiYXV0aGVudGljYXRlZCJ9.signature' : undefined)).toBeNull()
  })
})

describe('modern Supabase secret RPC authentication', () => {
  it('resolves an injected modern secret without exposing it through the resolver result shape', () => {
    expect(resolveSupabaseServiceApiKey((name) => name === 'SUPABASE_SECRET_KEYS' ? '{"default":"sb_secret_test"}' : undefined)).toEqual({ value: 'sb_secret_test', kind: 'secret' })
  })

  it('sends a modern secret as apikey only, never as a bearer token', () => {
    expect(supabaseServiceApiHeaders({ value: 'sb_secret_test', kind: 'secret' }, 'application/json')).toEqual({ apikey: 'sb_secret_test', 'Content-Type': 'application/json' })
  })

  it('invokes the service RPC with the modern API key header and returns the RPC result', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify([{ allowed: true }]), { status: 200 })) as unknown as typeof fetch
    const result = await invokeSupabaseServiceRpc<unknown[]>(
      'https://kpvvydthlxupjjqqdpxy.supabase.co',
      { value: 'sb_secret_test', kind: 'secret' },
      'reserve_expense_ai_extraction_usage',
      { p_extraction_id: '123e4567-e89b-42d3-a456-426614174002', p_user_id: '123e4567-e89b-42d3-a456-426614174000' },
      fetchImpl,
    )

    expect(result).toEqual({ data: [{ allowed: true }], error: null })
    const [url, init] = (fetchImpl as unknown as { mock: { calls: [URL, RequestInit][] } }).mock.calls[0]
    expect(url.toString()).toBe('https://kpvvydthlxupjjqqdpxy.supabase.co/rest/v1/rpc/reserve_expense_ai_extraction_usage')
    expect(init.headers).toEqual({ apikey: 'sb_secret_test', 'Content-Type': 'application/json' })
    expect(init.headers).not.toHaveProperty('Authorization')
  })

  it('does not retry or disguise denied service RPC permissions', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ code: '42501' }), { status: 403 })) as unknown as typeof fetch
    const result = await invokeSupabaseServiceRpc<unknown[]>(
      'https://kpvvydthlxupjjqqdpxy.supabase.co',
      { value: 'sb_secret_test', kind: 'secret' },
      'reserve_expense_ai_extraction_usage',
      { p_extraction_id: '123e4567-e89b-42d3-a456-426614174002', p_user_id: '123e4567-e89b-42d3-a456-426614174000' },
      fetchImpl,
    )
    expect(result).toMatchObject({ data: null, error: { status: 403, payload: { code: '42501' } } })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
