export interface LeadListItem {
  id: string
  customer_type?: 'particular' | 'empresa' | null
  display_code: string | null
  full_name: string
  phone: string
  email: string | null
  city: string | null
  status: string
  archived_at?: string | null
  deleted_at?: string | null
  public_intake_last_submission_id?: string | null
  converted_client_id?: string | null
  converted_at?: string | null
}
