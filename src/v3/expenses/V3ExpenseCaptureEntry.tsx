import { useEffect, useMemo, useRef, useState } from 'react'
import { attachExpenseCaptureDocument, cancelExpenseCaptureSession, confirmExpenseCapture, createExpenseCaptureSession } from '../../features/expenses/expenseCaptureApi'
import { buildConfirmedExpensePayload, normalizeExpenseProposalReview, type DuplicateDecision, type ExpenseProposalReviewEdits, type SupplierMasterDecision } from '../../features/expenses/expenseConfirmation'
import { createOpenAiExpenseExtractionClient } from '../../features/expenses/expenseExtractionClient'
import type { ExtractionProposal } from '../../features/expenses/expenseExtractionContract'
import { createExpenseNormalizationClient } from '../../features/expenses/expenseNormalizationClient'
import type { NormalizedExpenseProposal } from '../../features/expenses/expenseNormalizationContract'
import { buildExpenseSupplierIntelligence, findExpenseSupplierCandidates } from '../../features/expenses/expenseSupplierIntelligence'
import { listExpenseSuppliers, type ExpenseSupplierRecord } from '../../features/expenses/expenseSuppliersApi'
import { expenseCategories, expensePaymentMethods, type ExpenseListItem } from '../../features/expenses/types'
import { validateExpenseCaptureFile, type ExpenseCaptureDocumentContract, type ExpenseCaptureSessionContract, type ExpenseCaptureSource, type ExpenseCaptureStatus } from '../../features/expenses/expenseCaptureFoundation'
import { V3ActionGroup, V3Field, V3Input, V3Page, V3PageTitle, V3PrimaryAction, V3SecondaryAction, V3Select, V3Textarea } from '../components/V3Primitives'

interface Props { expenses: ExpenseListItem[]; onRefresh: () => Promise<void>; onComplete: () => void; onManual: () => void; onCancel: () => void }

const optionalProposalFields = (proposal: ExtractionProposal) => [
  { label: 'Dirección', field: proposal.supplier.address },
  { label: 'Vencimiento', field: proposal.invoice.dueDate },
  { label: 'Método de pago', field: proposal.payment.method },
]

const confidenceProposalFields = (proposal: ExtractionProposal) => [
  { label: 'Nombre documental', field: proposal.supplier.rawName },
  { label: 'Nombre comercial', field: proposal.supplier.commercialNameCandidate },
  { label: 'Identificador fiscal', field: proposal.supplier.taxId },
  { label: 'Correo del proveedor', field: proposal.supplier.email },
  { label: 'Teléfono del proveedor', field: proposal.supplier.phone },
  { label: 'Dirección del proveedor', field: proposal.supplier.address },
  { label: 'Sitio web del proveedor', field: proposal.supplier.website },
  { label: 'Número de factura', field: proposal.invoice.number },
  { label: 'Concepto', field: proposal.invoice.concept },
  { label: 'Fecha de emisión', field: proposal.invoice.issueDate },
  { label: 'Base imponible', field: proposal.amounts.net },
  { label: 'IVA total', field: proposal.amounts.tax },
  { label: 'Total', field: proposal.amounts.gross },
  ...proposal.vatLines.flatMap((line, index) => [
    { label: `Línea IVA ${index + 1} tipo`, field: line.rate },
    { label: `Línea IVA ${index + 1} base`, field: line.base },
    { label: `Línea IVA ${index + 1} impuesto`, field: line.tax },
  ]),
]

function proposalValue<T>(field: { value: T | null }): string { return field.value === null ? 'No detectado' : String(field.value) }
function amountValue<T>(field: { value: T | null }, currency: string | null): string {
  const value = proposalValue(field)
  return value === 'No detectado' || !currency ? value : `${value} ${currency}`
}

function describeEvidence(field: { source: string; evidence?: { page?: number; text?: string } }) {
  if (field.source === 'missing') return 'Sin evidencia documental.'
  const page = field.evidence?.page ? `Página ${field.evidence.page}` : 'Página no identificada'
  const text = field.evidence?.text?.trim()
  return text ? `${page} · «${text}»` : `${page} · evidencia de origen ${field.source}`
}

function createReviewEdits(proposal: NormalizedExpenseProposal): ExpenseProposalReviewEdits {
  return {
    documentType: proposal.documentType.normalizedValue ?? 'UNKNOWN',
    supplierName: proposal.supplier.legalNameCandidate.normalizedValue ?? proposal.supplier.rawName.normalizedValue ?? '',
    supplierTaxId: proposal.supplier.normalizedTaxIdCandidate.normalizedValue ?? proposal.supplier.taxId.normalizedValue ?? '',
    supplierContactName: '',
    supplierTradingName: proposal.supplier.commercialNameCandidate.normalizedValue ?? '',
    supplierEmail: proposal.supplier.email.normalizedValue ?? '',
    supplierPhone: proposal.supplier.phone.normalizedValue ?? '',
    supplierAddress: proposal.supplier.address.normalizedValue ?? '',
    supplierWebsite: proposal.supplier.website.normalizedValue ?? '',
    invoiceNumber: proposal.invoice.number.normalizedValue ?? '',
    concept: proposal.invoice.concept.normalizedValue ?? '',
    issueDate: proposal.invoice.issueDate.normalizedValue ?? '',
    net: proposal.amounts.net.normalizedValue ?? '',
    tax: proposal.amounts.tax.normalizedValue ?? '',
    gross: proposal.amounts.gross.normalizedValue ?? '',
    vatLines: proposal.vatLines.map((line) => ({
      rate: line.rate.normalizedValue ?? '',
      base: line.base.normalizedValue ?? '',
      tax: line.tax.normalizedValue ?? '',
    })),
  }
}

// La propuesta nunca crea el gasto automáticamente; requiere confirmación humana.

export function V3ExpenseCaptureEntry({ expenses, onRefresh, onComplete, onManual, onCancel }: Props) {
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const [status, setStatus] = useState<ExpenseCaptureStatus>('IDLE')
  const [session, setSession] = useState<ExpenseCaptureSessionContract | null>(null)
  const [document, setDocument] = useState<ExpenseCaptureDocumentContract | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [suppliers, setSuppliers] = useState<ExpenseSupplierRecord[]>([])
  const [supplierLoadError, setSupplierLoadError] = useState<string | null>(null)
  const [supplierMasterDecision, setSupplierMasterDecision] = useState<SupplierMasterDecision>('NONE')
  const [supplierId, setSupplierId] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [extractionState, setExtractionState] = useState<'IDLE' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED'>('IDLE')
  const [extractionRetryable, setExtractionRetryable] = useState(false)
  const [proposal, setProposal] = useState<ExtractionProposal | null>(null)
  const [normalizationId, setNormalizationId] = useState<string | null>(null)
  const [normalizationState, setNormalizationState] = useState<'IDLE' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED'>('IDLE')
  const [normalizedProposal, setNormalizedProposal] = useState<NormalizedExpenseProposal | null>(null)
  const [reviewEdits, setReviewEdits] = useState<ExpenseProposalReviewEdits>({
    documentType: 'UNKNOWN', supplierName: '', supplierTaxId: '', supplierTradingName: '', supplierContactName: '', supplierEmail: '', supplierPhone: '', supplierAddress: '', supplierWebsite: '', invoiceNumber: '', concept: '', issueDate: '', net: '', tax: '', gross: '', vatLines: [],
  })
  const [category, setCategory] = useState('otros')
  const [description, setDescription] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('other')
  const [notes, setNotes] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [duplicateDecision, setDuplicateDecision] = useState<DuplicateDecision>('CREATE_NEW')
  const [duplicateExpenseId, setDuplicateExpenseId] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [confirmationError, setConfirmationError] = useState<string | null>(null)
  const [confirmationResult, setConfirmationResult] = useState<{ expense_id: string; reused: boolean } | null>(null)

  const reviewedProposal = useMemo(
    () => normalizedProposal ? normalizeExpenseProposalReview(normalizedProposal, reviewEdits) : null,
    [normalizedProposal, reviewEdits],
  )
  const supplierIntelligence = useMemo(
    () => reviewedProposal ? buildExpenseSupplierIntelligence(reviewedProposal, expenses) : null,
    [reviewedProposal, expenses],
  )
  const supplierMasterCandidates = useMemo(
    () => reviewedProposal ? findExpenseSupplierCandidates(reviewedProposal, suppliers) : [],
    [reviewedProposal, suppliers],
  )

  useEffect(() => () => { if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current) }, [])
  useEffect(() => {
    let active = true
    void listExpenseSuppliers().then((items) => {
      if (active) { setSuppliers(items); setSupplierLoadError(null) }
    }).catch(() => {
      if (active) setSupplierLoadError('No se pudo consultar el maestro de proveedores. Puedes continuar sin vincular un proveedor.')
    })
    return () => { active = false }
  }, [])
  function move(next: ExpenseCaptureStatus) { setStatus(next) }

  async function handleFile(source: Extract<ExpenseCaptureSource, 'camera' | 'upload'>, nextFile: File | undefined, replaceCurrent = false) {
    if (!nextFile) return
    setError(null); move('VALIDATING')
    const validationError = validateExpenseCaptureFile(nextFile)
    if (validationError) { setError(validationError); setStatus('ERROR'); return }
    if (replaceCurrent && session) {
      try { await cancelExpenseCaptureSession(session.id) } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'No se pudo sustituir el documento.'); setStatus('ERROR'); return
      }
      clearCaptureState()
      move('VALIDATING')
    }
    let nextSession: ExpenseCaptureSessionContract | null = null
    try {
      move('UPLOADING'); nextSession = await createExpenseCaptureSession(source)
      const nextDocument = await attachExpenseCaptureDocument(nextSession, nextFile)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = URL.createObjectURL(nextFile)
      setPreviewUrl(previewUrlRef.current); setSession(nextSession); setDocument(nextDocument); setFile(nextFile); setStatus('READY_FOR_REVIEW')
    } catch (cause) {
      if (nextSession) await cancelExpenseCaptureSession(nextSession.id).catch(() => undefined)
      setError(cause instanceof Error ? cause.message : 'No se pudo preparar el documento.'); setStatus('ERROR')
    }
  }

  function clearCaptureState() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = null
    if (uploadInputRef.current) uploadInputRef.current.value = ''
    if (cameraInputRef.current) cameraInputRef.current.value = ''
    setPreviewUrl(null); setSession(null); setDocument(null); setFile(null); setStatus('IDLE')
    setExtractionState('IDLE'); setExtractionRetryable(false); setProposal(null); setNormalizationId(null); setNormalizationState('IDLE'); setNormalizedProposal(null)
    setReviewEdits({ documentType: 'UNKNOWN', supplierName: '', supplierTaxId: '', supplierTradingName: '', supplierContactName: '', supplierEmail: '', supplierPhone: '', supplierAddress: '', supplierWebsite: '', invoiceNumber: '', concept: '', issueDate: '', net: '', tax: '', gross: '', vatLines: [] })
    setCategory('otros'); setDescription(''); setPaymentMethod('other'); setNotes(''); setConfirmed(false); setDuplicateDecision('CREATE_NEW'); setDuplicateExpenseId('')
    setSupplierMasterDecision('NONE'); setSupplierId('')
    setConfirmationResult(null); setConfirmationError(null); setError(null)
  }

  async function discardCapture() {
    try { if (session) await cancelExpenseCaptureSession(session.id) } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo limpiar la captura.'); setStatus('ERROR'); return
    }
    clearCaptureState()
    onCancel()
  }

  function replaceDocument() {
    uploadInputRef.current?.click()
  }

  async function extractDocument() {
    if (!session || !document || !file) return
    const extractionMode = extractionRetryable ? 'retry' : 'extract'
    setExtractionRetryable(false)
    setError(null); setExtractionState('PROCESSING'); setNormalizationState('IDLE'); setNormalizationId(null); setNormalizedProposal(null); setReviewEdits({ documentType: 'UNKNOWN', supplierName: '', supplierTaxId: '', supplierTradingName: '', supplierContactName: '', supplierEmail: '', supplierPhone: '', supplierAddress: '', supplierWebsite: '', invoiceNumber: '', concept: '', issueDate: '', net: '', tax: '', gross: '', vatLines: [] }); setConfirmationResult(null); setConfirmed(false); setDuplicateDecision('CREATE_NEW'); setDuplicateExpenseId('')
    try {
      const result = await createOpenAiExpenseExtractionClient().requestExtraction({ captureDocumentId: document.id, captureSessionId: session.id, originalFilename: file.name, mimeType: file.type, sizeBytes: file.size, sha256: document.sha256 }, extractionMode)
      if (!result.ok) { setProposal(null); setExtractionState('FAILED'); setExtractionRetryable(result.retryable === true); setError(result.errorMessageSafe); return }
      setProposal(result.proposal); setExtractionState('SUCCEEDED'); setNormalizationState('PROCESSING'); setConfirmationError(null)
      const normalized = await createExpenseNormalizationClient().requestNormalization(result.extractionId)
      if (!normalized.ok) { setNormalizationState('FAILED'); setError(normalized.errorMessageSafe); return }
      setNormalizationId(normalized.normalizationId); setNormalizedProposal(normalized.normalizedProposal)
      setReviewEdits(createReviewEdits(normalized.normalizedProposal))
      // Similarity is advisory. Never silently turn a possible match into a
      // reuse decision; the reviewer must choose it explicitly.
      setDuplicateDecision('CREATE_NEW')
      const matches = findExpenseSupplierCandidates(normalized.normalizedProposal, suppliers)
      setSupplierMasterDecision(matches.length ? 'NONE' : 'CREATE_NEW')
      setSupplierId('')
      setDescription(normalized.normalizedProposal.invoice.concept.normalizedValue ?? 'Gasto documentado')
      setNormalizationState('SUCCEEDED')
    } catch {
      setExtractionState('FAILED'); setNormalizationState('FAILED'); setError('No se pudo completar la extracción y normalización.')
    }
  }

  async function confirmCapture() {
    if (!session || !document || !reviewedProposal || !normalizationId) return
    const duplicateCandidate = duplicateDecision === 'USE_EXISTING' ? supplierIntelligence?.duplicates.find((candidate) => candidate.expenseId === duplicateExpenseId) ?? null : null
    const input = { confirmed, supplierCandidate: null, supplierName: reviewEdits.supplierName, supplierTaxId: reviewEdits.supplierTaxId, supplierContactName: reviewEdits.supplierContactName, supplierMasterDecision, supplierId, duplicateDecision, duplicateCandidate, category, description, paymentMethod, notes }
    const built = buildConfirmedExpensePayload(reviewedProposal, input)
    if (!built.ok) { setConfirmationError(built.errors.join(' ')); return }
    setConfirming(true); setConfirmationError(null)
    try {
      const result = await confirmExpenseCapture(session, document, normalizationId, `N55-CONFIRM-${session.id}`, { ...input, payload: built.payload })
      setConfirmationResult(result)
      try { await onRefresh() } catch { setConfirmationError('El gasto se guardó, pero no se pudo actualizar la lista. Recarga la vista.') }
    } catch (cause) {
      setConfirmationError(cause instanceof Error ? cause.message : 'No se pudo guardar el gasto confirmado.')
    } finally { setConfirming(false) }
  }

  function updateReviewEdit<K extends keyof ExpenseProposalReviewEdits>(field: K, value: ExpenseProposalReviewEdits[K]) {
    setReviewEdits((current) => ({ ...current, [field]: value }))
    if (field === 'concept') setDescription(value as string)
  }

  function updateVatLine(index: number, field: keyof ExpenseProposalReviewEdits['vatLines'][number], value: string) {
    setReviewEdits((current) => ({
      ...current,
      vatLines: current.vatLines.map((line, lineIndex) => lineIndex === index ? { ...line, [field]: value } : line),
    }))
  }

  function addVatLine() {
    setReviewEdits((current) => ({ ...current, vatLines: [...current.vatLines, { rate: '', base: '', tax: '' }] }))
  }

  function removeVatLine(index: number) {
    setReviewEdits((current) => ({ ...current, vatLines: current.vatLines.filter((_, lineIndex) => lineIndex !== index) }))
  }

  if (session && document && file) {
    const currency = proposal?.invoice.currency.value ?? null
    const isNonVatDocument = ['PAYROLL', 'INSURANCE', 'TGSS_CONTRIBUTION'].includes(reviewedProposal?.documentType.normalizedValue ?? '')
    const missingFields = proposal ? optionalProposalFields(proposal).filter(({ field }) => field.value === null) : []
    const lowConfidenceFields = proposal ? confidenceProposalFields(proposal).filter(({ field }) => field.confidence !== null && field.confidence < 0.85) : []
    const confidenceLabel = proposal?.confidence.overall === null ? 'Confianza no disponible' : `Confianza global: ${Math.round((proposal?.confidence.overall ?? 0) * 100)}%`
    return <V3Page className="v3-expense-capture-page"><V3PageTitle eyebrow="Captura documental" title={confirmationResult ? 'Gasto confirmado' : 'Documento preparado'} description={confirmationResult ? 'La captura quedó vinculada al gasto y registrada con trazabilidad.' : 'La extracción y normalización preparan una propuesta. El gasto solo se guarda después de tu confirmación explícita.'} /><input ref={uploadInputRef} className="v3-visually-hidden" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" aria-label="Sustituir documento" onChange={(event) => { const selected = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void handleFile('upload', selected, true) }} /><section className="v3-expense-capture-preview" aria-label="Revisión del documento"><div className="v3-expense-capture-preview__media">{previewUrl ? (file.type === 'application/pdf' ? <iframe src={previewUrl} title="Vista previa del contenido PDF" /> : <img src={previewUrl} alt="Vista previa del documento seleccionado" />) : <span aria-hidden="true">Documento</span>}</div><dl><div><dt>Nombre</dt><dd>{file.name}</dd></div><div><dt>Tipo</dt><dd>{file.type}</dd></div><div><dt>Tamaño</dt><dd>{Math.ceil(file.size / 1024)} KB</dd></div><div><dt>Estado</dt><dd>{normalizationState === 'PROCESSING' ? 'Normalizando documento…' : confirmationResult ? 'Gasto confirmado' : extractionState === 'PROCESSING' ? 'Analizando documento…' : normalizedProposal ? 'Propuesta lista para confirmar' : 'Preparado · pendiente de revisión'}</dd></div><div><dt>Huella SHA-256</dt><dd className="v3-expense-capture-preview__hash">{document.sha256}</dd></div></dl></section><p className="v3-inline-message" role="status">La extracción y normalización son propuestas. La persistencia exige revisión y confirmación humana.</p>{proposal ? <section className="v3-expense-extraction-proposal" aria-label="Propuesta de extracción"><h2>Propuesta para revisión</h2><p className="v3-inline-message">Datos detectados · pendientes de confirmar.</p><details className="v3-expense-capture-evidence"><summary>Consultar evidencia por campo</summary><dl>{confidenceProposalFields(proposal).map(({ label, field }) => <div key={label}><dt>{label}</dt><dd>{describeEvidence(field)}</dd></div>)}</dl></details><div className="v3-expense-extraction-group"><h3>Proveedor</h3><dl><div><dt>Nombre documental</dt><dd>{proposalValue(proposal.supplier.rawName)}</dd></div><div><dt>Identificador fiscal candidato</dt><dd>{proposalValue(proposal.supplier.taxId)}</dd></div></dl></div><div className="v3-expense-extraction-group"><h3>Factura</h3><dl><div><dt>Concepto detectado</dt><dd>{proposalValue(proposal.invoice.concept)}</dd></div><div><dt>Número</dt><dd>{proposalValue(proposal.invoice.number)}</dd></div><div><dt>Fecha de emisión</dt><dd>{proposalValue(proposal.invoice.issueDate)}</dd></div><div><dt>Moneda</dt><dd>{proposalValue(proposal.invoice.currency)}</dd></div></dl></div><div className="v3-expense-extraction-group"><h3>Importes e IVA</h3><dl><div><dt>Base</dt><dd>{amountValue(proposal.amounts.net, currency)}</dd></div><div><dt>IVA</dt><dd>{amountValue(proposal.amounts.tax, currency)}</dd></div><div><dt>Total</dt><dd>{amountValue(proposal.amounts.gross, currency)}</dd></div><div><dt>Líneas IVA</dt><dd>{proposal.vatLines.length}</dd></div></dl><ul className="v3-expense-extraction-vat-lines" aria-label="Líneas IVA detectadas">{proposal.vatLines.map((line, index) => <li key={`${line.rate.value ?? 'iva'}-${index}`}><span>{proposalValue(line.rate)}%</span><span>Base {amountValue(line.base, currency)}</span><span>IVA {amountValue(line.tax, currency)}</span></li>)}</ul></div><div className="v3-expense-extraction-confidence" role="status"><p className="v3-inline-message">{confidenceLabel}</p>{missingFields.length ? <p className="v3-inline-message">Campos no detectados: {missingFields.map(({ label }) => label).join(', ')}.</p> : null}{lowConfidenceFields.length ? <p className="v3-inline-message v3-inline-message--warning">Confianza baja: {lowConfidenceFields.map(({ label }) => label).join(', ')}. Revisión manual requerida.</p> : null}</div></section> : null}{reviewedProposal && !confirmationResult ? (
        <section className="v3-expense-extraction-proposal" aria-label="Confirmación humana">
          <h2>Confirmación humana</h2>
          <p className="v3-inline-message">Edita la propuesta. El gasto solo se guarda tras confirmar importes y revisión humana.</p>
          <p className="v3-inline-message" role="status">Revisión: {reviewedProposal.reviewStatus}. Conciliación: {reviewedProposal.reconciliation.status}.</p>
          {reviewedProposal.reconciliation.issues.map((item) => <p key={item.code} className="v3-inline-message v3-inline-message--error">{item.messageSafe}</p>)}
          <V3Field label="Tipo documental"><V3Select value={reviewEdits.documentType} onChange={(event) => updateReviewEdit('documentType', event.target.value)}><option value="INVOICE">Factura</option><option value="RECEIPT">Ticket</option><option value="CREDIT_NOTE">Abono</option><option value="PAYROLL">Nómina</option><option value="INSURANCE">Seguro</option><option value="TGSS_CONTRIBUTION">Cotización TGSS</option><option value="OTHER">Otro</option><option value="UNKNOWN">Sin identificar</option></V3Select></V3Field>
          <V3Field label="Concepto"><V3Input value={reviewEdits.concept} onChange={(event) => updateReviewEdit('concept', event.target.value)} /></V3Field>
          <V3Field label="Proveedor"><V3Input value={reviewEdits.supplierName} onChange={(event) => updateReviewEdit('supplierName', event.target.value)} required /></V3Field>
          <V3Field label="NIF / CIF"><V3Input value={reviewEdits.supplierTaxId} onChange={(event) => updateReviewEdit('supplierTaxId', event.target.value)} aria-describedby="expense-capture-taxid-hint" /></V3Field>
          <p id="expense-capture-taxid-hint" className="v3-inline-message">Si el identificador de prueba es ficticio o inválido, bórralo; no se guardará como identificador fiscal.</p>
          <V3Field label="Maestro de proveedores"><V3Select value={supplierMasterDecision} onChange={(event) => setSupplierMasterDecision(event.target.value as SupplierMasterDecision)}><option value="CREATE_NEW" disabled={duplicateDecision === 'USE_EXISTING'}>Crear ficha al confirmar</option><option value="LINK_EXISTING" disabled={duplicateDecision === 'USE_EXISTING' || !supplierMasterCandidates.length}>Vincular proveedor existente</option><option value="NONE">{duplicateDecision === 'USE_EXISTING' ? 'No modificar proveedor del gasto reutilizado' : 'Guardar gasto sin vincular proveedor'}</option></V3Select></V3Field>
          {supplierMasterDecision === 'LINK_EXISTING' ? <V3Field label="Proveedor existente"><V3Select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} required><option value="">Selecciona proveedor</option>{supplierMasterCandidates.map((candidate) => <option key={candidate.supplierId} value={candidate.supplierId}>{candidate.legalName}{candidate.taxId ? ` · ${candidate.taxId}` : ''} · {candidate.reasons.join(' ')}</option>)}</V3Select></V3Field> : null}
          {supplierMasterCandidates.length ? <p className="v3-inline-message v3-inline-message--warning">Coincidencias posibles en el maestro. Revísalas y elige de forma explícita; la IA no selecciona ni bloquea proveedores.</p> : null}
          {supplierLoadError ? <p className="v3-inline-message v3-inline-message--warning" role="status">{supplierLoadError}</p> : null}
          {supplierMasterDecision === 'CREATE_NEW' ? <details className="v3-expense-capture-evidence"><summary>Revisar datos de contacto del proveedor</summary><V3Field label="Nombre comercial"><V3Input value={reviewEdits.supplierTradingName} onChange={(event) => updateReviewEdit('supplierTradingName', event.target.value)} /></V3Field><V3Field label="Persona de contacto"><V3Input value={reviewEdits.supplierContactName} onChange={(event) => updateReviewEdit('supplierContactName', event.target.value)} /></V3Field><V3Field label="Correo"><V3Input type="email" value={reviewEdits.supplierEmail} onChange={(event) => updateReviewEdit('supplierEmail', event.target.value)} /></V3Field><V3Field label="Teléfono"><V3Input type="tel" value={reviewEdits.supplierPhone} onChange={(event) => updateReviewEdit('supplierPhone', event.target.value)} /></V3Field><V3Field label="Dirección"><V3Input value={reviewEdits.supplierAddress} onChange={(event) => updateReviewEdit('supplierAddress', event.target.value)} /></V3Field><V3Field label="Sitio web"><V3Input type="url" value={reviewEdits.supplierWebsite} onChange={(event) => updateReviewEdit('supplierWebsite', event.target.value)} /></V3Field></details> : null}
          <V3Field label="Número de factura"><V3Input value={reviewEdits.invoiceNumber} onChange={(event) => updateReviewEdit('invoiceNumber', event.target.value)} /></V3Field>
          <V3Field label="Fecha de emisión"><V3Input type="date" value={reviewEdits.issueDate} onChange={(event) => updateReviewEdit('issueDate', event.target.value)} required /></V3Field>
          <h3>{isNonVatDocument ? 'Importe documental · EUR' : 'Importes e IVA · EUR'}</h3>
          {isNonVatDocument ? null : <>
          <V3Field label="Base imponible"><V3Input inputMode="decimal" value={reviewEdits.net} onChange={(event) => updateReviewEdit('net', event.target.value)} required /></V3Field>
          <V3Field label="IVA total"><V3Input inputMode="decimal" value={reviewEdits.tax} onChange={(event) => updateReviewEdit('tax', event.target.value)} required /></V3Field>
          {reviewEdits.vatLines.map((line, index) => (
            <fieldset key={`vat-review-${index}`} className="v3-expense-form-section">
              <legend>Línea de IVA {index + 1}</legend>
              <V3Field label="Tipo IVA %"><V3Input inputMode="decimal" value={line.rate} onChange={(event) => updateVatLine(index, 'rate', event.target.value)} required /></V3Field>
              <V3Field label="Base de la línea"><V3Input inputMode="decimal" value={line.base} onChange={(event) => updateVatLine(index, 'base', event.target.value)} required /></V3Field>
              <V3Field label="IVA de la línea"><V3Input inputMode="decimal" value={line.tax} onChange={(event) => updateVatLine(index, 'tax', event.target.value)} required /></V3Field>
              <V3SecondaryAction onClick={() => removeVatLine(index)}>Eliminar línea de IVA {index + 1}</V3SecondaryAction>
            </fieldset>
          ))}
          <V3SecondaryAction onClick={addVatLine}>Añadir línea de IVA</V3SecondaryAction>
          </>}
          <V3Field label={isNonVatDocument ? 'Importe total' : 'Total'}><V3Input inputMode="decimal" value={reviewEdits.gross} onChange={(event) => updateReviewEdit('gross', event.target.value)} required /></V3Field>
          <V3Field label="Categoría"><V3Select value={category} onChange={(event) => setCategory(event.target.value)}>{expenseCategories.map((value) => <option key={value} value={value}>{value}</option>)}</V3Select></V3Field>
          <V3Field label="Descripción"><V3Input value={description} onChange={(event) => setDescription(event.target.value)} required /></V3Field>
          <V3Field label="Método de pago"><V3Select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>{expensePaymentMethods.map((value) => <option key={value} value={value}>{value}</option>)}</V3Select></V3Field>
          <V3Field label="Decisión de duplicado"><V3Select value={duplicateDecision} onChange={(event) => { const next = event.target.value as DuplicateDecision; setDuplicateDecision(next); if (next === 'USE_EXISTING') { setDuplicateExpenseId(''); setSupplierMasterDecision('NONE'); setSupplierId('') } }}><option value="CREATE_NEW">Crear gasto nuevo</option>{supplierIntelligence?.duplicates.length ? <option value="USE_EXISTING">Reutilizar un gasto existente</option> : null}</V3Select></V3Field>
          {duplicateDecision === 'USE_EXISTING' && supplierIntelligence?.duplicates.length ? <V3Field label="Gasto existente que quieres reutilizar"><V3Select value={duplicateExpenseId} onChange={(event) => setDuplicateExpenseId(event.target.value)} required><option value="">Selecciona el gasto coincidente</option>{supplierIntelligence.duplicates.map((candidate) => { const match = expenses.find((expense) => expense.id === candidate.expenseId); return <option key={candidate.expenseId} value={candidate.expenseId}>{match?.display_code ?? candidate.expenseId} · {match?.supplier_name ?? 'Proveedor'} · {match?.expense_date ?? 'Fecha desconocida'} · {match ? `${match.total.toFixed(2)} €` : 'Importe desconocido'} · {candidate.level}</option> })}</V3Select></V3Field> : null}
          {supplierIntelligence?.duplicates.length ? <div className="v3-inline-message v3-inline-message--warning"><p>Posibles gastos duplicados; la coincidencia no bloquea la creación. Revísalos antes de guardar.</p><ul>{supplierIntelligence.duplicates.map((candidate) => { const match = expenses.find((expense) => expense.id === candidate.expenseId); return <li key={candidate.expenseId}>{match?.display_code ?? candidate.expenseId} · {match?.supplier_name ?? "Proveedor"} · {match?.expense_date ?? "Fecha desconocida"} · {match ? `${match.total.toFixed(2)} €` : "Importe desconocido"} · {candidate.level}: {candidate.reasons.join(" ")}</li> })}</ul></div> : null}
          <V3Field label="Notas"><V3Textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></V3Field>
          <label className="v3-field"><span><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo que he revisado la propuesta y quiero guardarla</span></label>
          {confirmationError ? <p className="v3-inline-message" role="alert">{confirmationError}</p> : null}
          <V3ActionGroup><V3PrimaryAction onClick={() => void confirmCapture()} disabled={confirming || normalizationState !== 'SUCCEEDED' || reviewedProposal.reviewStatus === 'BLOCKED' || (reviewedProposal.reconciliation.status !== 'MATCH' && !(isNonVatDocument && reviewedProposal.reconciliation.status === 'INSUFFICIENT_DATA'))}>{confirming ? 'Guardando gasto…' : 'Confirmar y guardar gasto'}</V3PrimaryAction></V3ActionGroup>
        </section>
      ) : null}{confirmationResult ? <section className="v3-expense-extraction-proposal" aria-label="Resultado de confirmación" data-entity-id={confirmationResult.expense_id}><p className="v3-inline-message" role="status">{duplicateDecision === 'USE_EXISTING' ? 'Se reutilizó el gasto existente. No se creó otro gasto ni se modificó el proveedor.' : 'Gasto guardado correctamente'}{confirmationResult.reused ? ' · Confirmación repetida segura.' : ''}</p>{confirmationError ? <p className="v3-inline-message v3-inline-message--warning" role="alert">{confirmationError}</p> : null}<V3PrimaryAction onClick={onComplete}>Volver a gastos</V3PrimaryAction></section> : null}{error ? <p className="v3-inline-message" role="alert">{error} <button type="button" className="v3-expense-capture-inline-action" onClick={onManual}>Continuar manualmente</button></p> : null}<V3ActionGroup>{!confirmationResult ? <V3PrimaryAction onClick={() => void extractDocument()} disabled={extractionState === 'PROCESSING' || normalizationState === 'PROCESSING'}>{normalizationState === 'PROCESSING' ? 'Normalizando documento…' : extractionState === 'PROCESSING' ? 'Analizando documento…' : extractionRetryable ? 'Reintentar extracción' : normalizedProposal ? 'Volver a analizar' : 'Extraer datos'}</V3PrimaryAction> : null}{!confirmationResult ? <><V3SecondaryAction onClick={() => void discardCapture()} disabled={extractionState === 'PROCESSING' || normalizationState === 'PROCESSING' || confirming}>Cancelar captura</V3SecondaryAction><V3SecondaryAction onClick={() => void replaceDocument()} disabled={extractionState === 'PROCESSING' || normalizationState === 'PROCESSING' || confirming}>Sustituir documento</V3SecondaryAction></> : null}</V3ActionGroup></V3Page>
  }

  return <V3Page className="v3-expense-capture-page"><V3PageTitle eyebrow="Captura documental" title="Preparar un gasto" description="El soporte se guarda de forma privada para revisión posterior. También puedes continuar con el alta manual." /><section className="v3-expense-capture-choices" aria-label="Opciones de captura"><button type="button" className="v3-expense-capture-choice v3-expense-capture-choice--primary" onClick={() => { move('SELECTING'); cameraInputRef.current?.click() }} disabled={status === 'UPLOADING' || status === 'VALIDATING'}><strong>Hacer foto</strong><span>Fotografía un ticket o factura</span></button><button type="button" className="v3-expense-capture-choice" onClick={() => { move('SELECTING'); uploadInputRef.current?.click() }} disabled={status === 'UPLOADING' || status === 'VALIDATING'}><strong>Subir ticket o factura</strong><span>PDF o imagen desde el dispositivo</span></button><V3SecondaryAction onClick={onManual} disabled={status === 'UPLOADING' || status === 'VALIDATING'}>Continuar manualmente</V3SecondaryAction></section><input ref={cameraInputRef} className="v3-visually-hidden" type="file" accept="image/*" capture="environment" aria-label="Hacer foto del ticket o factura" onChange={(event) => { const selected = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void handleFile('camera', selected) }} /><input ref={uploadInputRef} className="v3-visually-hidden" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" aria-label="Subir ticket o factura" onChange={(event) => { const selected = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void handleFile('upload', selected) }} />{error ? <p className="v3-inline-message" role="alert">{error} <button type="button" className="v3-expense-capture-inline-action" onClick={onManual}>Continuar manualmente</button></p> : null}<V3ActionGroup><V3SecondaryAction onClick={onCancel}>Cancelar</V3SecondaryAction></V3ActionGroup></V3Page>
}
