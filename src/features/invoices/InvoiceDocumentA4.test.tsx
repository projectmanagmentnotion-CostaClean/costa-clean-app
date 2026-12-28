import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { InvoiceDocumentA4 } from './InvoiceDocumentA4'
import type { InvoiceListItem } from './types'

const issuerProfile = {
  legalName: 'Synthetic QA Issuer',
  taxId: 'SYNTH-0001',
  addressLines: ['1 Synthetic Street', '00000 QA City'],
  paymentMethodLabel: 'Transferencia de prueba',
  bankAccount: 'ES00 0000 0000 0000 0000 0000',
}

function createInvoice(overrides: Partial<InvoiceListItem> = {}): InvoiceListItem {
  return {
    id: 'invoice-1',
    display_code: 'INV-001',
    invoice_number: '2026-001',
    job_id: null,
    quote_id: null,
    client_id: 'client-1',
    client_name: 'Miguel Angel Flores Novoa',
    client_email: 'miguel@example.com',
    issue_date: '2026-07-01',
    status: 'issued',
    subtotal: 100,
    tax_amount: 21,
    total: 121,
    notes: null,
    internal_notes: null,
    pricing_metadata: null,
    lines: [
      {
        id: 'line-1',
        invoice_id: 'invoice-1',
        sort_order: 1,
        concept: 'Limpieza general',
        quantity: 1,
        unit: 'servicio',
        unit_price: 100,
        line_subtotal: 100,
      },
    ],
    ...overrides,
  }
}

describe('InvoiceDocumentA4', () => {
  it('renders NIF/CIF from the fiscal snapshot with an explicit label', () => {
    const html = renderToStaticMarkup(
      <InvoiceDocumentA4
        issuerProfile={issuerProfile}
        invoice={createInvoice({
          pricing_metadata: {
            client_fiscal_snapshot: {
              client_id: 'client-1',
              fiscal_name: 'Miguel Angel Flores Novoa',
              tax_id: '45962701F',
              billing_address: 'Avinguda de Lloret de Dalt, 10',
            },
          },
        })}
      />,
    )

    expect(html.includes('NIF/CIF: 45962701F')).toBe(true)
    expect(html.includes('<p>45962701F</p>')).toBe(false)
  })

  it('renders the client name from snapshot.name when fiscal_name is absent', () => {
    const html = renderToStaticMarkup(
      <InvoiceDocumentA4
        issuerProfile={issuerProfile}
        invoice={createInvoice({
          pricing_metadata: {
            client_fiscal_snapshot: {
              client_id: 'client-1',
              name: 'Nombre fiscal desde name',
              tax_id: '45962701F',
              billing_address: 'Avinguda de Lloret de Dalt, 10',
            },
          },
        })}
      />,
    )

    expect(html.includes('Nombre fiscal desde name')).toBe(true)
  })

  it('renders the fiscal invoice number in the document title', () => {
    const html = renderToStaticMarkup(
      <InvoiceDocumentA4 invoice={createInvoice({ invoice_number: '2026-069' })} issuerProfile={issuerProfile} />,
    )

    expect(html).toContain('<h1>FACTURA 2026-069</h1>')
  })

  it('marks PDF rendering explicitly so responsive screen rules cannot redefine the A4 layout', () => {
    const html = renderToStaticMarkup(
      <InvoiceDocumentA4 invoice={createInvoice()} issuerProfile={issuerProfile} variant="embedded" renderMode="pdf" />,
    )

    expect(html).toContain('cc-invoice-a4--embedded cc-invoice-a4--pdf')
  })

  it('exposes semantic PDF boundaries for the invoice exporter', () => {
    const html = renderToStaticMarkup(
      <InvoiceDocumentA4
        issuerProfile={issuerProfile}
        invoice={createInvoice({
          lines: [
            {
              id: 'line-1',
              invoice_id: 'invoice-1',
              sort_order: 1,
              concept: 'Primera linea',
              quantity: 1,
              unit: 'servicio',
              unit_price: 50,
              line_subtotal: 50,
            },
            {
              id: 'line-2',
              invoice_id: 'invoice-1',
              sort_order: 2,
              concept: 'Segunda linea',
              quantity: 1,
              unit: 'servicio',
              unit_price: 50,
              line_subtotal: 50,
            },
          ],
        })}
        variant="print"
        renderMode="pdf"
      />,
    )

    expect(html).toContain('data-pdf-document="true"')
    expect(html).toContain('data-pdf-block="header"')
    expect(html).toContain('data-pdf-block="parties"')
    expect(html).toContain('data-pdf-block="references"')
    expect(html).toContain('data-pdf-block="payment"')
    expect(html).toContain('data-pdf-block="observations"')
    expect(html).toContain('data-pdf-block="legal-note"')
    expect(html).toContain('data-pdf-block="totals"')
    expect(html).toContain('data-pdf-table-header="true"')
    expect(html.match(/data-pdf-table-row="true"/g)).toHaveLength(2)
    expect(html).toContain('data-pdf-block="footer"')
  })
})
