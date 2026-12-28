import type { InvoiceListItem } from '../invoices/types'
import type { PropertyListItem } from '../properties/types'
import type { ClientListItem } from '../clients/types'
import type { QuoteOutputIntent } from '../quotes/openQuotePrintWindow'
import type { QuoteListItem } from '../quotes/types'
import type { InvoiceDocumentOutputIntent } from '../invoices/invoicePdfOutput'
import type { IssuerProfile } from './issuerProfile'

export async function openInvoiceDocumentOutput(
  invoice: InvoiceListItem,
  intent: InvoiceDocumentOutputIntent = 'print',
  issuerProfile?: IssuerProfile,
) {
  const { openInvoiceDocumentOutput: runInvoiceDocumentOutput } = await import('../invoices/invoicePdfOutput')
  return runInvoiceDocumentOutput(invoice, intent, issuerProfile)
}

export async function openQuoteDocumentOutput(
  quote: QuoteListItem,
  clients: ClientListItem[],
  properties: PropertyListItem[],
  issuerProfile: IssuerProfile,
  intent: QuoteOutputIntent = 'print',
) {
  if (intent === 'pdf') {
    const { downloadQuotePdf } = await import('../quotes/quotePdfOutput')
    return downloadQuotePdf(quote, clients, properties, issuerProfile)
  }

  const { openQuotePrintWindow } = await import('../quotes/openQuotePrintWindow')
  return openQuotePrintWindow(quote, clients, properties, issuerProfile, intent)
}
