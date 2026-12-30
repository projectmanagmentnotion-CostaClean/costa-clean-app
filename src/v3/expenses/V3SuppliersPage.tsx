import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { formatCurrency } from '../../app/displayFormat'
import {
  linkExpenseToSupplier,
  listExpenseSupplierHistory,
  listExpenseSuppliers,
  saveExpenseSupplier,
  type ExpenseSupplierHistoryItem,
  type ExpenseSupplierInput,
  type ExpenseSupplierRecord,
} from '../../features/expenses/expenseSuppliersApi'
import type { ExpenseListItem } from '../../features/expenses/types'
import {
  V3ActionGroup,
  V3BottomSheet,
  V3ConfirmSheet,
  V3EmptyState,
  V3EntityList,
  V3EntityListItem,
  V3ErrorState,
  V3Field,
  V3Input,
  V3LoadingState,
  V3Page,
  V3PageTitle,
  V3PrimaryAction,
  V3Search,
  V3SecondaryAction,
  V3Select,
  V3Textarea,
} from '../components/V3Primitives'

type SupplierForm = Required<Pick<ExpenseSupplierInput, 'legal_name'>> & Omit<ExpenseSupplierInput, 'legal_name'>
const EMPTY_FORM: SupplierForm = { legal_name: '', trading_name: '', tax_id: '', contact_name: '', email: '', phone: '', website: '', address: '', notes: '', status: 'active' }

function initialForm(supplier?: ExpenseSupplierRecord | null): SupplierForm {
  if (!supplier) return { ...EMPTY_FORM }
  return {
    legal_name: supplier.legal_name,
    trading_name: supplier.trading_name ?? '',
    tax_id: supplier.tax_id ?? '',
    contact_name: supplier.contact_name ?? '',
    email: supplier.email ?? '',
    phone: supplier.phone ?? '',
    website: supplier.website ?? '',
    address: supplier.address ?? '',
    notes: supplier.notes ?? '',
    status: supplier.status,
  }
}

function matches(value: string | null | undefined, query: string) {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLocaleLowerCase().includes(query)
}

function isPermissionError(message: string) {
  return /permission|forbidden|not allowed|row.level security|42501|permiso|autorizad/iu.test(message)
}

export function V3SuppliersPage({ expenses, onBack, onRefresh, onOpenExpense }: { expenses: readonly ExpenseListItem[]; onBack: () => void; onRefresh: () => Promise<void>; onOpenExpense: (expenseId: string) => void }) {
  const [suppliers, setSuppliers] = useState<ExpenseSupplierRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('active')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [history, setHistory] = useState<ExpenseSupplierHistoryItem[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<SupplierForm>({ ...EMPTY_FORM })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pendingLink, setPendingLink] = useState<ExpenseSupplierHistoryItem | null>(null)
  const [linking, setLinking] = useState(false)

  const selected = suppliers.find((supplier) => supplier.id === selectedId) ?? null
  const currentSupplierId = selected?.id ?? null

  async function refreshSuppliers() {
    setLoading(true)
    setError(null)
    try {
      setSuppliers(await listExpenseSuppliers())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudieron cargar los proveedores.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refreshSuppliers() }, [])

  useEffect(() => {
    let active = true
    if (!currentSupplierId) {
      setHistory([])
      setHistoryError(null)
      return () => { active = false }
    }
    setHistoryLoading(true)
    setHistoryError(null)
    void listExpenseSupplierHistory(currentSupplierId, expenses).then((result) => {
      if (active) setHistory(result)
    }).catch((caught: unknown) => {
      if (active) setHistoryError(caught instanceof Error ? caught.message : 'No se pudo cargar el historial.')
    }).finally(() => { if (active) setHistoryLoading(false) })
    return () => { active = false }
  }, [currentSupplierId, expenses])

  const visibleSuppliers = useMemo(() => {
    const query = search.trim().normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLocaleLowerCase()
    return suppliers.filter((supplier) => (statusFilter === 'all' || supplier.status === statusFilter)
      && (!query || [supplier.legal_name, supplier.trading_name, supplier.tax_id, supplier.contact_name, supplier.email, supplier.phone].some((value) => matches(value, query))))
  }, [suppliers, search, statusFilter])

  const linkedHistory = history.filter((item) => item.linkage === 'linked')
  const candidates = history.filter((item) => item.linkage !== 'linked')
  const duplicateCandidates = suppliers.filter((supplier) => supplier.id !== selected?.id
    && ((form.tax_id?.trim() && supplier.tax_id?.replace(/[^a-z0-9]/giu, '').toLocaleUpperCase() === form.tax_id.trim().replace(/[^a-z0-9]/giu, '').toLocaleUpperCase())
      || (form.legal_name.trim() && supplier.legal_name.normalize('NFD').replace(/[\u0300-\u036f]/gu, '').trim().toLocaleLowerCase() === form.legal_name.trim().normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLocaleLowerCase())))

  function openCreate() {
    setForm(initialForm())
    setFormError(null)
    setNotice(null)
    setFormOpen(true)
  }

  function openEdit() {
    if (!selected) return
    setForm(initialForm(selected))
    setFormError(null)
    setNotice(null)
    setFormOpen(true)
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const saved = await saveExpenseSupplier(form, selected?.id)
      setSuppliers((current) => [...current.filter((supplier) => supplier.id !== saved.id), saved].sort((a, b) => a.legal_name.localeCompare(b.legal_name)))
      setSelectedId(saved.id)
      setFormOpen(false)
      setNotice(selected ? 'Proveedor actualizado.' : 'Proveedor creado.')
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'No se pudo guardar el proveedor.')
    } finally {
      setSaving(false)
    }
  }

  async function confirmLink() {
    if (!selected || !pendingLink) return
    setLinking(true)
    setHistoryError(null)
    try {
      await linkExpenseToSupplier(pendingLink.id, selected.id)
      setNotice(`Gasto ${pendingLink.display_code ?? ''} vinculado y auditado.`.trim())
      setPendingLink(null)
      try {
        setHistory(await listExpenseSupplierHistory(selected.id))
      } catch {
        setHistoryError('La vinculación quedó auditada, pero no se pudo recargar el historial.')
      }
      try { await onRefresh() } catch { setNotice('Vinculación auditada. No se pudo actualizar la lista de gastos; recárgala para ver el estado actualizado.') }
    } catch (caught) {
      setHistoryError(caught instanceof Error ? caught.message : 'No se pudo vincular el gasto.')
    } finally {
      setLinking(false)
    }
  }

  return <V3Page className="v3-finance-page v3-suppliers-page">
    <V3PageTitle eyebrow="Gastos · maestro de terceros" title={selected ? selected.legal_name : 'Proveedores'} description={selected ? 'Datos de contacto e historial asociado. Las coincidencias históricas siguen separadas hasta confirmarlas.' : 'Busca y administra proveedores. Las coincidencias con gastos antiguos nunca se vinculan automáticamente.'} action={<V3ActionGroup><V3SecondaryAction onClick={selected ? () => { setSelectedId(null); setNotice(null) } : onBack}>{selected ? 'Todos los proveedores' : 'Volver a gastos'}</V3SecondaryAction>{selected ? <V3PrimaryAction onClick={openEdit}>Editar proveedor</V3PrimaryAction> : <V3PrimaryAction onClick={openCreate}>+ Nuevo proveedor</V3PrimaryAction>}</V3ActionGroup>} />
    {notice ? <p className="v3-inline-message" role="status">{notice}</p> : null}
    {!selected ? <>
      <div className="v3-module-controls v3-suppliers-controls"><V3Search value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Razón social, NIF, contacto o email" /><V3Select aria-label="Filtrar proveedores" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}><option value="active">Activos</option><option value="archived">Archivados</option><option value="all">Todos</option></V3Select></div>
      {loading ? <V3LoadingState label="Cargando proveedores" /> : null}
      {error ? <V3ErrorState title={isPermissionError(error) ? 'Sin permiso para ver proveedores' : 'Error cargando proveedores'} description={error} /> : null}
      {!loading && !error && visibleSuppliers.length === 0 ? <V3EmptyState title={suppliers.length ? 'Sin coincidencias' : 'Aún no hay proveedores'} description={suppliers.length ? 'Prueba otra búsqueda o cambia el filtro de estado.' : 'Crea el primer proveedor para organizar sus datos y gastos vinculados.'} /> : null}
      {!loading && !error && visibleSuppliers.length ? <V3EntityList label="Proveedores">{visibleSuppliers.map((supplier) => <V3EntityListItem key={supplier.id} ariaLabel={`Abrir ${supplier.legal_name}`} onClick={() => { setSelectedId(supplier.id); setNotice(null) }} className="v3-supplier-row"><div className="v3-supplier-row__main"><strong>{supplier.legal_name}</strong><span>{supplier.trading_name || supplier.tax_id || 'Sin nombre comercial ni NIF'}</span><small>{supplier.contact_name || supplier.email || supplier.phone || 'Sin datos de contacto'}</small></div><div className="v3-supplier-row__side"><span className={`v3-supplier-status v3-supplier-status--${supplier.status}`}>{supplier.status === 'active' ? 'Activo' : 'Archivado'}</span><span aria-hidden="true">›</span></div></V3EntityListItem>)}</V3EntityList> : null}
    </> : <>
      <section className="v3-supplier-facts" aria-label="Datos del proveedor">
        <dl><div><dt>Nombre comercial</dt><dd>{selected.trading_name || '—'}</dd></div><div><dt>NIF</dt><dd>{selected.tax_id || '—'}</dd></div><div><dt>Contacto</dt><dd>{selected.contact_name || '—'}</dd></div><div><dt>Teléfono</dt><dd>{selected.phone || '—'}</dd></div><div><dt>Email</dt><dd>{selected.email || '—'}</dd></div><div><dt>Web</dt><dd>{selected.website || '—'}</dd></div><div><dt>Dirección</dt><dd>{selected.address || '—'}</dd></div><div><dt>Estado</dt><dd>{selected.status === 'active' ? 'Activo' : 'Archivado'}</dd></div></dl>
        {selected.notes ? <p>{selected.notes}</p> : null}
      </section>
      {historyError ? <V3ErrorState title={isPermissionError(historyError) ? 'Sin permiso para esta operación' : 'Error en el historial'} description={historyError} /> : null}
      {historyLoading ? <V3LoadingState label="Cargando historial" /> : null}
      {!historyLoading ? <>
        <section className="v3-supplier-history" aria-labelledby="supplier-linked-heading"><div className="v3-section__header"><h2 id="supplier-linked-heading">Gastos vinculados <span>{linkedHistory.length}</span></h2></div>{linkedHistory.length ? <V3EntityList label="Gastos vinculados">{linkedHistory.map((item) => <HistoryRow key={item.id} item={item} action={<V3SecondaryAction onClick={() => onOpenExpense(item.id)}>Abrir gasto</V3SecondaryAction>} />)}</V3EntityList> : <V3EmptyState title="Sin gastos vinculados" description="Los gastos confirmados aparecerán aquí." />}</section>
        <section className="v3-supplier-history" aria-labelledby="supplier-candidate-heading"><div className="v3-section__header"><h2 id="supplier-candidate-heading">Coincidencias por revisar <span>{candidates.length}</span></h2></div><p className="v3-section-copy">Se muestran por coincidencia de NIF o razón social. No forman parte del historial hasta que confirmes la vinculación.</p>{candidates.length ? <V3EntityList label="Coincidencias históricas sin vincular">{candidates.map((item) => <HistoryRow key={item.id} item={item} action={<V3ActionGroup><V3SecondaryAction onClick={() => onOpenExpense(item.id)}>Abrir gasto</V3SecondaryAction>{selected.status === 'active' ? <V3SecondaryAction onClick={() => setPendingLink(item)}>Vincular gasto</V3SecondaryAction> : <span className="v3-section-copy">Activa este proveedor para vincular</span>}</V3ActionGroup>} />)}</V3EntityList> : <V3EmptyState title="Sin candidatos históricos" description="No hay gastos sin vincular que coincidan con el NIF o la razón social." />}</section>
      </> : null}
    </>}
    {formOpen ? <V3BottomSheet title={selected ? 'Editar proveedor' : 'Nuevo proveedor'} onClose={() => setFormOpen(false)}><form className="v3-form v3-supplier-form" onSubmit={(event) => void submitForm(event)}><div className="v3-form-grid"><V3Field label="Razón social *"><V3Input required maxLength={250} value={form.legal_name} onChange={(event) => setForm({ ...form, legal_name: event.target.value })} /></V3Field><V3Field label="Nombre comercial"><V3Input maxLength={250} value={form.trading_name ?? ''} onChange={(event) => setForm({ ...form, trading_name: event.target.value })} /></V3Field><V3Field label="NIF"><V3Input maxLength={40} value={form.tax_id ?? ''} onChange={(event) => setForm({ ...form, tax_id: event.target.value })} /></V3Field><V3Field label="Persona de contacto"><V3Input maxLength={250} value={form.contact_name ?? ''} onChange={(event) => setForm({ ...form, contact_name: event.target.value })} /></V3Field><V3Field label="Email"><V3Input type="email" maxLength={320} value={form.email ?? ''} onChange={(event) => setForm({ ...form, email: event.target.value })} /></V3Field><V3Field label="Teléfono"><V3Input type="tel" maxLength={80} value={form.phone ?? ''} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></V3Field><V3Field label="Sitio web"><V3Input type="url" maxLength={500} value={form.website ?? ''} onChange={(event) => setForm({ ...form, website: event.target.value })} /></V3Field><V3Field label="Estado"><V3Select value={form.status ?? 'active'} onChange={(event) => setForm({ ...form, status: event.target.value as 'active' | 'archived' })}><option value="active">Activo</option><option value="archived">Archivado</option></V3Select></V3Field><V3Field label="Dirección"><V3Input maxLength={1000} value={form.address ?? ''} onChange={(event) => setForm({ ...form, address: event.target.value })} /></V3Field><V3Field label="Notas"><V3Textarea maxLength={2000} value={form.notes ?? ''} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></V3Field></div>{duplicateCandidates.length ? <p className="v3-supplier-duplicate-warning" role="status">Posible duplicado: {duplicateCandidates.map((supplier) => supplier.legal_name).join(', ')}. Puedes guardar igualmente; no se ha creado ni vinculado ningún gasto.</p> : null}{formError ? <V3ErrorState title={isPermissionError(formError) ? 'Sin permiso para guardar proveedores' : 'No se pudo guardar'} description={formError} /> : null}<div className="v3-workspace-actions"><V3SecondaryAction onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</V3SecondaryAction><V3PrimaryAction type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar proveedor'}</V3PrimaryAction></div></form></V3BottomSheet> : null}
    {pendingLink ? <V3ConfirmSheet title="Confirmar vinculación" description={`Vas a asociar ${pendingLink.display_code ?? 'este gasto'} (${formatCurrency(pendingLink.total)}) con ${selected?.legal_name}. Esta acción quedará auditada y no cambia los importes ni otros datos del gasto.`} confirmLabel="Vincular y auditar" busy={linking} onConfirm={() => void confirmLink()} onCancel={() => setPendingLink(null)} /> : null}
  </V3Page>
}

function HistoryRow({ item, action }: { item: ExpenseSupplierHistoryItem; action?: ReactNode }) {
  return <article aria-label={`${item.display_code ?? 'Gasto'} ${item.description}`} className="v3-entity-list-item v3-supplier-history-row" role="listitem"><div className="v3-supplier-row__main"><strong>{item.display_code ?? 'Gasto'} · {item.description}</strong><span>{item.expense_date}{item.reference_number ? ` · ${item.reference_number}` : ''}</span><small>{item.document_type}{item.linkage === 'tax_id_candidate' ? ' · Coincidencia de NIF' : item.linkage === 'name_candidate' ? ' · Coincidencia de razón social' : ''}</small></div><div className="v3-supplier-row__side"><strong>{formatCurrency(item.total)}</strong>{action}</div></article>
}
