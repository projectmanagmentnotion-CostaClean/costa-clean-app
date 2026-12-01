import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSupabaseClient } from '../../lib/supabase'
import { listExpenseSupplierHistory, listExpenseSuppliers, saveExpenseSupplier } from './expenseSuppliersApi'

vi.mock('../../lib/supabase', () => ({ getSupabaseClient: vi.fn() }))

const mockedGetSupabaseClient = vi.mocked(getSupabaseClient)
const supplier = { id: '123e4567-e89b-42d3-a456-426614174000', legal_name: 'Proveedor S.L.', trading_name: null, tax_id: 'B12345674', normalized_tax_id: 'B12345674', contact_name: null, email: null, phone: null, website: null, address: null, notes: null, status: 'active', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' }

function setup(data: unknown = supplier) {
  const single = vi.fn().mockResolvedValue({ data, error: null })
  const rows = Array.isArray(data) ? data : [data]
  const order = vi.fn().mockResolvedValue({ data: rows, error: null })
  const eq = vi.fn(() => ({ order }))
  const select = vi.fn(() => ({ single, order, eq }))
  const insert = vi.fn(() => ({ select }))
  const update = vi.fn(() => ({ eq: vi.fn(() => ({ select })) }))
  const from = vi.fn(() => ({ select, insert, update }))
  mockedGetSupabaseClient.mockReturnValue({ client: { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }) }, from } as never, error: null })
  return { from, insert, update }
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
    const { from } = setup([])
    await expect(listExpenseSupplierHistory(supplier.id)).resolves.toEqual([])
    await expect(listExpenseSupplierHistory('../expenses')).rejects.toThrow('El identificador del proveedor no es válido.')
    expect(from).toHaveBeenCalledWith('expenses')
  })
})
