import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { V3SuppliersPage } from './V3SuppliersPage'

const source = readFileSync(new URL('./V3SuppliersPage.tsx', import.meta.url), 'utf8')

describe('V3SuppliersPage', () => {
  it('renders the V3 supplier directory with search and status filters', () => {
    const html = renderToStaticMarkup(createElement(V3SuppliersPage, { expenses: [], onBack: () => undefined, onRefresh: async () => undefined, onOpenExpense: () => undefined }))
    expect(html).toContain('Proveedores')
    expect(html).toContain('Razón social, NIF, contacto o email')
    expect(html).toContain('Filtrar proveedores')
    expect(html).toContain('Nuevo proveedor')
  })

  it('keeps candidate history distinct and only links after explicit confirmation', () => {
    expect(source).toContain('Coincidencias por revisar')
    expect(source).toContain('No forman parte del historial hasta que confirmes la vinculación.')
    expect(source).toContain('onClick={() => setPendingLink(item)}')
    expect(source).toContain('onConfirm={() => void confirmLink()}')
    expect(source).toContain('linkExpenseToSupplier(pendingLink.id, selected.id)')
    expect(source).not.toContain('linkExpenseToSupplier(item.id')
  })

  it('shows duplicate warnings without blocking save and surfaces permission failures', () => {
    expect(source).toContain('Posible duplicado:')
    expect(source).toContain('Puedes guardar igualmente')
    expect(source).toContain('Sin permiso para ver proveedores')
    expect(source).toContain('Sin permiso para guardar proveedores')
  })

  it('does not offer an invalid historical link from an archived supplier', () => {
    expect(source).toContain("selected.status === 'active' ? <V3SecondaryAction")
    expect(source).toContain('Activa este proveedor para vincular')
  })
})
