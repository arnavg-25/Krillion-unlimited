-- Stable seed id for prompts so scripts/seed.ts can upsert idempotently
-- even when a prompt's wording is edited.

alter table public.prompts add column slug text;
update public.prompts set slug = 'prompt-' || id where slug is null;
alter table public.prompts
  alter column slug set not null,
  add constraint prompts_slug_key unique (slug),
  add constraint prompts_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- Wording can now change without a new prompt; the pack+text pair need not be unique.
alter table public.prompts drop constraint prompts_pack_text_key;
