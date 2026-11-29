-- analytics_events.entity_id is text in the hosted schema.
begin;
create or replace function public.selection_pages_admin(p_query jsonb) returns jsonb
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
     from public.analytics_events where entity_id=selected::text and event_name in ('selection_page_view','selection_link_click') and actor_type in ('public','anonymous')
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

commit;
