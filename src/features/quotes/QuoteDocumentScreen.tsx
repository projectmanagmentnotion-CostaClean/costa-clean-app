import { useMemo, useState } from 'react'
import { getStatusLabel } from '../../app/displayText'
import { DSConfirmDialog } from '../../design-system/components/DSConfirmDialog'
import { DSErrorState } from '../../design-system/components/DSErrorState'
import { DSLoadingState } from '../../design-system/components/DSLoadingState'
import '../documents/documentSurfaceStyles'
import type { QuoteListItem } from './types'
import type { ClientListItem } from '../clients/types'
import type { PropertyListItem } from '../properties/types'
import { QuoteDocumentA4 } from './QuoteDocumentA4'
import { getQuoteDocumentTitle } from './openQuotePrintWindow'
import { shareDocumentSummary } from '../documents/utils'
import { DocumentScreenFrame } from '../documents/DocumentScreenFrame'
import { useQuoteDocumentLines } from './useQuoteDocumentLines'
import { openQuoteDocumentOutput } from '../documents/documentOutputRuntime'
import { useToast } from '../../shared/toasts/useToast'
import { useIssuerProfile } from '../documents/useIssuerProfile'

interface QuoteDocumentScreenProps {
  quote: QuoteListItem
  clients: ClientListItem[]
  properties: PropertyListItem[]
  onClose: () => void
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
  }).format(value)
}

export function QuoteDocumentScreen({
  quote,
  clients,
  properties,
  onClose,
}: QuoteDocumentScreenProps) {
  const toast = useToast()
  const [pendingOutputIntent, setPendingOutputIntent] = useState<'print' | 'pdf' | null>(null)
  const {
    quote: hydratedQuote,
    isLoadingLines,
    linesError,
  } = useQuoteDocumentLines(quote)
  const issuer = useIssuerProfile()
  const documentTitle = useMemo(() => getQuoteDocumentTitle(hydratedQuote, clients), [hydratedQuote, clients])

  function handlePrint() {
    if (!isLoadingLines && !linesError && !issuer.isLoading && !issuer.error && issuer.profile) {
      setPendingOutputIntent('print')
    }
  }

  function handleSavePdf() {
    if (!isLoadingLines && !linesError && !issuer.isLoading && !issuer.error && issuer.profile) {
      setPendingOutputIntent('pdf')
    }
  }

  async function handleConfirmOpenWindow() {
    if (!pendingOutputIntent) return

    if (!issuer.profile) return
    const didOpen = await openQuoteDocumentOutput(hydratedQuote, clients, properties, issuer.profile, pendingOutputIntent)
    if (didOpen === false) {
      toast.error(
        'No se pudo abrir la ventana',
        'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes e inténtalo de nuevo.',
        { persistent: true },
      )
    }
    setPendingOutputIntent(null)
  }

  async function handleShare() {
    await shareDocumentSummary(
      documentTitle,
      [`Total: ${formatCurrency(hydratedQuote.total)}`, `Estado: ${getStatusLabel(hydratedQuote.status)}`],
      'Resumen del presupuesto copiado al portapapeles.',
      'Compartir no esta disponible en este dispositivo.',
      toast,
    )
  }

  return (
    <>
      <DocumentScreenFrame
        title="Vista de presupuesto"
        subtitle={quote.display_code ?? 'Documento'}
        previewTitle="Vista previa de presupuesto"
        previewClassName="data-section cc-doc-preview-panel cc-doc-preview-panel--quote cc-doc-preview-panel--screen"
        onClose={onClose}
        onShare={handleShare}
        onPrint={handlePrint}
        onSavePdf={handleSavePdf}
        isOutputDisabled={isLoadingLines || Boolean(linesError) || issuer.isLoading || Boolean(issuer.error)}
      >
        {isLoadingLines || issuer.isLoading ? (
          <DSLoadingState
            title="Preparando el presupuesto"
            description="Cargando los conceptos y la configuración segura del emisor."
          />
        ) : linesError || issuer.error || !issuer.profile ? (
          <DSErrorState title="No se pudo preparar el presupuesto" description={linesError ?? issuer.error ?? 'Falta la configuración segura del emisor.'} />
        ) : (
          <QuoteDocumentA4
            quote={hydratedQuote}
            issuerProfile={issuer.profile}
            clients={clients}
            properties={properties}
            variant="embedded"
          />
        )}
      </DocumentScreenFrame>

      <DSConfirmDialog
        isOpen={Boolean(pendingOutputIntent)}
        title={pendingOutputIntent === 'pdf' ? 'Abrir ventana para guardar PDF' : 'Abrir ventana de impresion'}
        description="El navegador abrira una nueva ventana o pestana para preparar el presupuesto. Si las ventanas emergentes estan bloqueadas, habilitalas temporalmente para continuar."
        confirmLabel={pendingOutputIntent === 'pdf' ? 'Abrir y guardar PDF' : 'Abrir e imprimir'}
        onCancel={() => setPendingOutputIntent(null)}
        onConfirm={() => void handleConfirmOpenWindow()}
      />
    </>
  )
}
