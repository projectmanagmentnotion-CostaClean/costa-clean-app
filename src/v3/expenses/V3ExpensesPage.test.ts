import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { V3ExpensesPage } from './V3ExpensesPage'

const source = readFileSync(new URL('./V3ExpensesPage.tsx', import.meta.url), 'utf8')

describe('V3ExpensesPage contextual actions', () => {
  it('keeps the title compact and groups capture and suppliers in the existing action sheet', () => {
    const html = renderToStaticMarkup(createElement(V3ExpensesPage, {
      expenses: [], allExpenses: [], error: null,
      onCreateExpense: () => undefined, onCaptureExpense: () => undefined, onOpenSuppliers: () => undefined,
      onRefresh: async () => undefined, onEditExpense: () => undefined, onCreateSimilarExpense: () => undefined,
      onOpenExpenseDeepLink: () => undefined, onBackToExpenseList: () => undefined,
    }))
    expect(html).toContain('Más acciones')
    expect(html).not.toContain('Preparar documento')
    expect(source).toContain('<V3BottomSheet title="Más opciones de gastos"')
    expect(source).toContain('props.onCaptureExpense()')
    expect(source).toContain('props.onOpenSuppliers()')
  })
})
