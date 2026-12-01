import { getSupabaseClient } from '../../lib/supabase'
import type { ExpenseListItem } from './types'

export interface ExpenseSupplierRecord {
  id: string
  legal_name: string
  trading_name: string | null
  tax_id: string | null
  normalized_tax_id: string | null
  contact_name: string | null
  email: string | null
  phone: string | null
  website: string | null
  address: string | null
  notes: string | null
  status: 'active' | 'archived'
  created_at: string
  updated_at: string
}

export interface ExpenseSupplierInput {
  legal_name: string
  trading_name?: string | null
  tax_id?: string | null
  contact_name?: string | null
  email?: string | null
  phone?: string | null
  website?: string | null
  address?: string | null
  notes?: string | null
  status?: 'active' | 'archived'
}

const SUPPLIER_SELECT = 'id,legal_name,trading_name,tax_id,normalized_tax_id,contact_name,email,phone,website,address,notes,status,created_at,updated_at'
const MAX_LENGTHS = { legal_name: 250, trading_name: 250, tax_id: 40, contact_name: 250, email: 320, phone: 80, website: 500, address: 1000, notes: 2000 } as const

function normalizedSupplierInput(input: ExpenseSupplierInput): ExpenseSupplierInput {
  const output: ExpenseSupplierInput = { legal_name: input.legal_name.trim() }
  if (input.status !== undefined) output.status = input.status
  for (const key of Object.keys(MAX_LENGTHS) as Array<keyof typeof MAX_LENGTHS>) {
    const raw = input[key]
    if (raw === undefined) continue
    const value = typeof raw === 'string' ? raw.trim() : ''
    if (value.length > MAX_LENGTHS[key]) throw new Error(`El campo ${key} supera el máximo permitido.`)
    if (key === 'legal_name') continue
    output[key] = value || null
  }
  if (!output.legal_name) throw new Error('La razón social es obligatoria.')
  if (output.status !== undefined && output.status !== 'active' && output.status !== 'archived') throw new Error('El estado del proveedor no es válido.')
  return output
}

function requireAuthenticatedClient() {
  const { client, error } = getSupabaseClient()
  if (error || !client) throw new Error(error ?? 'No se pudo crear el cliente Supabase.')
  return client
}

export async function listExpenseSuppliers(): Promise<ExpenseSupplierRecord[]> {
  const client = requireAuthenticatedClient()
  const { data: authData, error: authError } = await client.auth.getUser()
  if (authError || !authData.user) throw new Error('Se requiere una sesión autenticada para ver proveedores.')
  const { data, error } = await client.from('expense_suppliers').select(SUPPLIER_SELECT).order('legal_name', { ascending: true })
  if (error) throw new Error(error.message || 'No se pudieron cargar los proveedores.')
  return (data ?? []) as unknown as ExpenseSupplierRecord[]
}

export async function saveExpenseSupplier(input: ExpenseSupplierInput, supplierId?: string): Promise<ExpenseSupplierRecord> {
  const client = requireAuthenticatedClient()
  const { data: authData, error: authError } = await client.auth.getUser()
  if (authError || !authData.user) throw new Error('Se requiere una sesión autenticada para guardar un proveedor.')
  const payload = normalizedSupplierInput(input)
  const query = supplierId
    ? client.from('expense_suppliers').update(payload).eq('id', supplierId)
    : client.from('expense_suppliers').insert(payload)
  const { data, error } = await query.select(SUPPLIER_SELECT).single()
  if (error || !data) throw new Error(error?.message || 'No se pudo guardar el proveedor.')
  return data as unknown as ExpenseSupplierRecord
}

export interface LinkExpenseToSupplierResult {
  linked: true
  reused: boolean
  expense_id: string
  supplier_id: string
}

export async function linkExpenseToSupplier(expenseId: string, supplierId: string): Promise<LinkExpenseToSupplierResult> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu
  if (!uuid.test(expenseId) || !uuid.test(supplierId)) throw new Error('El identificador del gasto o proveedor no es válido.')
  const client = requireAuthenticatedClient()
  const { data: authData, error: authError } = await client.auth.getUser()
  if (authError || !authData.user) throw new Error('Se requiere una sesión autenticada para vincular el gasto.')
  const { data, error } = await client.rpc('link_expense_to_supplier', {
    p_expense_id: expenseId,
    p_supplier_id: supplierId,
  })
  if (error) throw new Error(error.message || 'No se pudo vincular el gasto al proveedor.')
  if (!data || typeof data !== 'object' || !('linked' in data) || data.linked !== true || !('reused' in data) || typeof data.reused !== 'boolean' || !('expense_id' in data) || data.expense_id !== expenseId || !('supplier_id' in data) || data.supplier_id !== supplierId) {
    throw new Error('La respuesta de vinculación del gasto no es válida.')
  }
  return data as LinkExpenseToSupplierResult
}

export interface ExpenseSupplierHistoryItem {
  id: string
  display_code: string | null
  expense_date: string
  document_type: string
  reference_number: string | null
  description: string
  total: number
  receipt_file_path: string | null
  linkage: 'linked' | 'tax_id_candidate' | 'name_candidate'
}

function foldSupplierName(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toUpperCase().replace(/[^A-Z0-9]+/gu, ' ').trim().replace(/\s+/gu, ' ')
}

function foldSupplierTaxId(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[^A-Z0-9]/gu, '')
}

export function buildExpenseSupplierHistory(
  supplier: Pick<ExpenseSupplierRecord, 'id' | 'legal_name' | 'tax_id' | 'normalized_tax_id'>,
  expenses: readonly ExpenseListItem[],
): ExpenseSupplierHistoryItem[] {
  const wantedTaxId = foldSupplierTaxId(supplier.normalized_tax_id ?? supplier.tax_id)
  const wantedName = foldSupplierName(supplier.legal_name)
  return expenses.flatMap((expense) => {
    let linkage: ExpenseSupplierHistoryItem['linkage'] | null = null
    if (expense.supplier_id === supplier.id) linkage = 'linked'
    else if (expense.supplier_id) return []
    else if (wantedTaxId && foldSupplierTaxId(expense.supplier_tax_id) === wantedTaxId) linkage = 'tax_id_candidate'
    else if (wantedName && foldSupplierName(expense.supplier_name) === wantedName) linkage = 'name_candidate'
    if (!linkage) return []
    return [{
      id: expense.id,
      display_code: expense.display_code ?? null,
      expense_date: expense.expense_date,
      document_type: expense.document_type,
      reference_number: expense.reference_number ?? null,
      description: expense.description,
      total: expense.total,
      receipt_file_path: expense.receipt_file_path ?? null,
      linkage,
    }]
  }).sort((left, right) => right.expense_date.localeCompare(left.expense_date) || left.id.localeCompare(right.id))
}

export async function listExpenseSupplierHistory(supplierId: string, knownExpenses?: readonly ExpenseListItem[]): Promise<ExpenseSupplierHistoryItem[]> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(supplierId)) {
    throw new Error('El identificador del proveedor no es válido.')
  }
  const client = requireAuthenticatedClient()
  const { data: authData, error: authError } = await client.auth.getUser()
  if (authError || !authData.user) throw new Error('Se requiere una sesión autenticada para ver el historial.')
  const { data: supplierData, error: supplierError } = await client.from('expense_suppliers')
    .select('id,legal_name,tax_id,normalized_tax_id')
    .eq('id', supplierId)
    .single()
  if (supplierError || !supplierData) throw new Error(supplierError?.message || 'No se encontró el proveedor solicitado.')
  let expenses = knownExpenses
  if (!expenses) {
    const { data, error } = await client.from('expenses')
      .select('id,display_code,expense_date,document_type,reference_number,description,total,receipt_file_path,supplier_id,supplier_name,supplier_tax_id')
      .order('expense_date', { ascending: false })
    if (error) throw new Error(error.message || 'No se pudo cargar el historial del proveedor.')
    expenses = (data ?? []) as unknown as ExpenseListItem[]
  }
  return buildExpenseSupplierHistory(supplierData as Pick<ExpenseSupplierRecord, 'id' | 'legal_name' | 'tax_id' | 'normalized_tax_id'>, expenses)
}
