import { useRef, useState, type ChangeEvent } from 'react'
import { formatCurrency, formatDateEs } from '../../app/displayFormat'
import { formatExpenseLabel } from '../../app/relationshipLabels'
import { analyzeExpenseFiscalIntelligence, saveExpenseFiscalIntelligenceResult } from '../../features/expenses/fiscalIntelligenceApi'
import { createExpenseReceiptSignedUrl, deleteExpenseReceipt, validateExpenseReceipt } from '../../features/expenses/expenseAttachmentsApi'
import { updateExpense, updateExpenseAttachment } from '../../features/expenses/expenseApi'
import { createExpenseMutationLock, type ExpenseMutationLock } from '../../features/expenses/expenseMutationLock'
import { ExpenseSupportPanel } from '../../features/expenses/ExpenseSupportPanel'
import { replaceExpenseReceipt } from '../../features/expenses/expenseReceiptWorkflow'
import { getExpenseAiFiscalClassificationLabel, getExpenseCategoryLabel, getExpenseDocumentTypeLabel, getExpenseFiscalReviewStatusLabel, getExpenseFiscalRiskLevelLabel, getExpensePaymentMethodLabel, getExpensePaymentStatusLabel, type ExpenseListItem } from '../../features/expenses/types'
import { V3ActionGroup, V3ConfirmSheet, V3DetailSection, V3Icon, V3Page, V3PageTitle, V3PrimaryAction, V3SecondaryAction } from '../components/V3Primitives'

interface V3ExpenseWorkspaceProps {
  expense: ExpenseListItem
  onBack: () => void
  onRefresh: () => Promise<void>
  onEdit: () => void
  onCreateSimilar: () => void
}

export function V3ExpenseWorkspace({ expense, onBack, onRefresh, onEdit, onCreateSimilar }: V3ExpenseWorkspaceProps) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [removeConfirmOpen, setRemoveConfirmOpen] = useState(false)
  const mutationLock = useRef<ExpenseMutationLock | null>(null)
  if (!mutationLock.current) mutationLock.current = createExpenseMutationLock()
  const activeMutationLock = mutationLock.current

  function beginMutation() {
    if (!activeMutationLock.acquire()) return false
    setBusy(true)
    setMessage(null)
    setError(null)
    return true
  }

  function endMutation() {
    activeMutationLock.release()
    setBusy(false)
  }

  async function run(action: () => Promise<void>, success: string) {
    if (!beginMutation()) return
    try { await action(); await onRefresh(); setMessage(success) } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo completar la operación.') } finally { endMutation() }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    const validationError = validateExpenseReceipt(file)
    if (validationError) { setError(validationError); return }
    await run(async () => { await replaceExpenseReceipt(expense.id, file, expense.receipt_file_path) }, expense.receipt_file_path ? 'Documento reemplazado correctamente.' : 'Documento añadido correctamente.')
  }

  async function openDocument() {
    if (!expense.receipt_file_path) return
    await run(async () => { const url = await createExpenseReceiptSignedUrl(expense.receipt_file_path!); window.open(url, '_blank', 'noopener,noreferrer') }, 'Documento abierto.')
  }

  async function removeDocument() {
    if (!expense.receipt_file_path) return
    setRemoveConfirmOpen(true)
  }

  async function confirmRemoveDocument() {
    setRemoveConfirmOpen(false)
    await run(async () => { await deleteExpenseReceipt(expense.receipt_file_path!); await updateExpenseAttachment(expense.id, null) }, 'Documento eliminado.')
  }

  async function analyze() {
    await run(async () => { const response = await analyzeExpenseFiscalIntelligence(expense); await saveExpenseFiscalIntelligenceResult(expense.id, response) }, 'Estimación fiscal asistida actualizada.')
  }

  async function markReviewed() {
    await run(async () => { await updateExpense(expense.id, { fiscal_review_status: 'reviewed' }) }, 'Revisión interna marcada como revisada.')
  }

  const needsSupport = !expense.receipt_file_path || expense.document_support_status === 'missing'
  const needsReview = expense.fiscal_review_status === 'pending' || expense.fiscal_review_status === 'observed' || expense.fiscal_risk_level === 'high'
  const primaryLabel = needsSupport ? 'Añadir documento' : needsReview ? 'Marcar como revisado' : 'Editar gasto'

  const primaryAction = needsSupport
    ? <V3PrimaryAction onClick={() => document.getElementById(`v3-expense-file-${expense.id}`)?.click()} disabled={busy}>{primaryLabel}</V3PrimaryAction>
    : needsReview
      ? <V3PrimaryAction onClick={() => void markReviewed()} disabled={busy}>{primaryLabel}</V3PrimaryAction>
      : <V3PrimaryAction onClick={onEdit}>{primaryLabel}</V3PrimaryAction>

  return <V3Page className="v3-expense-workspace">
    <button type="button" className="v3-workspace-back" onClick={onBack}><V3Icon name="back" /> Gastos</button>
    <V3PageTitle eyebrow="Gastos" title={expense.supplier_name} description={expense.description || getExpenseCategoryLabel(expense.category)} />
    <section className="v3-expense-financial-summary" aria-label="Resumen financiero del gasto">
      <p className="v3-expense-financial-summary__context">{formatExpenseLabel(expense)} · {formatDateEs(expense.expense_date)}</p>
      <dl>
        <div><dt>Base imponible</dt><dd>{formatCurrency(expense.subtotal)}</dd></div>
        <div><dt>IVA ({expense.tax_rate}%)</dt><dd>{formatCurrency(expense.tax_amount)}</dd></div>
        <div><dt>Total</dt><dd>{formatCurrency(expense.total)}</dd></div>
      </dl>
    </section>
    <V3ActionGroup className="v3-finance-action-group">
      {primaryAction}
      {needsSupport || needsReview ? <V3SecondaryAction onClick={onEdit}>Editar gasto</V3SecondaryAction> : null}
      <V3SecondaryAction onClick={onCreateSimilar}>Crear gasto similar</V3SecondaryAction>
    </V3ActionGroup>
    {message ? <p className="v3-inline-message" role="status">{message}</p> : null}
    {error ? <p className="v3-inline-message v3-inline-message--error" role="alert">{error}</p> : null}
    <input id={`v3-expense-file-${expense.id}`} className="v3-visually-hidden" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => void upload(event)} tabIndex={-1} aria-hidden="true" />
    <V3DetailSection title="Contexto">
      <dl className="v3-facts">
        <div><dt>Categoría</dt><dd>{getExpenseCategoryLabel(expense.category)}</dd></div>
        <div><dt>Pago</dt><dd>{getExpensePaymentStatusLabel(expense.payment_status)} · {getExpensePaymentMethodLabel(expense.payment_method)}</dd></div>
        <div><dt>Referencia</dt><dd>{expense.reference_number ?? 'Sin referencia'}</dd></div>
      </dl>
    </V3DetailSection>
    <V3DetailSection title="Documento y revisión">
      <dl className="v3-facts">
        <div><dt>Tipo de documento</dt><dd>{getExpenseDocumentTypeLabel(expense.document_type)}</dd></div>
        <div><dt>Revisión interna</dt><dd>{getExpenseFiscalReviewStatusLabel(expense.fiscal_review_status)}</dd></div>
        <div><dt>Riesgo fiscal</dt><dd>{getExpenseFiscalRiskLevelLabel(expense.fiscal_risk_level)}</dd></div>
      </dl>
      <div className="v3-workspace-actions">
        {expense.receipt_file_path ? <>
          <V3SecondaryAction onClick={() => void openDocument()} disabled={busy}>Abrir documento</V3SecondaryAction>
          <V3SecondaryAction onClick={() => document.getElementById(`v3-expense-file-${expense.id}`)?.click()} disabled={busy}>Sustituir documento</V3SecondaryAction>
          <V3SecondaryAction onClick={() => void removeDocument()} disabled={busy}>Eliminar documento</V3SecondaryAction>
        </> : <V3SecondaryAction onClick={() => document.getElementById(`v3-expense-file-${expense.id}`)?.click()} disabled={busy}>Añadir documento</V3SecondaryAction>}
        <V3SecondaryAction onClick={() => void analyze()} disabled={busy}>{expense.ai_fiscal_classification ? 'Actualizar estimación asistida' : 'Analizar estimación asistida'}</V3SecondaryAction>
      </div>
      {expense.ai_fiscal_classification ? <div className="v3-assistive-note"><strong>Estimación fiscal asistida</strong><p>{getExpenseAiFiscalClassificationLabel(expense.ai_fiscal_classification)} · {expense.ai_fiscal_reasoning ?? 'Sin razonamiento registrado.'}</p><small>No es una certificación fiscal ni sustituye revisión profesional.</small></div> : null}
    </V3DetailSection>
    <V3DetailSection title="Soporte documental">
      <ExpenseSupportPanel expense={expense} onExpenseUpdated={onRefresh} onMutationStart={beginMutation} onMutationEnd={endMutation} disabled={busy} layout="v3" />
    </V3DetailSection>
    {expense.manager_note ? <V3DetailSection title="Nota de gestión"><p className="v3-section-copy">{expense.manager_note}</p></V3DetailSection> : null}
    {removeConfirmOpen ? <V3ConfirmSheet title="Eliminar documento" description="Se quitará el documento adjunto de este gasto." confirmLabel="Eliminar documento" busy={busy} onCancel={() => setRemoveConfirmOpen(false)} onConfirm={() => void confirmRemoveDocument()} /> : null}
  </V3Page>
}
