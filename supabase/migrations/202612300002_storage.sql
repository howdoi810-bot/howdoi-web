-- Run on the dedicated Supabase project. A name collision should stop the
-- migration instead of silently adopting or changing an existing bucket.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cart-reports', 'cart-reports', false, 4194304, array['application/pdf']);

-- A restrictive policy also applies if another permissive policy is added
-- later. The server uses the Supabase service role, which bypasses RLS.
create policy cart_reports_deny_client_files
  on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'cart-reports')
  with check (bucket_id <> 'cart-reports');

create policy cart_reports_deny_client_bucket
  on storage.buckets as restrictive for all to anon, authenticated
  using (id <> 'cart-reports')
  with check (id <> 'cart-reports');

commit;
