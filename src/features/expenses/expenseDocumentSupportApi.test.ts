import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSupabaseClient } from '../../lib/supabase'
import { updateExpenseDocumentSupport } from './expenseApi'

vi.mock('../../lib/supabase', () => ({
  getSupabaseClient: vi.fn(),
}))

const getSupabaseClientMock = vi.mocked(getSupabaseClient)
const rpc = vi.fn()
const getUser = vi.fn()
const expenseId = 'f014a09e-0ed9-411d-91a3-925a877f9cd6'

const expected = {
  documentSupportStatus: 'pending_review' as const,
  notes: 'Factura FAA7885 del 06/11/2026. Pago contado. PDF cargado y asociado en Storage; pendiente revisión documental y fiscal.',
  expectedDocumentSupportStatus: 'missing' as const,
  expectedNotes: 'Factura FAA7885 del 06/11/2026. Pago contado. PDF recibido; soporte pendiente de carga en Storage.',
  expectedReceiptFilePath: 'expenses/f014a09e-0ed9-411d-91a3-925a877f9cd6/2026-11-29T11-51-01-928Z-faa7885.pdf',
  expectedAttachmentCount: 1,
}

describe('updateExpenseDocumentSupport', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUser.mockResolvedValue({ data: { user: { id: 'staff-user' } }, error: null })
    rpc.mockResolvedValue({
      data: {
        expense_id: expenseId,
        document_support_status: 'pending_review',
        notes: expected.notes,
        changed_fields: ['document_support_status', 'notes'],
      },
      error: null,
    })
    getSupabaseClientMock.mockReturnValue({
      client: { auth: { getUser }, rpc } as never,
      error: null,
    })
  })

  it('uses the authenticated RPC and sends only the two authorized values plus concurrency guards', async () => {
    const result = await updateExpenseDocumentSupport(expenseId, expected)

    expect(getUser).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenCalledWith('update_expense_document_support', {
      p_expense_id: expenseId,
      p_document_support_status: expected.documentSupportStatus,
      p_notes: expected.notes,
      p_expected_document_support_status: expected.expectedDocumentSupportStatus,
      p_expected_notes: expected.expectedNotes,
      p_expected_receipt_file_path: expected.expectedReceiptFilePath,
      p_expected_attachment_count: 1,
    })
    expect(result.changed_fields).toEqual(['document_support_status', 'notes'])
  })

  it('rejects a missing authenticated user before calling the RPC', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })

    await expect(updateExpenseDocumentSupport(expenseId, expected))
      .rejects.toThrow('Se requiere una sesión autenticada')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('rejects an invalid status before calling the RPC', async () => {
    await expect(updateExpenseDocumentSupport(expenseId, {
      ...expected,
      documentSupportStatus: 'unsupported' as never,
    })).rejects.toThrow('El estado documental no es válido')

    expect(rpc).not.toHaveBeenCalled()
  })

  it('rejects oversized notes before calling the RPC', async () => {
    await expect(updateExpenseDocumentSupport(expenseId, {
      ...expected,
      notes: 'x'.repeat(2001),
    })).rejects.toThrow('no puede superar los 2000 caracteres')

    expect(rpc).not.toHaveBeenCalled()
  })

  it('does not fall back to a direct table update when the narrow RPC fails', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'financial_staff_authorization_required' } })

    await expect(updateExpenseDocumentSupport(expenseId, expected))
      .rejects.toThrow('financial_staff_authorization_required')
    expect(rpc).toHaveBeenCalledOnce()
  })
})
