export interface IssuerProfile {
  legalName: string
  taxId: string
  addressLines: string[]
  paymentMethodLabel: string
  bankAccount: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown, maximumLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maximumLength
}

export function parseIssuerProfile(value: unknown): IssuerProfile | null {
  if (!isRecord(value)) return null
  const allowedFields = new Set(['legalName', 'taxId', 'addressLines', 'paymentMethodLabel', 'bankAccount'])
  if (Object.keys(value).some((key) => !allowedFields.has(key))) return null
  if (!nonEmptyString(value.legalName, 200) || !nonEmptyString(value.taxId, 32)) return null
  if (!Array.isArray(value.addressLines) || value.addressLines.length < 1 || value.addressLines.length > 5) return null
  if (!value.addressLines.every((line) => nonEmptyString(line, 200))) return null
  if (!nonEmptyString(value.paymentMethodLabel, 100)) return null
  if (value.bankAccount !== null && !nonEmptyString(value.bankAccount, 64)) return null

  return {
    legalName: value.legalName.trim(),
    taxId: value.taxId.trim(),
    addressLines: value.addressLines.map((line) => line.trim()),
    paymentMethodLabel: value.paymentMethodLabel.trim(),
    bankAccount: typeof value.bankAccount === 'string' ? value.bankAccount.trim() : null,
  }
}

export async function fetchIssuerProfile(accessToken: string): Promise<IssuerProfile> {
  const response = await fetch('/api/issuer-profile', {
    method: 'GET',
    cache: 'no-store',
    headers: { Authorization: `Bearer ${accessToken}` },
  })

  if (!response.ok) {
    throw new Error(response.status === 401 || response.status === 403
      ? 'No tienes autorización para consultar los datos del emisor.'
      : 'No se pudieron cargar los datos del emisor desde la configuración segura.')
  }

  const profile = parseIssuerProfile(await response.json())
  if (!profile) throw new Error('La configuración segura del emisor no tiene un formato válido.')
  return profile
}
import { getSupabaseClient } from '../../lib/supabase'


export async function getIssuerProfileForCurrentUser(): Promise<IssuerProfile> {
  const { client, error } = getSupabaseClient()
  if (!client) throw new Error(error ?? 'No se pudo inicializar Supabase.')
  const { data, error: authError } = await client.auth.getSession()
  const accessToken = data.session?.access_token
  if (authError || !accessToken) throw new Error('La sesión ha caducado. Inicia sesión de nuevo.')
  return fetchIssuerProfile(accessToken)
}
