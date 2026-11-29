begin;

-- Keep immutable addresses on updates; deletion is exposed only through the admin RPC.
drop trigger selection_pages_guard on public.selection_pages;
create trigger selection_pages_guard before update on public.selection_pages
for each row execute function public.selection_pages_guard();

create function public.selection_pages_delete(p_id uuid, p_version integer) returns jsonb
language plpgsql security definer set search_path=public as $$
declare p public.selection_pages;
begin
 if not (coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false) or coalesce(public.has_role(auth.uid(),'developer'::public.app_role),false)) then
   raise exception 'admin_required' using errcode='42501';
 end if;
 select * into strict p from public.selection_pages where id=p_id for update;
 if p_version is null or p.version<>p_version then raise exception 'stale_version'; end if;
 delete from public.selection_pages where id=p_id;
 return jsonb_build_object('id',p.id,'deleted',true);
end $$;
revoke all on function public.selection_pages_delete(uuid,integer) from public;
grant execute on function public.selection_pages_delete(uuid,integer) to authenticated;

commit;
