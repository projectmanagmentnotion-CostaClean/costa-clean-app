import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getSupabaseClient } from '../../lib/supabase'
import { recordAuditEvent } from '../auditTrail/auditTrailApi'
import { updateExpense } from './expenseApi'

vi.mock('../../lib/supabase', () => ({ getSupabaseClient: vi.fn() }))
vi.mock('../auditTrail/auditTrailApi', () => ({ recordAuditEvent: vi.fn() }))

const mockedGetSupabaseClient = vi.mocked(getSupabaseClient)
const mockedRecordAuditEvent = vi.mocked(recordAuditEvent)

function setupUpdate(data: { id: string } | null) {
  const maybeSingle = vi.fn(async () => ({ data, error: null }))
  const select = vi.fn(() => ({ maybeSingle }))
  const eq = vi.fn(() => ({ select }))
  const update = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ update }))
  const client = { from }
  mockedGetSupabaseClient.mockReturnValue({ client: client as never, error: null })
  return { client, from, update, eq, select, maybeSingle }
}

describe('expense update authorization feedback and audit behavior', () => {
  beforeEach(() => vi.clearAllMocks())

  it('does not claim success or record an audit when RLS updates zero rows', async () => {
    const { from, update, eq, select, maybeSingle } = setupUpdate(null)

    await expect(updateExpense('123e4567-e89b-42d3-a456-426614174006', { notes: 'QA synthetic attempt' }))
      .rejects.toThrow('No se pudo actualizar el gasto. Puede que no exista o que no tengas permisos.')

    expect(from).toHaveBeenCalledWith('expenses')
    expect(update).toHaveBeenCalledWith({ notes: 'QA synthetic attempt' })
    expect(eq).toHaveBeenCalledWith('id', '123e4567-e89b-42d3-a456-426614174006')
    expect(select).toHaveBeenCalledWith('id')
    expect(maybeSingle).toHaveBeenCalledOnce()
    expect(mockedRecordAuditEvent).not.toHaveBeenCalled()
  })

  it('records the audit only after the database confirms one updated expense', async () => {
    setupUpdate({ id: '123e4567-e89b-42d3-a456-426614174006' })

    await updateExpense('123e4567-e89b-42d3-a456-426614174006', { notes: 'Nota QA aprobada' })

    expect(mockedRecordAuditEvent).toHaveBeenCalledWith(expect.objectContaining({
      entityType: 'expense',
      entityId: '123e4567-e89b-42d3-a456-426614174006',
      action: 'upsert',
      changedFields: ['notes'],
    }))
  })
})
