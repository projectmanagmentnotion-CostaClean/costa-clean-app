import { createIssuerProfileHandler } from './_lib/issuerProfileHandler.js'

const handler = createIssuerProfileHandler()

export default function issuerProfile(req, res) {
  return handler(req, res)
}
