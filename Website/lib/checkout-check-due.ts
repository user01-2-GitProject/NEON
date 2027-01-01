// Has someone asked for a checkout check that hasn't run yet? Looked at every
// minute by worker.ts, which can't load lib/checkout-check.ts itself.
export const CHECKOUT_CHECK_DUE_SQL = `
  select 1 as due from app_settings
  where key = 'checkout_check' and json_valid(value) and json_extract(value, '$.ask') is not null
  limit 1
`;
