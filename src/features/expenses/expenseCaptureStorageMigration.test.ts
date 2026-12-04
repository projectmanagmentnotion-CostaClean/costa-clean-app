import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const migration = readFileSync(new URL('../../../supabase/migrations/20261204150000_expense_capture_storage_guard.sql', import.meta.url), 'utf8')

describe('expense capture Storage P0 correction', () => {
  it('accepts only a UUID session folder and lowercase SHA-256 object name', () => {
    expect(migration).toContain("p_object_name ~ '^captures/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{64}$'")
    expect(migration).toContain('v_capture_session_id := split_part(p_object_name, \'/\', 2)::uuid')
  })

  it('keeps capture access private, role scoped, session owned and operation scoped', () => {
    expect(migration).toContain('public.expense_staff_access(false)')
    expect(migration).toContain('public.expense_staff_access(true)')
    expect(migration).toContain('s.created_by = auth.uid()')
    expect(migration).toContain("s.status <> 'CANCELLED'")
    expect(migration).toContain("if p_operation = 'delete' then")
    expect(migration).toContain('alter function public.expense_receipt_storage_access(text, text) owner to postgres')
    expect(migration).toContain('revoke all on function public.expense_receipt_storage_access(text, text) from public, anon, authenticated')
  })

  it('preserves the prior expense receipt path contract and does not change policy objects', () => {
    expect(migration).toContain('public.expenses e where e.receipt_file_path = p_object_name')
    expect(migration).toContain("p_object_name !~* '^expenses/")
    expect(migration).not.toContain('create policy')
    expect(migration).not.toContain('drop policy')
  })
})
