import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ExpenseListItem } from '../../features/expenses/types'
import { V3ExpenseWorkspace } from './V3ExpenseWorkspace'

const expense = {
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
  subtotal: 10,
  tax_rate: 21,
  tax_amount: 2.1,
  total: 12.1,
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
} as ExpenseListItem

describe('V3ExpenseWorkspace document support', () => {
  it('renders the existing support form separately from financial and fiscal facts', () => {
    const html = renderToStaticMarkup(createElement(V3ExpenseWorkspace, {
      expense,
      onBack: vi.fn(),
      onRefresh: vi.fn(async () => undefined),
      onEdit: vi.fn(),
      onCreateSimilar: vi.fn(),
    }))

    expect(html).toContain('Soporte documental')
    expect(html).toContain('Notas del soporte')
    expect(html).toContain('Revisión interna')
    expect(html).toContain('Riesgo fiscal')
    expect(html).toContain('Subir un archivo no lo valida como factura ni aprueba su deducción.')
    expect(html).not.toContain('name="subtotal"')
    expect(html).not.toContain('name="is_deductible"')
  })
})
