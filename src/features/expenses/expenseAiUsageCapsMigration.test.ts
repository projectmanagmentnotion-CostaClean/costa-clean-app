import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const migration = readFileSync(new URL('../../../supabase/migrations/20261201113521_smart_expense_ai_usage_caps.sql', import.meta.url), 'utf8')

describe('expense AI daily usage caps migration', () => {
  it('stores a single reservation per extraction without exposing usage records to app users', () => {
    expect(migration).toContain('extraction_id uuid not null unique')
    expect(migration).toContain('alter table public.expense_ai_extraction_usage force row level security')
    expect(migration).toContain('from public, anon, authenticated')
  })

  it('serializes the bounded daily allowance and limits each user and the QA project', () => {
    expect(migration).toContain('pg_advisory_xact_lock')
    expect(migration).toContain('v_user_count >= 5 or v_project_count >= 30')
    expect(migration).toContain("request.jwt.claim.role', true) is distinct from 'service_role'")
    expect(migration).toContain('to service_role;')
  })
})
