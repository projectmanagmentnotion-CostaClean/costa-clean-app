import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ExpenseListItem } from '../../features/expenses/types'
import { V3ExpenseWorkspace } from './V3ExpenseWorkspace'

const expense: ExpenseListItem = {
  id: '00000000-0000-4000-8000-000000000001',
  display_code: 'EXP-TEST-DOCUMENT-SUPPORT',
  expense_date: '2026-01-01',
  accounting_date: null,
  due_date: null,
  supplier_name: 'Proveedor de fixture local',
  supplier_tax_id: null,
  category: 'otros',
  subcategory: null,
  description: 'Comprobación local del soporte documental',
  document_type: 'factura',
  reference_number: 'TEST-ONLY',
  payment_method: 'cash',
  payment_status: 'paid',
  currency: 'EUR',
  subtotal: 100,
  tax_rate: 21,
  tax_amount: 21,
  total: 121,
  is_deductible: true,
  deductible_percentage: 100,
  affects_quarterly_closure: true,
  affects_annual_closure: true,
  receipt_file_url: 'storage://expense-receipts/test-only/existing.pdf',
  receipt_file_path: 'test-only/existing.pdf',
  attachment_count: 1,
  document_support_status: 'pending_review',
  fiscal_review_status: 'pending',
  fiscal_risk_level: 'medium',
  manager_note: null,
  ai_fiscal_classification: null,
  ai_deductibility_percentage: null,
  ai_vat_deductibility_percentage: null,
  ai_estimated_deductible_base: null,
  ai_estimated_deductible_vat: null,
  ai_fiscal_confidence: null,
  ai_fiscal_risk_level: null,
  ai_fiscal_reasoning: null,
  ai_fiscal_flags: null,
  ai_fiscal_model: null,
  ai_fiscal_analyzed_at: null,
  ai_fiscal_source_version: null,
  notes: 'Nota documental existente',
}

function renderWorkspace() {
  return renderToStaticMarkup(createElement(V3ExpenseWorkspace, {
    expense,
    onBack: vi.fn(),
    onRefresh: vi.fn(async () => undefined),
    onEdit: vi.fn(),
    onCreateSimilar: vi.fn(),
  }))
}

describe('V3ExpenseWorkspace', () => {
  it('keeps the total, base and IVA in one labelled financial reading order', () => {
    const html = renderWorkspace()
    expect(html).toContain('Resumen financiero del gasto')
    expect(html).toContain('Base imponible')
    expect(html).toContain('IVA (21%)')
    expect(html).toContain('Total')
    expect(html.indexOf('Base imponible')).toBeLessThan(html.indexOf('IVA (21%)'))
    expect(html.indexOf('IVA (21%)')).toBeLessThan(html.indexOf('Total'))
    expect((html.match(/<dt>Total<\/dt>/g) ?? [])).toHaveLength(1)
    expect((html.match(/121,00\s*€/g) ?? [])).toHaveLength(1)
  })

  it('uses one primary next action and explicit private-document actions', () => {
    const html = renderWorkspace()
    expect((html.match(/v3-action--primary/g) ?? [])).toHaveLength(2)
    expect(html).toContain('v3-finance-action-group')
    expect(html).not.toContain('v3-sticky-action-bar')
    expect(html).toContain('Abrir documento')
    expect(html).toContain('Sustituir documento')
    expect(html).toContain('Eliminar documento')
    expect(html).toContain('Documento y revisión')
  })

  it('keeps the programmatic file picker out of the keyboard path', () => {
    const html = renderWorkspace()
    expect(html).toContain('type="file"')
    expect(html).toContain('tabindex="-1"')
    expect(html).toContain('aria-hidden="true"')
  })

  it('renders support fields separately from financial and fiscal facts', () => {
    const html = renderWorkspace()
    expect(html).toContain('Soporte documental')
    expect(html).toContain('Notas del soporte')
    expect(html).toContain('Subir un archivo no lo valida como factura ni aprueba su deducción.')
    expect(html).not.toContain('name="subtotal"')
    expect(html).not.toContain('name="is_deductible"')
  })
})
