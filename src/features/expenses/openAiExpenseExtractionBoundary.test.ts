import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const edgeSource = readFileSync(new URL('../../../supabase/functions/expense-document-openai-extraction/index.ts', import.meta.url), 'utf8')
const migrationSource = readFileSync(new URL('../../../supabase/migrations/20261002080214_n55_openai_provider_contract.sql', import.meta.url), 'utf8')
const modernQuotaMigrationSource = readFileSync(new URL('../../../supabase/migrations/20261203115654_allow_modern_secret_quota_rpc_role.sql', import.meta.url), 'utf8')
const telemetryMigrationSource = readFileSync(new URL('../../../supabase/migrations/20261204150100_expense_ai_usage_token_telemetry.sql', import.meta.url), 'utf8')

describe('N5.5 OpenAI security boundary', () => {
  it('requires bearer auth and accepts only a capture document id plus mode', () => {
    expect(edgeSource).toContain("request.headers.get('Authorization')")
    expect(edgeSource).toContain("['captureDocumentId', 'mode']")
    expect(edgeSource).not.toContain('receipt_file_path')
    expect(edgeSource).not.toContain('owner_id')
    expect(edgeSource).not.toContain('bucket')
    expect(edgeSource).toContain("if (!token) return json({ error: 'AUTH_REQUIRED' }, 401)")
  })

  it('requires user authentication and active internal staff before state or budget operations', () => {
    const auth = edgeSource.indexOf('userClient.auth.getUser(token)')
    const staff = edgeSource.indexOf("userClient.rpc('require_n52_active_internal_staff')")
    const prepare = edgeSource.indexOf("adminClient.rpc('n52_prepare_extraction'")
    const privateDownload = edgeSource.indexOf("adminClient.storage.from(BUCKET).download(row.storage_path)")
    const reserve = edgeSource.indexOf('invokeSupabaseServiceRpc<unknown>')
    const provider = edgeSource.indexOf('requestOpenAiExtraction({')
    expect(auth).toBeGreaterThan(-1)
    expect(auth).toBeLessThan(staff)
    expect(staff).toBeLessThan(prepare)
    expect(prepare).toBeLessThan(reserve)
    expect(privateDownload).toBeLessThan(reserve)
    expect(reserve).toBeLessThan(provider)
    expect(edgeSource).toContain("if (staffError) return json({ error: 'ACTIVE_INTERNAL_STAFF_REQUIRED' }, 403)")
  })

  it('uses the modern secret API key for the usage RPC without requiring a legacy role JWT', () => {
    expect(edgeSource).toContain('invokeSupabaseServiceRpc')
    expect(edgeSource).not.toContain('resolveSupabaseLegacyServiceRoleJwt')
    expect(edgeSource).not.toContain('serviceRoleJwt')
    expect(edgeSource).toContain("console.warn('expense_extraction_runtime_configuration_missing', missingSupabaseConfig)")
    expect(edgeSource).not.toContain('console.warn(\'expense_extraction_runtime_configuration_missing\', serviceRoleKey')
    expect(edgeSource).toContain("'EXTRACTION_RATE_LIMITED'")
  })

  it('derives ownership and storage path server-side before downloading private bytes', () => {
    expect(edgeSource).toContain("p_authenticated_user_id: userId")
    expect(edgeSource).toContain("p_provider: OPENAI_PROVIDER")
    expect(edgeSource).toContain("p_provider_version: OPENAI_PROVIDER_VERSION")
    expect(edgeSource).toContain('row.storage_path.startsWith(`captures/${row.capture_session_id}/`)')
    expect(edgeSource).toContain("adminClient.storage.from(BUCKET).download(row.storage_path)")
    expect(edgeSource).toContain("Deno.env.get('OPENAI_API_KEY')")
    expect(edgeSource).not.toContain('import.meta.env')
  })

  it('reserves an atomic daily AI budget before calling the external provider', () => {
    const budget = edgeSource.indexOf("'reserve_expense_ai_extraction_usage'")
    const budgetDenied = edgeSource.indexOf('if (!usage.allowed)')
    const provider = edgeSource.indexOf('requestOpenAiExtraction(')
    expect(budget).toBeGreaterThan(-1)
    expect(budget).toBeLessThan(budgetDenied)
    expect(budgetDenied).toBeLessThan(provider)
    expect(edgeSource).toContain("'EXTRACTION_RATE_LIMITED'")
  })

  it('stores token and timestamp telemetry without document content and separates billed cost', () => {
    expect(edgeSource).toContain('input_tokens: usage?.inputTokens ?? null')
    expect(edgeSource).toContain('output_tokens: usage?.outputTokens ?? null')
    expect(edgeSource).toContain('estimated_cost_usd: estimateOpenAiCostUsd')
    expect(edgeSource).toContain('billed_cost_usd: null')
    expect(telemetryMigrationSource).toContain('grant update (')
    expect(telemetryMigrationSource).toContain('pricing_rate_version text')
    expect(telemetryMigrationSource).not.toContain('raw_text')
    expect(telemetryMigrationSource).not.toContain('proposal')
  })

  it('accepts the effective service role for modern secrets without broadening RPC grants or quota rules', () => {
    expect(modernQuotaMigrationSource).toContain("current_setting('request.jwt.claim.role', true)")
    expect(modernQuotaMigrationSource).toContain("current_setting(''role'', true)")
    expect(modernQuotaMigrationSource).toContain("IS DISTINCT FROM 'service_role'")
    expect(modernQuotaMigrationSource).toContain("has_function_privilege('service_role'")
    expect(modernQuotaMigrationSource).toContain("has_function_privilege('authenticated'")
    expect(modernQuotaMigrationSource).toContain("has_function_privilege('anon'")
    expect(modernQuotaMigrationSource).toContain('v_user_count >= 5 OR v_project_count >= 30')
    expect(modernQuotaMigrationSource).toContain('pg_advisory_xact_lock')
    expect(modernQuotaMigrationSource).toContain('WHERE usage.extraction_id = p_extraction_id AND usage.user_id = p_user_id')
    expect(modernQuotaMigrationSource).not.toMatch(/^\s*GRANT\s/mu)
    expect(modernQuotaMigrationSource).not.toMatch(/^\s*REVOKE\s/mu)
  })

  it('stops on missing auth, staff permission, or failed quota reservation before provider calls', () => {
    expect(edgeSource).toContain("if (!token) return json({ error: 'AUTH_REQUIRED' }, 401)")
    expect(edgeSource).toContain("if (staffError) return json({ error: 'ACTIVE_INTERNAL_STAFF_REQUIRED' }, 403)")
    expect(edgeSource).toContain("if (usageError || !usage)")
    expect(edgeSource).toContain("if (!usage.allowed)")
    expect(edgeSource.indexOf('if (!usage.allowed)')).toBeLessThan(edgeSource.indexOf('requestOpenAiExtraction({'))
  })

  it('does not confirm or write an expense before human confirmation', () => {
    expect(edgeSource).not.toContain('confirm_expense_capture')
    expect(edgeSource).not.toContain("from('expenses')")
    expect(edgeSource).toContain("from('expense_capture_extractions').update")
    expect(edgeSource).toContain('OPENAI_MAX_ATTEMPTS_PER_DOCUMENT')
    expect(edgeSource).toContain('requestOpenAiExtraction')
  })

  it('logs only an allowlisted validation category and keeps it out of the response contract', () => {
    expect(edgeSource).toContain("console.warn('expense_extraction_validation_rejected', result.diagnosticCode, result.diagnosticDetailCode ?? 'none')")
    expect(edgeSource).toContain("safeError(result.errorCode, result.errorMessageSafe, null)")
    expect(edgeSource).not.toContain('safeError(result.errorCode, result.errorMessageSafe, result.diagnosticCode')
    expect(edgeSource).not.toContain('console.warn(\'expense_extraction_validation_rejected\', output.text')
  })

  it('keeps the provider migration forward-only and version-gated', () => {
    expect(migrationSource).toContain("p_provider not in ('fixture', 'openai')")
    expect(migrationSource).toContain("p_provider_version <> 'n55-openai-responses-v1'")
    expect(migrationSource).toContain('v_latest.attempt >= 2')
    expect(edgeSource).toContain("row.action === 'ATTEMPT_LIMIT_REACHED'")
    expect(migrationSource).toContain('v_session.created_by <> p_authenticated_user_id')
    expect(migrationSource).toContain('for update')
    expect(migrationSource).toContain('grant execute')
  })
})
