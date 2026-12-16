-- The table that holds saved recipes
create table recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  servings integer not null default 1,
  recipe_text text not null,
  ingredients jsonb not null,
  totals jsonb not null,
  created_at timestamptz not null default now()
);

-- turn on privacy rules: with no rule, nobody can read or write
alter table recipes enable row level security;

-- looged-in users can only see their own recipes
create policy "View own recipes" on recipes
  for select to authenticated 
  using ((select auth.uid()) = user_id);

-- logged-in users can only add recipes under their own account
create policy "Add own recipes" on recipes
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- logged-in users can only delete their own recipes
create policy "Delete own recipes" on recipes
  for delete to authenticated
  using ((select auth.uid()) = user_id);