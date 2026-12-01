import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSupabaseClient } from '../../lib/supabase'
import { recordAuditEvent } from '../auditTrail/auditTrailApi'
import { updateExpenseAttachment } from './expenseApi'

vi.mock('../../lib/supabase', () => ({ getSupabaseClient: vi.fn() }))
vi.mock('../auditTrail/auditTrailApi', () => ({ recordAuditEvent: vi.fn(async () => undefined) }))

const getSupabaseClientMock = vi.mocked(getSupabaseClient)
const update = vi.fn((...args: [Record<string, unknown>]) => {
  void args
  return { eq: vi.fn(async () => ({ error: null })) }
})
const from = vi.fn(() => ({ update }))

describe('updateExpenseAttachment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getSupabaseClientMock.mockReturnValue({ client: { from } as never, error: null })
  })

  it('changes and audits only the attachment pointer and count', async () => {
    await updateExpenseAttachment('expense-qa', 'expenses/expense-qa/receipt.pdf')

    expect(from).toHaveBeenCalledWith('expenses')
    expect(update).toHaveBeenCalledWith({
      receipt_file_path: 'expenses/expense-qa/receipt.pdf',
      receipt_file_url: 'storage://expense-receipts/expenses/expense-qa/receipt.pdf',
      attachment_count: 1,
    })
    expect(recordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      changedFields: ['receipt_file_path', 'receipt_file_url', 'attachment_count'],
      newValues: {
        receipt_file_path: 'expenses/expense-qa/receipt.pdf',
        receipt_file_url: 'storage://expense-receipts/expenses/expense-qa/receipt.pdf',
        attachment_count: 1,
      },
    }))
    expect(update.mock.calls[0]?.[0]).not.toHaveProperty('document_support_status')
    expect(update.mock.calls[0]?.[0]).not.toHaveProperty('is_deductible')
    expect(update.mock.calls[0]?.[0]).not.toHaveProperty('fiscal_review_status')
  })
})
