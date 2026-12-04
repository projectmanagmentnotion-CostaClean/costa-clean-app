import type { ExpenseListItem } from './types'
import type { NormalizedExpenseProposal } from './expenseNormalizationContract'
import type { ExpenseSupplierRecord } from './expenseSuppliersApi'

export type SupplierMatchLevel = 'EXACT_TAX_ID' | 'EXACT_NAME' | 'STRONG_NAME' | 'WEAK_CONTEXT' | 'NO_MATCH'
export type DuplicateLevel = 'EXACT' | 'HIGH' | 'POSSIBLE'

export interface SupplierIdentityCandidate {
  expenseId: string
  supplierName: string
  supplierTaxId: string | null
  score: number
  level: SupplierMatchLevel
  reasons: string[]
}

export interface ExpenseSupplierMatchCandidate {
  supplierId: string
  legalName: string
  taxId: string | null
  score: number
  exactTaxId: boolean
  reasons: string[]
}

export interface ExpenseDuplicateCandidate {
  expenseId: string
  level: DuplicateLevel
  score: number
  reasons: string[]
}

export interface SupplierIntelligenceResult {
  candidates: SupplierIdentityCandidate[]
  duplicates: ExpenseDuplicateCandidate[]
}

function fold(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ')
}

export function normalizeSupplierTaxId(value: string | null | undefined): string | null {
  // Match the database's normalized_tax_id expression so punctuation variants
  // do not create false negatives between capture and the supplier master.
  const normalized = (value ?? '').toUpperCase().replace(/[^A-Z0-9]/gu, '')
  return normalized || null
}

function numberValue(value: string | null | undefined): number | null {
  if (!value || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value)) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function supplierName(proposal: NormalizedExpenseProposal): string | null {
  for (const key of ['legalNameCandidate', 'commercialNameCandidate', 'rawName']) {
    const value = proposal.supplier[key]?.normalizedValue?.trim()
    if (value) return value
  }
  return null
}

function supplierTaxId(proposal: NormalizedExpenseProposal): string | null {
  return normalizeSupplierTaxId(proposal.supplier.normalizedTaxIdCandidate?.normalizedValue ?? proposal.supplier.taxId?.normalizedValue)
}

export function findSupplierCandidates(proposal: NormalizedExpenseProposal, expenses: ExpenseListItem[]): SupplierIdentityCandidate[] {
  const wantedName = fold(supplierName(proposal))
  const wantedTaxId = supplierTaxId(proposal)
  if (!wantedName && !wantedTaxId) return []

  return expenses.map((expense) => {
    const reasons: string[] = []
    const existingTaxId = normalizeSupplierTaxId(expense.supplier_tax_id)
    const existingName = fold(expense.supplier_name)
    let score = 0
    let level: SupplierMatchLevel = 'NO_MATCH'
    if (wantedTaxId && existingTaxId && wantedTaxId === existingTaxId) {
      score = 100; level = 'EXACT_TAX_ID'; reasons.push('El identificador fiscal coincide exactamente.')
    } else if (wantedName && existingName === wantedName) {
      score = 85; level = 'EXACT_NAME'; reasons.push('El nombre normalizado coincide exactamente.')
    } else if (wantedName && existingName && (existingName.includes(wantedName) || wantedName.includes(existingName))) {
      score = 65; level = 'STRONG_NAME'; reasons.push('El nombre normalizado comparte una coincidencia fuerte.')
    }
    return { expenseId: expense.id, supplierName: expense.supplier_name, supplierTaxId: existingTaxId, score, level, reasons }
  }).filter((candidate) => candidate.score > 0).sort((a, b) => b.score - a.score || a.expenseId.localeCompare(b.expenseId))
}

export function findExpenseSupplierCandidates(proposal: NormalizedExpenseProposal, suppliers: ExpenseSupplierRecord[]): ExpenseSupplierMatchCandidate[] {
  const wantedTaxId = normalizeSupplierTaxId(proposal.supplier.normalizedTaxIdCandidate.normalizedValue ?? proposal.supplier.taxId.normalizedValue)
  const wantedName = fold(proposal.supplier.legalNameCandidate.normalizedValue ?? proposal.supplier.commercialNameCandidate.normalizedValue ?? proposal.supplier.rawName.normalizedValue)
  if (!wantedName && !wantedTaxId) return []
  return suppliers.filter((supplier) => supplier.status === 'active').flatMap((supplier) => {
    const taxId = normalizeSupplierTaxId(supplier.normalized_tax_id ?? supplier.tax_id)
    const legalName = fold(supplier.legal_name)
    const exactTaxId = Boolean(wantedTaxId && taxId && wantedTaxId === taxId)
    const exactName = Boolean(wantedName && legalName && wantedName === legalName)
    const strongName = Boolean(wantedName && legalName && (legalName.includes(wantedName) || wantedName.includes(legalName)))
    const reasons = [
      ...(exactTaxId ? ['El NIF/CIF coincide exactamente.'] : []),
      ...(exactName ? ['La razón social coincide exactamente.'] : []),
      ...(!exactName && strongName ? ['La razón social tiene una coincidencia aproximada.'] : []),
    ]
    const score = exactTaxId ? 100 : exactName ? 90 : strongName ? 65 : 0
    return score ? [{ supplierId: supplier.id, legalName: supplier.legal_name, taxId, score, exactTaxId, reasons }] : []
  }).sort((left, right) => right.score - left.score || left.supplierId.localeCompare(right.supplierId))
}

export function findExpenseDuplicates(proposal: NormalizedExpenseProposal, expenses: ExpenseListItem[]): ExpenseDuplicateCandidate[] {
  const issueDate = proposal.invoice.issueDate.normalizedValue
  const invoiceNumber = fold(proposal.invoice.number.normalizedValue)
  const gross = numberValue(proposal.amounts.gross.normalizedValue)
  const wantedTaxId = normalizeSupplierTaxId(proposal.supplier.normalizedTaxIdCandidate.normalizedValue ?? proposal.supplier.taxId.normalizedValue)
  const wantedName = fold(proposal.supplier.legalNameCandidate.normalizedValue ?? proposal.supplier.commercialNameCandidate.normalizedValue ?? proposal.supplier.rawName.normalizedValue)
  return expenses.map((expense) => {
    const reasons: string[] = []
    const existingTaxId = normalizeSupplierTaxId(expense.supplier_tax_id)
    const existingName = fold(expense.supplier_name)
    const sameTaxId = Boolean(wantedTaxId && existingTaxId && wantedTaxId === existingTaxId)
    const sameName = Boolean(wantedName && existingName && wantedName === existingName)
    const sameNumber = Boolean(invoiceNumber && fold(expense.reference_number) === invoiceNumber)
    const sameDate = Boolean(issueDate && expense.expense_date.slice(0, 10) === issueDate)
    const sameGross = gross !== null && Math.abs(expense.total - gross) < 0.005
    if (sameTaxId) reasons.push('El NIF/CIF coincide exactamente.')
    if (sameName) reasons.push('El nombre del proveedor coincide exactamente.')
    if (sameNumber) reasons.push('El número de documento coincide.')
    if (sameDate) reasons.push('La fecha coincide.')
    if (sameGross) reasons.push('El importe total coincide.')
    const score = (sameTaxId ? 100 : sameName ? 35 : 0) + (sameNumber ? 50 : 0) + (sameGross ? 25 : 0) + (sameDate ? 10 : 0)
    const level: DuplicateLevel | null = sameTaxId && sameNumber
      ? 'EXACT'
      : sameNumber && sameGross
        ? 'HIGH'
        : (sameTaxId && sameGross) || (sameName && sameNumber) || (sameName && sameGross && sameDate)
          ? 'POSSIBLE'
          : null
    return level ? { expenseId: expense.id, level, score, reasons } : null
  }).filter((candidate): candidate is ExpenseDuplicateCandidate => candidate !== null).sort((a, b) => b.score - a.score || a.expenseId.localeCompare(b.expenseId))
}

export function buildExpenseSupplierIntelligence(proposal: NormalizedExpenseProposal, expenses: ExpenseListItem[]): SupplierIntelligenceResult {
  return { candidates: findSupplierCandidates(proposal, expenses), duplicates: findExpenseDuplicates(proposal, expenses) }
}
