import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const migration = readFileSync(new URL('../../../supabase/migrations/20261201112459_smart_expense_capture_audit_and_document_types.sql', import.meta.url), 'utf8')

describe('expense capture audit migration', () => {
  it('extends supported document types without removing legacy values', () => {
    expect(migration).toContain("array['ticket', 'factura', 'recibo', 'nomina', 'seguro', 'cotizacion_tgss', 'otro']")
    expect(migration).toContain('create table public.expense_vat_lines')
    expect(migration).toContain('force row level security')
  })

  it('records creation in the same authenticated confirmation transaction', () => {
    expect(migration).toContain("p_authenticated_user_id <> auth.uid()")
    expect(migration).toContain('app_private.internal_staff_role_can_write_financially')
    expect(migration).toContain('perform public.record_audit_event(')
    expect(migration).toContain("'operation', 'confirm_expense_capture'")
    expect(migration.indexOf('insert into public.expenses')).toBeLessThan(migration.indexOf('perform public.record_audit_event('))
    expect(migration.indexOf('perform public.record_audit_event(')).toBeLessThan(migration.indexOf('insert into public.expense_capture_confirmations'))
  })

  it('keeps the confirmation RPC executable only by authenticated users', () => {
    expect(migration).toContain('from public, anon')
    expect(migration).toContain('to authenticated;')
  })
})
