import type { NormalizedExpenseProposal } from './expenseNormalizationContract'
import { normalizeExpenseProposal } from './expenseNormalization'
import { createMissingField, type ExtractionProposal, type ExtractedField } from './expenseExtractionContract'
import { normalizeTaxId } from './expenseNormalizationTaxId'
import type { ExpenseCategory, ExpenseDocumentType, ExpensePaymentMethod, ExpenseUpsertInput } from './types'
import type { ExpenseDuplicateCandidate, SupplierIdentityCandidate } from './expenseSupplierIntelligence'

export type DuplicateDecision = 'CREATE_NEW' | 'USE_EXISTING' | 'CANCEL'
export type SupplierMasterDecision = 'CREATE_NEW' | 'LINK_EXISTING' | 'NONE'

export interface ExpenseConfirmationInput {
  confirmed: boolean
  supplierCandidate: SupplierIdentityCandidate | null
  duplicateDecision: DuplicateDecision
  duplicateCandidate: ExpenseDuplicateCandidate | null
  category: ExpenseCategory | string
  description: string
  paymentMethod: ExpensePaymentMethod | string | null
  supplierName?: string | null
  supplierTaxId?: string | null
  supplierContactName?: string | null
  supplierMasterDecision?: SupplierMasterDecision
  supplierId?: string | null
  notes?: string | null
}

export interface ExpenseProposalReviewEdits {
  documentType: string
  supplierName: string
  supplierTaxId: string
  supplierTradingName: string
  supplierContactName: string
  supplierEmail: string
  supplierPhone: string
  supplierAddress: string
  supplierWebsite: string
  invoiceNumber: string
  concept: string
  issueDate: string
  net: string
  tax: string
  gross: string
  vatLines: Array<{ rate: string; base: string; tax: string }>
}

export type ExpenseConfirmationResult = {
  ok: true
  payload: ExpenseUpsertInput
  source: 'human-confirmed-normalized-proposal'
} | {
  ok: false
  errors: string[]
}

function requiredText(value: string | null | undefined): string | null {
  const normalized = value?.trim()
  return normalized || null
}

function decimalNumber(value: string | null | undefined): number | null {
  if (!value || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value)) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function documentType(value: string | null | undefined): ExpenseDocumentType {
  if (value === 'INVOICE') return 'factura'
  if (value === 'RECEIPT') return 'ticket'
  if (value === 'PAYROLL') return 'nomina'
  if (value === 'INSURANCE') return 'seguro'
  if (value === 'TGSS_CONTRIBUTION') return 'cotizacion_tgss'
  return 'otro'
}

function fieldWithReviewValue<T extends string>(field: ExtractedField<T>, input: string): ExtractedField<T> {
  const value = input.trim()
  if (!value) return createMissingField<T>()
  return { value: value as T, rawValue: value, confidence: 1, source: 'reviewer', ...(field.value === value && field.evidence ? { evidence: field.evidence } : {}) }
}

/** Re-runs the strict canonical normalizer over the values the reviewer edited. */
export function normalizeExpenseProposalReview(
  proposal: NormalizedExpenseProposal,
  edits: ExpenseProposalReviewEdits,
): NormalizedExpenseProposal {
  const extraction = structuredClone(proposal.extraction) as ExtractionProposal
  extraction.documentType = fieldWithReviewValue(extraction.documentType, edits.documentType)
  extraction.supplier.rawName = fieldWithReviewValue(extraction.supplier.rawName, edits.supplierName)
  extraction.supplier.legalNameCandidate = fieldWithReviewValue(extraction.supplier.legalNameCandidate, edits.supplierName)
  extraction.supplier.taxId = fieldWithReviewValue(extraction.supplier.taxId, edits.supplierTaxId)
  extraction.supplier.normalizedTaxIdCandidate = fieldWithReviewValue(extraction.supplier.normalizedTaxIdCandidate, edits.supplierTaxId)
  extraction.supplier.commercialNameCandidate = fieldWithReviewValue(extraction.supplier.commercialNameCandidate, edits.supplierTradingName)
  extraction.supplier.email = fieldWithReviewValue(extraction.supplier.email, edits.supplierEmail)
  extraction.supplier.phone = fieldWithReviewValue(extraction.supplier.phone, edits.supplierPhone)
  extraction.supplier.address = fieldWithReviewValue(extraction.supplier.address, edits.supplierAddress)
  extraction.supplier.website = fieldWithReviewValue(extraction.supplier.website, edits.supplierWebsite)
  extraction.invoice.number = fieldWithReviewValue(extraction.invoice.number, edits.invoiceNumber)
  extraction.invoice.concept = fieldWithReviewValue(extraction.invoice.concept, edits.concept)
  extraction.invoice.issueDate = fieldWithReviewValue(extraction.invoice.issueDate, edits.issueDate)
  extraction.amounts.net = fieldWithReviewValue(extraction.amounts.net, edits.net)
  extraction.amounts.tax = fieldWithReviewValue(extraction.amounts.tax, edits.tax)
  extraction.amounts.gross = fieldWithReviewValue(extraction.amounts.gross, edits.gross)
  extraction.vatLines = edits.vatLines.map((line, index) => {
    const source = proposal.extraction.vatLines[index]
    return {
      rate: fieldWithReviewValue(source?.rate ?? createMissingField<string>(), line.rate),
      base: fieldWithReviewValue(source?.base ?? createMissingField<string>(), line.base),
      tax: fieldWithReviewValue(source?.tax ?? createMissingField<string>(), line.tax),
    }
  })
  return normalizeExpenseProposal(extraction)
}

export function buildConfirmedExpensePayload(proposal: NormalizedExpenseProposal, input: ExpenseConfirmationInput): ExpenseConfirmationResult {
  const errors: string[] = []
  const nonVatDocument = ['PAYROLL', 'INSURANCE', 'TGSS_CONTRIBUTION'].includes(proposal.documentType.normalizedValue ?? '')
  if (!input.confirmed) errors.push('La confirmación humana es obligatoria.')
  if (proposal.reviewStatus === 'BLOCKED') errors.push('La propuesta contiene errores bloqueantes.')
  if (!nonVatDocument && proposal.reconciliation.status !== 'MATCH') errors.push('La base, el IVA y el total deben cuadrar con todas las líneas de IVA.')
  if (input.duplicateDecision === 'CANCEL') errors.push('La creación fue cancelada por el usuario.')
  if (input.duplicateDecision === 'USE_EXISTING' && !input.duplicateCandidate) errors.push('Selecciona el gasto existente que quieres reutilizar.')
  if (input.supplierMasterDecision === 'LINK_EXISTING' && !requiredText(input.supplierId)) errors.push('Selecciona el proveedor del maestro que quieres vincular.')
  const category = requiredText(input.category)
  const description = requiredText(input.description)
  const expenseDate = proposal.invoice.issueDate.normalizedValue
  const currency = proposal.invoice.currency.normalizedValue
  const subtotal = decimalNumber(proposal.amounts.net.normalizedValue) ?? (nonVatDocument ? decimalNumber(proposal.amounts.gross.normalizedValue) : null)
  const taxAmount = decimalNumber(proposal.amounts.tax.normalizedValue) ?? (nonVatDocument ? 0 : null)
  const total = decimalNumber(proposal.amounts.gross.normalizedValue)
  if (!category) errors.push('La categoría es obligatoria.')
  if (!description) errors.push('La descripción es obligatoria.')
  if (!expenseDate) errors.push('La fecha del gasto debe estar confirmada.')
  if (!currency || currency !== 'EUR') errors.push('Solo se puede confirmar una propuesta en EUR.')
  if (total === null || subtotal === null || taxAmount === null) errors.push(nonVatDocument ? 'El importe total debe estar disponible para confirmar.' : 'Base, IVA y total deben estar disponibles para confirmar.')
  if (errors.length) return { ok: false, errors }
  const supplierName = input.supplierName?.trim() ?? input.supplierCandidate?.supplierName ?? proposal.supplier.legalNameCandidate.normalizedValue ?? proposal.supplier.rawName.normalizedValue
  if (!supplierName) return { ok: false, errors: ['El proveedor debe quedar identificado antes de confirmar.'] }
  const taxId = input.supplierTaxId?.trim() ?? input.supplierCandidate?.supplierTaxId ?? proposal.supplier.normalizedTaxIdCandidate.normalizedValue ?? proposal.supplier.taxId.normalizedValue
  if (taxId && normalizeTaxId(taxId).status !== 'VALID') return { ok: false, errors: ['El identificador fiscal debe ser válido o quedar vacío.'] }
  const vatLines = nonVatDocument ? [] : proposal.vatLines.flatMap((line) => {
    const rate = decimalNumber(line.rate.normalizedValue)
    const base = decimalNumber(line.base.normalizedValue)
    const tax = decimalNumber(line.tax.normalizedValue)
    return rate === null || base === null || tax === null ? [] : [{ rate, base, tax }]
  })
  const uniqueVatRates = [...new Set(vatLines.map((line) => line.rate))]
  return {
    ok: true,
    source: 'human-confirmed-normalized-proposal',
    payload: {
      expense_date: expenseDate!, supplier_name: supplierName, supplier_tax_id: taxId || null,
      category: category!, description: description!, document_type: documentType(proposal.documentType.normalizedValue), reference_number: proposal.invoice.number.normalizedValue,
      currency: currency!, subtotal: subtotal!, tax_rate: uniqueVatRates.length === 1 ? uniqueVatRates[0]! : 0,
      tax_amount: taxAmount!, total: total!, vat_lines: vatLines, payment_method: input.paymentMethod, payment_status: 'pending',
      supplier_master_decision: input.supplierMasterDecision ?? 'NONE',
      supplier_id: input.supplierMasterDecision === 'LINK_EXISTING' ? input.supplierId ?? null : null,
      supplier_master: {
        legal_name: supplierName,
        trading_name: proposal.supplier.commercialNameCandidate.normalizedValue,
        tax_id: taxId || null,
        contact_name: input.supplierContactName?.trim() || null,
        email: proposal.supplier.email.normalizedValue,
        phone: proposal.supplier.phone.normalizedValue,
        website: proposal.supplier.website.normalizedValue,
        address: proposal.supplier.address.normalizedValue,
      },
      document_support_status: 'pending_review', fiscal_review_status: 'pending', fiscal_risk_level: 'medium', notes: input.notes?.trim() || null,
    },
  }
}
