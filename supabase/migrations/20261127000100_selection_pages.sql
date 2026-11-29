begin;

create table public.selection_pages (
 id uuid primary key default gen_random_uuid(),
 public_id text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,16),
 name text not null check(length(trim(name)) between 1 and 200),
 title text not null check(length(trim(title)) between 1 and 250),
 description text not null default '',
 status text not null default 'draft' check(status in ('draft','published','archived')),
 contests jsonb not null default '[]' check(jsonb_typeof(contests)='array' and jsonb_array_length(contests)<=100),
 version integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(public_id ~ '^[a-f0-9]{16}$')
);
alter table public.selection_pages enable row level security;
revoke all on public.selection_pages from anon, authenticated;
grant select on public.selection_pages to authenticated;
create policy selection_admin_read on public.selection_pages for select to authenticated
 using(public.has_role(auth.uid(),'admin'::public.app_role) or public.has_role(auth.uid(),'developer'::public.app_role));

create function public.selection_pages_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if TG_OP='DELETE' then raise exception 'Addresses must be preserved; archive instead'; end if;
 if new.public_id<>old.public_id or new.id<>old.id then raise exception 'Immutable address'; end if;
 new.updated_at=now(); new.version=old.version+1;
 return new;
end $$;
create trigger selection_pages_guard before update or delete on public.selection_pages for each row execute function public.selection_pages_guard();

create function public.selection_pages_write(p_input jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare p public.selection_pages; c jsonb; item jsonb; link jsonb; attempt integer;
begin
 if not (coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false) or coalesce(public.has_role(auth.uid(),'developer'::public.app_role),false)) then raise exception 'admin_required' using errcode='42501'; end if;
 if p_input->>'action'='duplicate' then
   select * into strict p from public.selection_pages where id=(p_input->>'id')::uuid;
   c=jsonb_build_object('name',left(p.name,190)||' (cópia)','title',p.title,'description',p.description,'status','draft','contests',p.contests);
 elsif p_input->>'action'='save' then c=p_input->'content';
 else raise exception 'invalid_action'; end if;
 if c is null or c->>'name' is null or c->>'title' is null or c->>'status' is null or jsonb_typeof(c->'contests') is distinct from 'array' then raise exception 'invalid_content'; end if;
 if octet_length(c::text)>1000000 then raise exception 'content_too_large'; end if;
 if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(c->'contests')) then raise exception 'duplicate_contest'; end if;
 for item in select value from jsonb_array_elements(c->'contests') loop
   perform (item->>'id')::uuid;
   if item->>'id' is null or coalesce(length(trim(item->>'institution')),0)=0 or coalesce(length(trim(item->>'role')),0)=0 or jsonb_typeof(item->'links') is distinct from 'array' then raise exception 'invalid_contest'; end if;
   if jsonb_array_length(item->'links')>30 then raise exception 'too_many_links'; end if;
   if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(item->'links')) then raise exception 'duplicate_link'; end if;
   for link in select value from jsonb_array_elements(item->'links') loop
     perform (link->>'id')::uuid;
     if link->>'id' is null or coalesce(length(trim(link->>'title')),0)=0 or coalesce(link->>'url','') !~* '^https?://[^/@[:space:]]+([/:?#]|$)' or link->>'url' ~ '[[:space:]]' or coalesce(link->>'type','') not in ('preparation','official') or jsonb_typeof(link->'active') is distinct from 'boolean' or jsonb_typeof(link->'affiliate') is distinct from 'boolean' then raise exception 'invalid_link'; end if;
   end loop;
 end loop;
 if p_input->>'action'='save' and p_input->>'id' is not null then
   update public.selection_pages set name=c->>'name',title=c->>'title',description=coalesce(c->>'description',''),status=c->>'status',contests=c->'contests'
   where id=(p_input->>'id')::uuid and version=(p_input->>'version')::integer returning * into p;
   if not found then raise exception 'stale_version'; end if;
 else
   for attempt in 1..10 loop
     begin
       insert into public.selection_pages(name,title,description,status,contests) values(c->>'name',c->>'title',coalesce(c->>'description',''),c->>'status',c->'contests') returning * into p;
       exit;
     exception when unique_violation then if attempt=10 then raise; end if;
     end;
   end loop;
 end if;
 return to_jsonb(p);
end $$;

create function public.selection_page_public(p_address text) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare p public.selection_pages; visible jsonb;
begin
 select * into p from public.selection_pages where public_id=p_address;
 if not found then return null; end if;
 if p.status='draft' and not (coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false) or coalesce(public.has_role(auth.uid(),'developer'::public.app_role),false)) then return null; end if;
 select coalesce(jsonb_agg(item.value || jsonb_build_object('links',coalesce((select jsonb_agg(l.value order by l.ord) from jsonb_array_elements(item.value->'links') with ordinality l(value,ord) where l.value->>'active'='true'),'[]'::jsonb)) order by item.ord),'[]'::jsonb)
 into visible from jsonb_array_elements(p.contests) with ordinality item(value,ord);
 return jsonb_build_object('id',p.id,'public_id',p.public_id,'title',p.title,'description',p.description,'status',p.status,'contests',visible,'updated_at',p.updated_at);
end $$;

create function public.selection_pages_admin(p_query jsonb) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare result jsonb; metrics jsonb; selected uuid;
begin
 if not (coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false) or coalesce(public.has_role(auth.uid(),'developer'::public.app_role),false)) then raise exception 'admin_required' using errcode='42501'; end if;
 selected=(p_query->>'id')::uuid;
 if selected is not null then
   select to_jsonb(p) into result from public.selection_pages p where id=selected;
   select coalesce(jsonb_agg(to_jsonb(m)),'[]') into metrics from (
     select event_name, meta->>'contest_id' as contest_id, meta->>'link_id' as link_id,
       meta->>'utm_source' as utm_source, meta->>'utm_medium' as utm_medium, meta->>'utm_campaign' as utm_campaign,
       count(*) as events
     from public.analytics_events where entity_id=selected and event_name in ('selection_page_view','selection_link_click') and actor_type in ('public','anonymous')
     group by event_name,meta->>'contest_id',meta->>'link_id',meta->>'utm_source',meta->>'utm_medium',meta->>'utm_campaign'
   ) m;
   return jsonb_build_object('page',result,'metrics',metrics);
 end if;
 select jsonb_build_object('items',coalesce(jsonb_agg(to_jsonb(p)),'[]'),'total',
   (select count(*) from public.selection_pages where (p_query->>'status'='all' or status=p_query->>'status') and strpos(lower(name),lower(coalesce(p_query->>'search','')))>0)) into result
 from (select id,public_id,name,title,status,updated_at,version,jsonb_array_length(contests) as contest_count from public.selection_pages
   where (p_query->>'status'='all' or status=p_query->>'status') and strpos(lower(name),lower(coalesce(p_query->>'search','')))>0
   order by updated_at desc,id limit 20 offset greatest(0,least(100000,coalesce((p_query->>'page')::integer,0)))*20) p;
 return result;
end $$;

revoke all on function public.selection_pages_guard() from public;
revoke all on function public.selection_pages_write(jsonb) from public;
revoke all on function public.selection_pages_admin(jsonb) from public;
revoke all on function public.selection_page_public(text) from public;
grant execute on function public.selection_pages_write(jsonb),public.selection_pages_admin(jsonb) to authenticated;
grant execute on function public.selection_page_public(text) to anon,authenticated;
create index selection_pages_status_updated on public.selection_pages(status,updated_at desc);
create index selection_pages_analytics on public.analytics_events(entity_id,event_name) where event_name in ('selection_page_view','selection_link_click');
commit;
