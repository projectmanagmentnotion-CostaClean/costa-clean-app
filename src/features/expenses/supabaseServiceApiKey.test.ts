import { describe, expect, it } from 'vitest'
import { resolveSupabaseLegacyServiceRoleJwt } from '../../../supabase/functions/_shared/supabaseServiceApiKey.ts'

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
