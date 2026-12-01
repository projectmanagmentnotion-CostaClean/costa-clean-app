import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const schema = readFileSync(new URL('../../../supabase/migrations/20261201114518_smart_expense_supplier_master.sql', import.meta.url), 'utf8')
const confirmation = readFileSync(new URL('../../../supabase/migrations/20261201115106_smart_expense_capture_supplier_confirmation.sql', import.meta.url), 'utf8')

describe('expense supplier master migrations', () => {
  it('creates a protected supplier registry and links expense history without backfilling existing expenses', () => {
    expect(schema).toContain('create table public.expense_suppliers')
    expect(schema).toContain('normalized_tax_id text generated always')
    expect(schema).toContain('expense_suppliers_active_tax_id_idx')
    expect(schema).not.toContain('create unique index expense_suppliers_active_tax_id')
    expect(schema).toContain('public.expense_staff_access(false)')
    expect(schema).toContain('public.expense_staff_access(true)')
    expect(schema).toContain('alter table public.expenses add column supplier_id uuid')
    expect(schema).not.toContain('update public.expenses')
    expect(schema).toContain('public.record_audit_event(')
    expect(schema).toContain("'expense_supplier'")
    expect(schema).toContain('expense_supplier_identity_is_immutable')
  })

  it('creates or links a supplier inside the authenticated expense-confirmation transaction', () => {
    expect(confirmation).toContain("auth.uid()")
    expect(confirmation).toContain('public.expense_staff_access(true)')
    expect(confirmation).toContain("public.confirm_expense_capture(")
    expect(confirmation).toContain('insert into public.expense_suppliers')
    expect(confirmation).toContain('contact_name')
    expect(confirmation).toContain('update public.expenses as expense set supplier_id')
    expect(confirmation).toContain('public.record_audit_event(')
    expect(confirmation.indexOf('public.confirm_expense_capture(')).toBeLessThan(confirmation.indexOf('insert into public.expense_suppliers'))
    expect(confirmation).toContain('reused')
    expect(confirmation).toContain('grant execute on function public.confirm_expense_capture_with_supplier')
  })
})
