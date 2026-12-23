import { createPublicQuoteRequestHandler } from './_lib/publicQuoteRequestHandler.js'

const qaTransactionalHandler = createPublicQuoteRequestHandler('qa-transactional')
const qaPreviewBranch = 'codex/crm-p0-product-candidate'

export default function handler(req, res) {
  if (
    process.env.VERCEL_ENV !== 'preview' ||
    process.env.VERCEL_GIT_COMMIT_REF !== qaPreviewBranch ||
    process.env.COSTA_PUBLIC_WEB_INTAKE_QA_ENABLED !== 'true'
  ) {
    return res.status(503).json({ error: 'El servicio de captación no está disponible.' })
  }

  return qaTransactionalHandler(req, res)
}
