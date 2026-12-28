import { renderToStaticMarkup } from 'react-dom/server'
import { InvoiceDocumentA4 } from './InvoiceDocumentA4'
import { invoicePrintStyles } from './invoicePrintStyles'
import type { InvoiceListItem } from './types'
import type { IssuerProfile } from '../documents/issuerProfile'
import {
  buildBrandedDocumentTitle,
  buildCustomerDocumentFileStem,
  sanitizeFilenamePart,
} from '../documents/utils'

export type InvoiceOutputIntent = 'print' | 'pdf'

function getClientName(invoice: InvoiceListItem): string {
  return (
    invoice.client_name?.trim() ||
    invoice.client_display_code ||
    invoice.client_id ||
    'Cliente'
  )
}

function getInvoiceRef(invoice: InvoiceListItem): string {
  return sanitizeFilenamePart(invoice.invoice_number ?? 'Sin numero')
}

export function getInvoiceDocumentTitle(invoice: InvoiceListItem): string {
  return buildBrandedDocumentTitle('Factura', getInvoiceRef(invoice), getClientName(invoice))
}

export function getInvoiceDocumentFileStem(invoice: InvoiceListItem): string {
  return buildCustomerDocumentFileStem('factura', getInvoiceRef(invoice))
}

export function buildInvoicePrintDocumentHtml(
  invoice: InvoiceListItem,
  issuerProfile: IssuerProfile,
  intent: InvoiceOutputIntent = 'print',
  options?: {
    logoSrc?: string
  },
) {
  const documentTitle = getInvoiceDocumentTitle(invoice)
  const markup = renderToStaticMarkup(
    <InvoiceDocumentA4 invoice={invoice} issuerProfile={issuerProfile} variant="print" logoSrc={options?.logoSrc} />,
  )

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${documentTitle}</title>
    <style>${invoicePrintStyles}</style>
  </head>
  <body>
    <div class="cc-print-root">${markup}</div>

    <script>
      window.addEventListener('load', function () {
        setTimeout(function () {
          document.title = ${JSON.stringify(documentTitle)};
          window.focus();
          window.print();
        }, ${intent === 'pdf' ? 300 : 250});
      });
    </script>
  </body>
</html>`
}

export function openInvoicePrintWindow(
  invoice: InvoiceListItem,
  issuerProfile: IssuerProfile,
  intent: InvoiceOutputIntent = 'print',
): boolean {
  const printWindow = window.open('', '_blank', 'width=1100,height=1400')

  if (!printWindow) {
    return false
  }

  const html = buildInvoicePrintDocumentHtml(invoice, issuerProfile, intent)

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
  return true
}
