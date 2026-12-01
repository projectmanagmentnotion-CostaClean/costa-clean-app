import { useEffect, useState, type FormEvent } from 'react'
import { updateExpenseDocumentSupport } from './expenseApi'
import type { ExpenseDocumentSupportStatus, ExpenseListItem } from './types'
import {
  expenseDocumentSupportStatuses,
  getExpenseDocumentSupportStatusLabel,
} from './types'
import { ExpenseSupportFieldset } from './ExpenseSupportFieldset'

interface ExpenseSupportPanelProps {
  expense: ExpenseListItem
  onExpenseUpdated: () => Promise<void>
  onMutationStart?: () => boolean
  onMutationEnd?: () => void
  disabled?: boolean
  layout?: 'legacy' | 'v3'
}

export function ExpenseSupportPanel({
  expense,
  onExpenseUpdated,
  onMutationStart,
  onMutationEnd,
  disabled = false,
  layout = 'legacy',
}: ExpenseSupportPanelProps) {
  const [documentSupportStatus, setDocumentSupportStatus] = useState<ExpenseDocumentSupportStatus>(
    expense.document_support_status as ExpenseDocumentSupportStatus,
  )
  const [notes, setNotes] = useState(expense.notes ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

  useEffect(() => {
    setDocumentSupportStatus(expense.document_support_status as ExpenseDocumentSupportStatus)
    setNotes(expense.notes ?? '')
    setSaveError(null)
    setSaveSuccess(null)
  }, [expense.id, expense.document_support_status, expense.notes])

  const normalizedNotes = notes.trim() || null
  const isDirty = documentSupportStatus !== expense.document_support_status || normalizedNotes !== (expense.notes?.trim() || null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (onMutationStart && !onMutationStart()) return
    setSaveError(null)
    setSaveSuccess(null)
    setIsSaving(true)

    try {
      const result = await updateExpenseDocumentSupport(expense.id, {
        documentSupportStatus,
        notes: normalizedNotes,
        expectedDocumentSupportStatus: expense.document_support_status as ExpenseDocumentSupportStatus,
        expectedNotes: expense.notes,
        expectedReceiptFilePath: expense.receipt_file_path,
        expectedAttachmentCount: expense.attachment_count,
      })

      setSaveSuccess(result.changed_fields.length > 0
        ? 'Estado documental y nota guardados con auditoría.'
        : 'No había cambios que guardar.')

      try {
        await onExpenseUpdated()
      } catch {
        setSaveSuccess(null)
        setSaveError('Los cambios se guardaron, pero la ficha no se pudo actualizar. Recarga el gasto para ver el estado vigente.')
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'No se pudo guardar el soporte documental.')
    } finally {
      setIsSaving(false)
      onMutationEnd?.()
    }
  }

  if (layout === 'v3') {
    return (
      <form className="v3-form-grid v3-expense-support-form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="v3-field">
          <span>Estado documental</span>
          <select
            className="v3-input"
            value={documentSupportStatus}
            onChange={(event) => {
              setDocumentSupportStatus(event.target.value as ExpenseDocumentSupportStatus)
              setSaveError(null)
              setSaveSuccess(null)
            }}
            disabled={isSaving || disabled}
          >
            {expenseDocumentSupportStatuses.map((status) => (
              <option key={status} value={status}>{getExpenseDocumentSupportStatusLabel(status)}</option>
            ))}
          </select>
        </label>

        <label className="v3-field">
          <span>Notas del soporte</span>
          <textarea
            className="v3-input v3-textarea"
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value)
              setSaveError(null)
              setSaveSuccess(null)
            }}
            maxLength={2000}
            rows={3}
            disabled={isSaving || disabled}
          />
        </label>

        <p className="v3-expense-support-form__hint">
          Subir un archivo no lo valida como factura ni aprueba su deducción. Este cambio solo guarda el estado documental y la nota; no altera revisión, riesgo ni importes.
        </p>
        {saveError ? <p className="v3-inline-message v3-inline-message--error" role="alert">{saveError}</p> : null}
        {saveSuccess ? <p className="v3-inline-message" role="status">{saveSuccess}</p> : null}
        <button type="submit" className="v3-action v3-action--primary" disabled={!isDirty || isSaving || disabled}>
          {isSaving ? 'Guardando…' : 'Guardar soporte documental'}
        </button>
      </form>
    )
  }

  return (
    <section className="data-section cc-expense-surface">
      <div className="section-header page-header-actions">
        <div>
          <h2>Soporte documental</h2>
          <p>Esta superficie gestiona ticket, factura y trazabilidad documental sin mezclar edicion fiscal.</p>
        </div>
      </div>

      <ExpenseSupportFieldset
        expense={expense}
        documentType={expense.document_type}
        documentSupportStatus={expense.document_support_status}
        onExpenseUpdated={onExpenseUpdated}
      />

      <form className="form-grid" onSubmit={(event) => void handleSubmit(event)}>
        <label className="form-field">
          <span>Estado documental</span>
          <select
            value={documentSupportStatus}
            onChange={(event) => {
              setDocumentSupportStatus(event.target.value as ExpenseDocumentSupportStatus)
              setSaveError(null)
              setSaveSuccess(null)
            }}
            disabled={isSaving || disabled}
          >
            {expenseDocumentSupportStatuses.map((status) => (
              <option key={status} value={status}>{getExpenseDocumentSupportStatusLabel(status)}</option>
            ))}
          </select>
        </label>

        <label className="form-field form-field-full">
          <span>Notas del soporte</span>
          <textarea
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value)
              setSaveError(null)
              setSaveSuccess(null)
            }}
            maxLength={2000}
            rows={3}
            disabled={isSaving || disabled}
          />
        </label>

        <p className="form-field-full">
          Este cambio no determina la deducibilidad ni modifica la revisión o el riesgo fiscal.
        </p>

        {saveError ? <p className="form-field-full cc-alert cc-alert--error" role="alert">{saveError}</p> : null}
        {saveSuccess ? <p className="form-field-full cc-alert cc-alert--success" role="status">{saveSuccess}</p> : null}

        <div className="form-field-full form-actions">
          <button type="submit" className="primary-button" disabled={!isDirty || isSaving || disabled}>
            {isSaving ? 'Guardando...' : 'Guardar soporte documental'}
          </button>
        </div>
      </form>
    </section>
  )
}
