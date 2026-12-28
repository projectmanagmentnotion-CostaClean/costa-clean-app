import { describe, expect, it } from 'vitest'
import { parseIssuerProfile } from './issuerProfile'

describe('parseIssuerProfile', () => {
  it('accepts a complete synthetic profile with optional banking details', () => {
    expect(parseIssuerProfile({
      legalName: 'Synthetic QA Issuer',
      taxId: 'SYNTH-0001',
      addressLines: ['1 Synthetic Street'],
      paymentMethodLabel: 'Transferencia de prueba',
      bankAccount: null,
    })).toEqual({
      legalName: 'Synthetic QA Issuer',
      taxId: 'SYNTH-0001',
      addressLines: ['1 Synthetic Street'],
      paymentMethodLabel: 'Transferencia de prueba',
      bankAccount: null,
    })
  })

  it('rejects missing fields, oversized values, and unexpected properties', () => {
    expect(parseIssuerProfile({})).toBeNull()
    expect(parseIssuerProfile({
      legalName: 'x'.repeat(201),
      taxId: 'SYNTH-0001',
      addressLines: ['1 Synthetic Street'],
      paymentMethodLabel: 'Transferencia de prueba',
      bankAccount: null,
    })).toBeNull()
    expect(parseIssuerProfile({
      legalName: 'Synthetic QA Issuer',
      taxId: 'SYNTH-0001',
      addressLines: ['1 Synthetic Street'],
      paymentMethodLabel: 'Transferencia de prueba',
      bankAccount: null,
      credential: 'unexpected',
    })).toBeNull()
  })
})
