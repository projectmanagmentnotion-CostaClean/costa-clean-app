import { describe, expect, it } from 'vitest'
import { createExpenseMutationLock } from './expenseMutationLock'

describe('expense mutation lock', () => {
  it('prevents review while document support refresh is still pending', async () => {
    const lock = createExpenseMutationLock()
    const record = {
      document_support_status: 'pending_review',
      notes: 'Nota anterior',
      fiscal_review_status: 'pending',
    }
    let finishRefresh!: () => void
    const refresh = new Promise<void>((resolve) => { finishRefresh = resolve })

    expect(lock.acquire()).toBe(true)
    record.document_support_status = 'invoice_valid'
    record.notes = 'Factura verificada'
    const refreshInFlight = refresh.then(() => lock.release())

    // This is the workspace's markReviewed guard while the panel owns the lock.
    expect(lock.acquire()).toBe(false)
    expect(record).toEqual({
      document_support_status: 'invoice_valid',
      notes: 'Factura verificada',
      fiscal_review_status: 'pending',
    })

    finishRefresh()
    await refreshInFlight
    expect(lock.acquire()).toBe(true)
    record.fiscal_review_status = 'reviewed'
    lock.release()

    expect(record).toEqual({
      document_support_status: 'invoice_valid',
      notes: 'Factura verificada',
      fiscal_review_status: 'reviewed',
    })
  })
})
