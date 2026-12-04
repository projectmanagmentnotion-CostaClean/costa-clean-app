export type SupabaseServiceApiKey = {
  value: string
  kind: 'secret' | 'legacy-jwt'
}

type EnvReader = (name: string) => string | undefined

const SECRET_PREFIX = 'sb_secret_'
const LEGACY_JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u

/**
 * Resolve the legacy service-role JWT for RPCs that explicitly validate the
 * `service_role` JWT claim. Modern `sb_secret_*` API keys are not JWTs and
 * cannot satisfy that database-side claim check.
 */
export function resolveSupabaseLegacyServiceRoleJwt(env: EnvReader): string | null {
  const legacyKey = env('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!legacyKey || !LEGACY_JWT_PATTERN.test(legacyKey)) return null

  try {
    const payloadSegment = legacyKey.split('.')[1].replace(/-/gu, '+').replace(/_/gu, '/')
    const payload = JSON.parse(atob(payloadSegment.padEnd(Math.ceil(payloadSegment.length / 4) * 4, '='))) as unknown
    return payload && typeof payload === 'object' && !Array.isArray(payload) && 'role' in payload && payload.role === 'service_role'
      ? legacyKey
      : null
  } catch {
    return null
  }
}

/**
 * Resolve a server-only Supabase key without ever logging its value.
 * Prefer an explicitly configured secret key, then Supabase's injected key
 * map, and retain the legacy service-role JWT as a migration fallback.
 */
export function resolveSupabaseServiceApiKey(env: EnvReader): SupabaseServiceApiKey | null {
  const explicitSecret = env('SUPABASE_SECRET_KEY')?.trim()
  if (explicitSecret) return explicitSecret.startsWith(SECRET_PREFIX)
    ? { value: explicitSecret, kind: 'secret' }
    : null

  const secretKeysJson = env('SUPABASE_SECRET_KEYS')?.trim()
  if (secretKeysJson) {
    let secretKeys: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(secretKeysJson)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
      secretKeys = parsed as Record<string, unknown>
    } catch {
      return null
    }

    const configuredName = env('SUPABASE_SECRET_KEY_NAME')?.trim()
    const selectedName = configuredName
      || (typeof secretKeys.default === 'string' ? 'default' : '')
      || (Object.keys(secretKeys).length === 1 ? Object.keys(secretKeys)[0] : '')
    if (!selectedName) return null
    const selectedKey = secretKeys[selectedName]
    return typeof selectedKey === 'string' && selectedKey.startsWith(SECRET_PREFIX)
      ? { value: selectedKey, kind: 'secret' }
      : null
  }

  const legacyKey = env('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  return legacyKey && LEGACY_JWT_PATTERN.test(legacyKey)
    ? { value: legacyKey, kind: 'legacy-jwt' }
    : null
}

export function supabaseServiceApiHeaders(
  credential: SupabaseServiceApiKey,
  contentType?: string,
): Record<string, string> {
  return {
    apikey: credential.value,
    ...(credential.kind === 'legacy-jwt' ? { Authorization: `Bearer ${credential.value}` } : {}),
    ...(contentType ? { 'Content-Type': contentType } : {}),
  }
}

export type SupabaseRpcResult<T> =
  | { data: T; error: null }
  | { data: null; error: { status: number | null; payload: unknown } }

/**
 * Invoke a server-only RPC with the API-key header. Modern sb_secret keys are
 * opaque API keys, not JWTs, so they must not be copied into Authorization.
 */
export async function invokeSupabaseServiceRpc<T>(
  supabaseUrl: string,
  credential: SupabaseServiceApiKey,
  rpcName: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<SupabaseRpcResult<T>> {
  if (!/^[a-z][a-z0-9_]*$/iu.test(rpcName)) {
    return { data: null, error: { status: null, payload: null } }
  }

  let endpoint: URL
  try {
    endpoint = new URL(`/rest/v1/rpc/${rpcName}`, supabaseUrl)
  } catch {
    return { data: null, error: { status: null, payload: null } }
  }

  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: supabaseServiceApiHeaders(credential, 'application/json'),
      body: JSON.stringify(args),
    })
    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) return { data: null, error: { status: response.status, payload } }
    return { data: payload as T, error: null }
  } catch {
    return { data: null, error: { status: null, payload: null } }
  }
}
