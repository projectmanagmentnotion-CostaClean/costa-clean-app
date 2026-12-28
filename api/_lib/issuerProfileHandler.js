const CANDIDATE_PREVIEW_BRANCH = 'codex/crm-p0-product-candidate'
const QA_PROJECT_REF = 'kpvvydthlxupjjqqdpxy'

function jsonResponse(res, status, payload) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  res.setHeader('Vary', 'Authorization')
  return res.status(status).json(payload)
}

function parseProfile(raw) {
  if (typeof raw !== 'string' || raw.length < 2 || raw.length > 4096) return null
  let value
  try { value = JSON.parse(raw) } catch { return null }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const allowed = new Set(['legalName', 'taxId', 'addressLines', 'paymentMethodLabel', 'bankAccount'])
  if (Object.keys(value).some((key) => !allowed.has(key))) return null
  if (typeof value.legalName !== 'string' || !value.legalName.trim() || value.legalName.length > 200) return null
  if (typeof value.taxId !== 'string' || !value.taxId.trim() || value.taxId.length > 32) return null
  if (!Array.isArray(value.addressLines) || value.addressLines.length < 1 || value.addressLines.length > 5) return null
  if (value.addressLines.some((line) => typeof line !== 'string' || !line.trim() || line.length > 200)) return null
  if (typeof value.paymentMethodLabel !== 'string' || !value.paymentMethodLabel.trim() || value.paymentMethodLabel.length > 100) return null
  if (value.bankAccount !== null && (typeof value.bankAccount !== 'string' || !value.bankAccount.trim() || value.bankAccount.length > 64)) return null
  return {
    legalName: value.legalName.trim(),
    taxId: value.taxId.trim(),
    addressLines: value.addressLines.map((line) => line.trim()),
    paymentMethodLabel: value.paymentMethodLabel.trim(),
    bankAccount: typeof value.bankAccount === 'string' ? value.bankAccount.trim() : null,
  }
}

function getBearerToken(req) {
  const authorization = req.headers?.authorization || req.headers?.Authorization
  const match = typeof authorization === 'string' ? /^Bearer\s+([^\s]+)$/i.exec(authorization) : null
  return match?.[1] || null
}

function getProjectRef(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null
    const match = /^([a-z0-9]+)\.supabase\.co$/i.exec(url.hostname)
    return match?.[1]?.toLowerCase() || null
  } catch { return null }
}

export function createIssuerProfileHandler({ env = process.env, fetchImpl = fetch } = {}) {
  return async function issuerProfileHandler(req, res) {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET')
      return jsonResponse(res, 405, { error: 'method_not_allowed' })
    }

    const isPreview = env.VERCEL_ENV === 'preview'
    const isProduction = env.VERCEL_ENV === 'production'
    if (!isPreview && !isProduction) return jsonResponse(res, 503, { error: 'issuer_profile_unavailable' })
    if (isPreview && env.VERCEL_GIT_COMMIT_REF !== CANDIDATE_PREVIEW_BRANCH) {
      return jsonResponse(res, 503, { error: 'issuer_profile_unavailable' })
    }
    if (env.COSTACLEAN_ISSUER_PROFILE_ENABLED !== 'true') {
      return jsonResponse(res, 503, { error: 'issuer_profile_unavailable' })
    }

    const profile = parseProfile(env.COSTACLEAN_ISSUER_PROFILE_JSON)
    const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL
    const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
    const actualProjectRef = getProjectRef(supabaseUrl)
    const expectedProjectRef = env.COSTACLEAN_ISSUER_PROFILE_SUPABASE_PROJECT_REF
    if (isPreview && expectedProjectRef !== QA_PROJECT_REF) {
      return jsonResponse(res, 503, { error: 'issuer_profile_unavailable' })
    }
    if (!profile || !anonKey || !actualProjectRef || !expectedProjectRef || actualProjectRef !== expectedProjectRef) {
      return jsonResponse(res, 503, { error: 'issuer_profile_unavailable' })
    }

    const token = getBearerToken(req)
    if (!token) return jsonResponse(res, 401, { error: 'authentication_required' })

    try {
      const authResponse = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      })
      if (!authResponse.ok) return jsonResponse(res, 401, { error: 'authentication_required' })
      const user = await authResponse.json()
      if (typeof user?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(user.id)) {
        return jsonResponse(res, 401, { error: 'authentication_required' })
      }

      const membershipUrl = new URL('/rest/v1/internal_staff_memberships', supabaseUrl)
      membershipUrl.searchParams.set('select', 'user_id')
      membershipUrl.searchParams.set('user_id', `eq.${user.id}`)
      membershipUrl.searchParams.set('status', 'eq.active')
      membershipUrl.searchParams.set('revoked_at', 'is.null')
      const membershipResponse = await fetchImpl(membershipUrl, {
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      })
      if (!membershipResponse.ok) return jsonResponse(res, 503, { error: 'issuer_profile_unavailable' })
      const memberships = await membershipResponse.json()
      if (!Array.isArray(memberships) || memberships.length !== 1 || memberships[0]?.user_id !== user.id) {
        return jsonResponse(res, 403, { error: 'internal_staff_authorization_required' })
      }

      return jsonResponse(res, 200, profile)
    } catch {
      return jsonResponse(res, 503, { error: 'issuer_profile_unavailable' })
    }
  }
}
