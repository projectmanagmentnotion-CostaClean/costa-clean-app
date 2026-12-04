import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { createServerFixtureProposal } from '../../../supabase/functions/expense-document-extraction/fixtureProposal'
import { getSupabaseClient } from '../../lib/supabase'
import { createExpenseExtractionClient, createOpenAiExpenseExtractionClient } from './expenseExtractionClient'

vi.mock('../../lib/supabase', () => ({ getSupabaseClient: vi.fn() }))

const mockedGetSupabaseClient = vi.mocked(getSupabaseClient)
const input = {
  captureDocumentId: 'doc-1',
  captureSessionId: 'session-1',
  originalFilename: 'fixture-n52-cert-success.png',
  mimeType: 'image/png',
  sizeBytes: 10,
  sha256: 'a'.repeat(64),
}

describe('N5.2 frontend to Edge connection', () => {
  const invoke = vi.fn()

  beforeEach(() => {
    invoke.mockReset()
    mockedGetSupabaseClient.mockReturnValue({
      client: { functions: { invoke } } as never,
      error: null,
    })
  })

  it('invokes the authenticated Edge Function with the exact request contract', async () => {
    invoke.mockResolvedValue({
      data: {
        ok: true,
        extractionId: 'extraction-1',
        attempt: 1,
        proposal: createServerFixtureProposal(),
        metadata: { provider: 'fixture', providerVersion: 'n5.2-fixture-v1', model: null },
        reused: false,
      },
      error: null,
    })

    const result = await createExpenseExtractionClient().requestExtraction(input)

    expect(invoke).toHaveBeenCalledWith('expense-document-extraction', {
      body: { captureDocumentId: 'doc-1', mode: 'extract' },
    })
    expect(result).toMatchObject({ ok: true, metadata: { provider: 'fixture', providerVersion: 'n5.2-fixture-v1', model: null } })
  })

  it('routes the Product extraction boundary to the dedicated OpenAI Edge Function', async () => {
    invoke.mockResolvedValue({
      data: {
        ok: true,
        extractionId: 'extraction-openai-1',
        attempt: 1,
        proposal: createServerFixtureProposal(),
        metadata: { provider: 'openai', providerVersion: 'n55-openai-responses-v1', model: 'gpt-4.1-mini' },
        reused: false,
      },
      error: null,
    })

    await expect(createOpenAiExpenseExtractionClient().requestExtraction(input)).resolves.toMatchObject({
      ok: true,
      metadata: { provider: 'openai', providerVersion: 'n55-openai-responses-v1' },
    })
    expect(invoke).toHaveBeenCalledWith('expense-document-openai-extraction', {
      body: { captureDocumentId: 'doc-1', mode: 'extract' },
    })
  })

  it('supports retry without exposing unrelated capture metadata to the Edge request', async () => {
    invoke.mockResolvedValue({ data: { ok: false, errorCode: 'EXTRACTION_PROVIDER_UNAVAILABLE', errorMessageSafe: 'El proveedor QA no está disponible.', metadata: null }, error: null })

    const result = await createExpenseExtractionClient().requestExtraction(input, 'retry')

    expect(invoke).toHaveBeenCalledWith('expense-document-extraction', {
      body: { captureDocumentId: 'doc-1', mode: 'retry' },
    })
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ ok: false, errorCode: 'EXTRACTION_PROVIDER_UNAVAILABLE' })
  })

  it('preserves retry eligibility only when the server returns a persisted attempt identity', async () => {
    invoke.mockResolvedValue({ data: { ok: false, errorCode: 'INVALID_PROVIDER_RESPONSE', errorMessageSafe: 'La propuesta no es válida.', extractionId: 'extraction-1', attempt: 1, retryable: true, metadata: null }, error: null })
    await expect(createOpenAiExpenseExtractionClient().requestExtraction(input)).resolves.toMatchObject({ ok: false, extractionId: 'extraction-1', attempt: 1, retryable: true })
    invoke.mockResolvedValue({ data: { ok: false, errorCode: 'INVALID_PROVIDER_RESPONSE', errorMessageSafe: 'La propuesta no es válida.', extractionId: 'extraction-1', attempt: 2, retryable: false, metadata: null }, error: null })
    await expect(createOpenAiExpenseExtractionClient().requestExtraction(input)).resolves.toMatchObject({ ok: false, extractionId: 'extraction-1', attempt: 2, retryable: false })
  })

  it('preserves a canonical safe error from FunctionsHttpError.context', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(new Response(JSON.stringify({ ok: false, errorCode: 'EXTRACTION_PROVIDER_UNAVAILABLE', errorMessageSafe: 'Proveedor no disponible.', metadata: null }))),
    })

    const result = await createExpenseExtractionClient().requestExtraction(input)

    expect(result).toMatchObject({ ok: false, errorCode: 'EXTRACTION_PROVIDER_UNAVAILABLE' })
  })

  it('preserves runtime configuration errors from FunctionsHttpError.context', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: new FunctionsHttpError(new Response(JSON.stringify({ ok: false, errorCode: 'EXTRACTION_RUNTIME_NOT_CONFIGURED', errorMessageSafe: 'Runtime no configurado.', metadata: null }))),
    })

    await expect(createExpenseExtractionClient().requestExtraction(input)).resolves.toMatchObject({
      ok: false,
      errorCode: 'EXTRACTION_RUNTIME_NOT_CONFIGURED',
    })
  })

  it.each([
    ['non-JSON HTTP body', new FunctionsHttpError(new Response('not-json'))],
    ['fetch failure', new FunctionsFetchError({ cause: 'network' })],
    ['relay failure', new FunctionsRelayError({ region: 'eu-west-1' })],
    ['unknown failure', new Error('private transport detail')],
  ])('fails closed for %s', async (_label, error) => {
    invoke.mockResolvedValue({ data: null, error })

    await expect(createExpenseExtractionClient().requestExtraction(input)).resolves.toMatchObject({
      ok: false,
      errorCode: 'EXTRACTION_FAILED',
      errorMessageSafe: 'No se pudo completar la extracción documental.',
    })
  })

  it('fails closed when the Edge response is malformed', async () => {
    invoke.mockResolvedValue({ data: { ok: true, proposal: { schemaVersion: 1 } }, error: null })

    await expect(createExpenseExtractionClient().requestExtraction(input)).resolves.toMatchObject({
      ok: false,
      errorCode: 'INVALID_PROVIDER_RESPONSE',
    })
  })

  it('rejects unknown error codes without reflecting provider-private details', async () => {
    invoke.mockResolvedValue({
      data: { ok: false, errorCode: 'PRIVATE_PROVIDER_ERROR', errorMessageSafe: 'stack: secret-token', metadata: null },
      error: null,
    })

    const result = await createExpenseExtractionClient().requestExtraction(input)

    expect(result).toEqual({ ok: false, errorCode: 'INVALID_PROVIDER_RESPONSE', errorMessageSafe: 'La respuesta de extracción no es válida.', metadata: null })
    expect(JSON.stringify(result)).not.toContain('secret-token')
  })
})
