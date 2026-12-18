import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { LeadDraftRecord } from '../../features/leadDrafts/types'
import type { LeadListItem } from '../../features/leads/types'
import { V3LeadWorkspace } from './V3LeadWorkspace'

function createLead(customer_type: LeadListItem['customer_type'] = null): LeadListItem {
  return {
    id: 'synthetic-lead',
    display_code: 'LEAD-QA-1',
    full_name: 'QA Synthetic Lead',
    phone: '000000000',
    email: 'qa@example.invalid',
    city: 'QA Sintético',
    status: 'new',
    customer_type,
  }
}

function createDraft(customerType?: 'particular' | 'empresa'): LeadDraftRecord {
  return {
    id: 'synthetic-draft',
    intake_submission_id: 'synthetic-intake',
    suggested_full_name: 'QA Synthetic Lead',
    phone: '000000000',
    email: 'qa@example.invalid',
    city: 'QA Sintético',
    postal_code: null,
    status: 'ready_for_review',
    matched_lead_id: 'synthetic-lead',
    normalized_input: {
      ...(customerType ? { customerType } : {}),
      submittedAt: '2026-12-09T12:00:00.000Z',
      fullName: 'QA Synthetic Lead',
      phone: '000000000',
      email: 'qa@example.invalid',
      serviceNeedLabel: 'residential',
      scopeNotes: null,
      propertyType: 'piso',
      sqmBand: null,
      rooms: null,
      bathrooms: null,
      hasOutdoorAreas: null,
      hasPets: null,
      requestedServiceDate: null,
      preferredTimeSlot: 'flexible',
      serviceFrequencyLabel: 'one_off',
      preferredQuoteChannel: 'email',
      consentQuoteProcessing: true,
      postalCode: null,
      city: 'QA Sintético',
      urgencyLabel: 'flexible',
      previousCleaningIssues: null,
      legacyUnusedField: null,
    },
    quote_draft_seed: {
      status: 'draft',
      serviceSummary: 'Limpieza residencial',
      notes: '',
      requestedServiceDate: null,
      preferredTimeSlot: 'flexible',
      preferredQuoteChannel: 'email',
    },
    pricing_breakdown: null,
    ai_email_draft: null,
    ai_whatsapp_draft: null,
    ai_draft_status: 'not_generated',
  }
}

function renderWorkspace(lead: LeadListItem, draft: LeadDraftRecord) {
  return renderToStaticMarkup(createElement(V3LeadWorkspace, {
    lead,
    draft,
    quotes: [],
    client: null,
    onBack: () => undefined,
    onRefresh: async () => undefined,
    onOpenQuote: () => undefined,
    onOpenClient: () => undefined,
  }))
}

describe('V3LeadWorkspace customer type', () => {
  it.each([
    ['particular', 'Particular'],
    ['empresa', 'Empresa'],
  ] as const)('shows %s in the lead workspace', (customerType, label) => {
    const html = renderWorkspace(createLead(), createDraft(customerType))

    expect(html).toContain(`Tipo de cliente</dt><dd>${label}</dd>`)
  })

  it('uses the lead value when an associated draft has no classification', () => {
    const html = renderWorkspace(createLead('empresa'), createDraft())

    expect(html).toContain('Tipo de cliente</dt><dd>Empresa</dd>')
  })

  it('does not invent a value for historical unclassified records', () => {
    const html = renderWorkspace(createLead(), createDraft())

    expect(html).not.toContain('Tipo de cliente')
  })
})
