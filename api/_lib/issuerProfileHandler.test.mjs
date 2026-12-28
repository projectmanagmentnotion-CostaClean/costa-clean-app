import test from 'node:test'
import assert from 'node:assert/strict'
import { createIssuerProfileHandler } from './issuerProfileHandler.js'

const userId = 'c45a9ec5-56aa-4ac7-a2e4-8a677a33a213'
const profile = {
  legalName: 'Synthetic QA Issuer',
  taxId: 'SYNTH-0001',
  addressLines: ['1 Synthetic Street', '00000 QA City'],
  paymentMethodLabel: 'Transferencia de prueba',
  bankAccount: 'ES00 0000 0000 0000 0000 0000',
}

function responseHarness() {
  return {
    headers: {},
    statusCode: null,
    payload: null,
    setHeader(name, value) { this.headers[name] = value; return this },
    status(value) { this.statusCode = value; return this },
    json(value) { this.payload = value; return this },
  }
}

function environment(overrides = {}) {
  return {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'codex/crm-p0-product-candidate',
    COSTACLEAN_ISSUER_PROFILE_ENABLED: 'true',
    COSTACLEAN_ISSUER_PROFILE_JSON: JSON.stringify(profile),
    COSTACLEAN_ISSUER_PROFILE_SUPABASE_PROJECT_REF: 'kpvvydthlxupjjqqdpxy',
    SUPABASE_URL: 'https://kpvvydthlxupjjqqdpxy.supabase.co',
    SUPABASE_ANON_KEY: 'synthetic-anon-key',
    ...overrides,
  }
}

function authorizedFetch() {
  return async (url) => {
    if (String(url).endsWith('/auth/v1/user')) {
      return { ok: true, json: async () => ({ id: userId }) }
    }
    return { ok: true, json: async () => [{ user_id: userId }] }
  }
}

async function invoke({ req = {}, env = environment(), fetchImpl = authorizedFetch() } = {}) {
  const res = responseHarness()
  await createIssuerProfileHandler({ env, fetchImpl })({
    method: 'GET',
    headers: { authorization: 'Bearer synthetic-user-token', ...req.headers },
    ...req,
  }, res)
  return res
}

test('returns only the server-side profile to an authenticated active internal staff member', async () => {
  const result = await invoke({ env: environment({ SUPABASE_SERVICE_ROLE_KEY: 'must-not-be-used' }), fetchImpl: async (url, options) => {
    assert.equal(options.headers.apikey, 'synthetic-anon-key')
    assert.equal(options.headers.Authorization, 'Bearer synthetic-user-token')
    return String(url).endsWith('/auth/v1/user')
      ? { ok: true, json: async () => ({ id: userId }) }
      : { ok: true, json: async () => [{ user_id: userId }] }
  } })
  assert.equal(result.statusCode, 200)
  assert.deepEqual(result.payload, profile)
  assert.equal(result.headers['Cache-Control'], 'private, no-store, max-age=0')
})

test('rejects unauthenticated requests without contacting Supabase', async () => {
  let calls = 0
  const result = await invoke({ req: { headers: { authorization: undefined } }, fetchImpl: async () => { calls += 1 } })
  assert.equal(result.statusCode, 401)
  assert.equal(calls, 0)
})

test('rejects users without an active internal membership', async () => {
  const fetchImpl = async (url) => String(url).endsWith('/auth/v1/user')
    ? { ok: true, json: async () => ({ id: userId }) }
    : { ok: true, json: async () => [] }
  const result = await invoke({ fetchImpl })
  assert.equal(result.statusCode, 403)
})

test('fails closed outside the candidate Preview branch and when the project reference mismatches', async () => {
  const wrongBranch = await invoke({ env: environment({ VERCEL_GIT_COMMIT_REF: 'other-preview' }) })
  const wrongProject = await invoke({ env: environment({ COSTACLEAN_ISSUER_PROFILE_SUPABASE_PROJECT_REF: 'other-project' }) })
  const productionUrlInPreview = await invoke({ env: environment({ SUPABASE_URL: 'https://wfxnwfcdjainpojhbdri.supabase.co' }) })
  assert.equal(wrongBranch.statusCode, 503)
  assert.equal(wrongProject.statusCode, 503)
  assert.equal(productionUrlInPreview.statusCode, 503)
})

test('does not disclose profile values or backend errors when configuration is invalid', async () => {
  const missingProfile = await invoke({ env: environment({ COSTACLEAN_ISSUER_PROFILE_JSON: '{bad json' }) })
  const backendFailure = await invoke({ fetchImpl: async () => { throw new Error('sensitive backend detail') } })
  assert.equal(missingProfile.statusCode, 503)
  assert.equal(backendFailure.statusCode, 503)
  assert.equal(JSON.stringify(backendFailure.payload).includes('sensitive backend detail'), false)
})

test('allows only GET', async () => {
  const result = await invoke({ req: { method: 'POST' } })
  assert.equal(result.statusCode, 405)
  assert.equal(result.headers.Allow, 'GET')
})
