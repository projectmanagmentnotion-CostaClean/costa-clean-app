# Web to CRM customer type contract

Costa Clean Web PR #6 sends the optional customer classification as the signed
QA request field `customer_type`, with exactly `particular` or `empresa` as
values. The HMAC must continue to cover the original serialized request body;
the CRM must not rewrite or remove fields before signature verification.

The QA `public-lead-intake` Edge Function already validates the field and the
`cp42b-v2` database contract already includes it in `intake_submissions.normalized_input`
as `customerType`. The CRM migration in this change bridges that existing QA
record into `leads.customer_type`, `lead_drafts.normalized_input`, and, during
the existing authenticated lead conversion, `clients.customer_type`.

The CRM's older `/api/public-quote-request` route also accepts the aliases
`customer_type` and `customerType`, either at the request root or inside
`normalizedInput`. It rejects invalid values or conflicting aliases. The
classified value remains optional; requests and historical rows without it
remain unclassified (`NULL`/absent), with no inferred default.

For Web, no payload rename is required. Keep sending the already signed
snake_case QA field, keep `version: cp42b-v2`, and omit the field when the user
has not selected a classification. Do not send a guessed value for historical
or incomplete submissions.
