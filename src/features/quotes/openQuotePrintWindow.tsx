import { renderToStaticMarkup } from 'react-dom/server'
import type { QuoteListItem } from './types'
import type { IssuerProfile } from '../documents/issuerProfile'
import type { ClientListItem } from '../clients/types'
import type { PropertyListItem } from '../properties/types'
import { QuoteDocumentA4 } from './QuoteDocumentA4'
import { invoicePrintStyles } from '../invoices/invoicePrintStyles'
import {
  buildBrandedDocumentTitle,
  buildCustomerDocumentFileStem,
  sanitizeFilenamePart,
} from '../documents/utils'

export type QuoteOutputIntent = 'print' | 'pdf'

function getClientName(quote: QuoteListItem, clients: ClientListItem[]): string {
  const client = clients.find((item) => item.id === quote.client_id)

  return (
    client?.full_name?.trim() ||
    quote.client_display_code ||
    quote.lead_name ||
    quote.lead_display_code ||
    quote.client_id ||
    'Cliente'
  )
}

function getQuoteRef(quote: QuoteListItem): string {
  return sanitizeFilenamePart(quote.display_code ?? quote.id)
}

export function getQuoteDocumentTitle(
  quote: QuoteListItem,
  clients: ClientListItem[],
): string {
  return buildBrandedDocumentTitle('Presupuesto', getQuoteRef(quote), getClientName(quote, clients))
}

export function getQuoteDocumentFileStem(quote: QuoteListItem): string {
  return buildCustomerDocumentFileStem('presupuesto', getQuoteRef(quote))
}

export function buildQuotePrintDocumentHtml(
  quote: QuoteListItem,
  clients: ClientListItem[],
  properties: PropertyListItem[],
  issuerProfile: IssuerProfile,
  intent: QuoteOutputIntent = 'print',
) {
  const documentTitle = getQuoteDocumentTitle(quote, clients)
  const markup = renderToStaticMarkup(
    <QuoteDocumentA4
      quote={quote}
      issuerProfile={issuerProfile}
      clients={clients}
      properties={properties}
      variant="print"
    />,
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

export function openQuotePrintWindow(
  quote: QuoteListItem,
  clients: ClientListItem[],
  properties: PropertyListItem[],
  issuerProfile: IssuerProfile,
  intent: QuoteOutputIntent = 'print',
) {
  const printWindow = window.open('', '_blank', 'width=1100,height=1400')

  if (!printWindow) {
    return false
  }

  const html = buildQuotePrintDocumentHtml(quote, clients, properties, issuerProfile, intent)

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
  return true
}
