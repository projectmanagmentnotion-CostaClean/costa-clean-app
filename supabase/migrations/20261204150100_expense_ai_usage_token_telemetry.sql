begin;

-- Token metadata only; never persist document contents, prompts, or responses.
alter table public.expense_ai_extraction_usage
  add column model text,
  add column request_started_at timestamptz,
  add column request_completed_at timestamptz,
  add column input_tokens bigint,
  add column cached_input_tokens bigint,
  add column output_tokens bigint,
  add column reasoning_output_tokens bigint,
  add column total_tokens bigint,
  add column estimated_cost_usd numeric(18, 10),
  add column billed_cost_usd numeric(18, 10),
  add column pricing_rate_version text;

alter table public.expense_ai_extraction_usage
  add constraint expense_ai_usage_nonnegative_token_counts check (
    (input_tokens is null or input_tokens >= 0)
    and (cached_input_tokens is null or cached_input_tokens >= 0)
    and (output_tokens is null or output_tokens >= 0)
    and (reasoning_output_tokens is null or reasoning_output_tokens >= 0)
    and (total_tokens is null or total_tokens >= 0)
  ),
  add constraint expense_ai_usage_nonnegative_costs check (
    (estimated_cost_usd is null or estimated_cost_usd >= 0)
    and (billed_cost_usd is null or billed_cost_usd >= 0)
  );

revoke all on public.expense_ai_extraction_usage from public, anon, authenticated;
grant select, insert on public.expense_ai_extraction_usage to service_role;
grant update (
  model, request_started_at, request_completed_at,
  input_tokens, cached_input_tokens, output_tokens,
  reasoning_output_tokens, total_tokens, estimated_cost_usd,
  billed_cost_usd, pricing_rate_version
) on public.expense_ai_extraction_usage to service_role;

commit;
