begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('selection-logos','selection-logos',true,2097152,array['image/png','image/jpeg','image/webp']);
create policy selection_logos_admin_insert on storage.objects for insert to authenticated
with check(bucket_id='selection-logos' and (public.has_role(auth.uid(),'admin'::public.app_role) or public.has_role(auth.uid(),'developer'::public.app_role)));
create policy selection_logos_admin_select on storage.objects for select to authenticated
using(bucket_id='selection-logos' and (public.has_role(auth.uid(),'admin'::public.app_role) or public.has_role(auth.uid(),'developer'::public.app_role)));
commit;
