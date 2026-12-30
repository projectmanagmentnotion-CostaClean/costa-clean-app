import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSupabaseClient } from '../../lib/supabase'
import { buildExpenseSupplierHistory, linkExpenseToSupplier, listExpenseSupplierHistory, listExpenseSuppliers, saveExpenseSupplier } from './expenseSuppliersApi'

vi.mock('../../lib/supabase', () => ({ getSupabaseClient: vi.fn() }))

const mockedGetSupabaseClient = vi.mocked(getSupabaseClient)
const supplier = { id: '123e4567-e89b-42d3-a456-426614174000', legal_name: 'Proveedor S.L.', trading_name: null, tax_id: 'B12345674', normalized_tax_id: 'B12345674', contact_name: null, email: null, phone: null, website: null, address: null, notes: null, status: 'active', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' }

function setup(data: unknown = supplier, expenses: unknown[] = []) {
  const single = vi.fn().mockResolvedValue({ data, error: null })
  const rows = Array.isArray(data) ? data : [data]
  const from = vi.fn()
  const insert = vi.fn()
  const update = vi.fn()
  const rpc = vi.fn().mockResolvedValue({ data: { linked: true, reused: false, expense_id: '223e4567-e89b-42d3-a456-426614174000', supplier_id: supplier.id }, error: null })
  const getUser = vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null })
  from.mockImplementation((table: string) => {
    const tableRows = table === 'expenses' ? expenses : rows
    const order = vi.fn().mockResolvedValue({ data: tableRows, error: null })
    const query = { single, order, eq: vi.fn(() => query) }
    const select = vi.fn(() => query)
    return { select, insert: insert.mockImplementation(() => ({ select })), update: update.mockImplementation(() => ({ eq: vi.fn(() => ({ select })) })) }
  })
  mockedGetSupabaseClient.mockReturnValue({ client: { auth: { getUser }, from, rpc } as never, error: null })
  return { from, insert, update, rpc, getUser }
}

describe('expense supplier registry API', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists suppliers only after confirming an authenticated session', async () => {
    const { from } = setup()
    await expect(listExpenseSuppliers()).resolves.toEqual([supplier])
    expect(from).toHaveBeenCalledWith('expense_suppliers')
  })

  it('normalizes legal name and optional contact fields on authenticated create', async () => {
    const { insert } = setup()
    await expect(saveExpenseSupplier({ legal_name: '  Proveedor S.L.  ', tax_id: ' B12345674 ', email: ' compras@example.com ' })).resolves.toEqual(supplier)
    expect(insert).toHaveBeenCalledWith({ legal_name: 'Proveedor S.L.', tax_id: 'B12345674', email: 'compras@example.com' })
  })

  it('rejects invalid names and oversized supplier contact fields before writing', async () => {
    const { insert } = setup()
    await expect(saveExpenseSupplier({ legal_name: '  ' })).rejects.toThrow('La razón social es obligatoria.')
    await expect(saveExpenseSupplier({ legal_name: 'Proveedor', notes: 'x'.repeat(2001) })).rejects.toThrow('notes supera el máximo permitido')
    expect(insert).not.toHaveBeenCalled()
  })

  it('reads supplier history only for a valid supplier id', async () => {
    const { from } = setup()
    await expect(listExpenseSupplierHistory(supplier.id)).resolves.toEqual([])
    await expect(listExpenseSupplierHistory('../expenses')).rejects.toThrow('El identificador del proveedor no es válido.')
    expect(from).toHaveBeenCalledWith('expenses')
  })

  it('includes linked history and clearly labels unlinked exact identity candidates without linking them', () => {
    const expense = (id: string, values: Record<string, unknown> = {}) => ({
      id, display_code: id, expense_date: '2026-11-06', document_type: 'factura', reference_number: 'F-1',
      description: 'Servicio', total: 121, receipt_file_path: null, supplier_id: null,
      supplier_name: 'Proveedor SL', supplier_tax_id: null, ...values,
    }) as unknown as import('./types').ExpenseListItem
    const history = buildExpenseSupplierHistory(supplier, [
      expense('linked', { supplier_id: supplier.id, supplier_name: 'Otro' }),
      expense('tax-id-match', { supplier_tax_id: 'B.1234/5674' }),
      expense('name-match'),
      expense('belongs-elsewhere', { supplier_id: '223e4567-e89b-42d3-a456-426614174000', supplier_tax_id: 'B12345674' }),
    ])
    expect(history.map((item) => [item.id, item.linkage])).toEqual([
      ['linked', 'linked'], ['name-match', 'name_candidate'], ['tax-id-match', 'tax_id_candidate'],
    ])
  })

  it('rejects supplier reads and links before issuing requests when no session exists', async () => {
    const { from, rpc, getUser } = setup()
    getUser.mockResolvedValue({ data: { user: null }, error: null })

    await expect(listExpenseSuppliers()).rejects.toThrow('Se requiere una sesión autenticada para ver proveedores.')
    await expect(linkExpenseToSupplier('223e4567-e89b-42d3-a456-426614174000', supplier.id)).rejects.toThrow('Se requiere una sesión autenticada para vincular el gasto.')
    expect(from).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('surfaces a financial-role RPC denial without retrying or writing through another path', async () => {
    const { rpc } = setup()
    rpc.mockResolvedValue({ data: null, error: { message: '42501: expense_supplier_financial_staff_required' } })

    await expect(linkExpenseToSupplier('223e4567-e89b-42d3-a456-426614174000', supplier.id)).rejects.toThrow('42501: expense_supplier_financial_staff_required')
    expect(rpc).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenCalledWith('link_expense_to_supplier', { p_expense_id: '223e4567-e89b-42d3-a456-426614174000', p_supplier_id: supplier.id })
  })

  it('links one unlinked expense through the authenticated audited RPC and validates identifiers first', async () => {
    const { rpc } = setup()
    const expenseId = '223e4567-e89b-42d3-a456-426614174000'
    await expect(linkExpenseToSupplier(expenseId, supplier.id)).resolves.toEqual({ linked: true, reused: false, expense_id: expenseId, supplier_id: supplier.id })
    expect(rpc).toHaveBeenCalledWith('link_expense_to_supplier', { p_expense_id: expenseId, p_supplier_id: supplier.id })
    await expect(linkExpenseToSupplier('../expense', supplier.id)).rejects.toThrow('El identificador del gasto o proveedor no es válido.')
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})
