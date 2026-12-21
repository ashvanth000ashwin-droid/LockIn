-- Defense in depth for every RPC save: forbid URL userinfo and whitespace/backslashes.
-- Additive constraints only. No data is rewritten or deleted.
begin;
alter table public.lockin_learning_items add constraint lockin_learning_item_url
  check (url='' or url ~ '^https?://[^/?#@[:space:]\\]+([/?#][^[:space:]\\]*)?$');
alter table public.lockin_resources add constraint lockin_resource_url
  check (url ~ '^https?://[^/?#@[:space:]\\]+([/?#][^[:space:]\\]*)?$');
commit;
