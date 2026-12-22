\set ON_ERROR_STOP on
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000f1','f@test.com'),('00000000-0000-0000-0000-0000000000f2','g@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000f1';
insert into carousels (id, title) values ('50000000-0000-0000-0000-000000000001','Carrusel F');
insert into products (id, name) values ('50000000-0000-0000-0000-0000000000a1','Producto F');
reset role;
insert into campaigns (id, user_id, product_id, name, goal, days, status) values ('50000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000f1','50000000-0000-0000-0000-0000000000a1','Camp F','promocion',7,'listo');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000f1';
insert into calendar_settings (timezone) values ('America/Santo_Domingo');
insert into posts (id, title, platforms, format, status, carousel_id) values ('60000000-0000-0000-0000-000000000001','Post F',array['Instagram'],'carrusel','aprobada','50000000-0000-0000-0000-000000000001');
insert into posts (title, platforms, format, campaign_id, campaign_day) values ('Pieza',array['TikTok'],'reel','50000000-0000-0000-0000-0000000000c1',2);

-- programada needs a date
do $$ begin
  update posts set status = 'programada' where id = '60000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: programada without date';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
update posts set status = 'programada', scheduled_at = '2030-01-01T23:00:00Z' where id = '60000000-0000-0000-0000-000000000001';
-- borrador cannot jump to programada
do $$ begin
  insert into posts (title, platforms, format, status, scheduled_at) values ('x',array['Instagram'],'post','programada','2030-01-01T23:00:00Z');
  raise exception 'FAIL: inserted programada directly';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ declare pid uuid; begin
  insert into posts (title, platforms, format) values ('y',array['Instagram'],'post') returning id into pid;
  update posts set status = 'programada', scheduled_at = '2030-01-02T23:00:00Z' where id = pid;
  raise exception 'FAIL: borrador jumped to programada';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- stories only on Instagram / Facebook
do $$ begin
  insert into posts (title, platforms, format) values ('h',array['YouTube'],'historia');
  raise exception 'FAIL: story on YouTube';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- unknown platform
do $$ begin
  insert into posts (title, platforms, format) values ('h',array['MySpace'],'post');
  raise exception 'FAIL: unknown platform';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- publicada records the date
update posts set status = 'publicada', published_at = now() where id = '60000000-0000-0000-0000-000000000001';
-- invalid time zone
do $$ begin
  update calendar_settings set timezone = 'Marte/Olympus';
  raise exception 'FAIL: invalid timezone';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;

-- G sees nothing of F and cannot link F's content
set test.uid = '00000000-0000-0000-0000-0000000000f2';
do $$ declare n int; begin
  select count(*) into n from posts; if n <> 0 then raise exception 'FAIL: G sees posts'; end if;
  select count(*) into n from calendar_settings; if n <> 0 then raise exception 'FAIL: G sees settings'; end if;
  update posts set scheduled_at = now(); get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL: G moved F posts'; end if;
end $$;
do $$ begin
  insert into posts (title, platforms, format, carousel_id) values ('robo',array['Instagram'],'carrusel','50000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: G linked F carousel';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  insert into posts (title, platforms, format, campaign_id) values ('robo',array['Instagram'],'post','50000000-0000-0000-0000-0000000000c1');
  raise exception 'FAIL: G linked F campaign';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  update posts set user_id = auth.uid();
  raise exception 'FAIL: user_id writable';
exception when insufficient_privilege then null; end $$;
set test.uid = '00000000-0000-0000-0000-0000000000f1';
do $$ begin
  insert into posts (title, platforms, format, carousel_id) values ('dup',array['Instagram'],'carrusel','50000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: same carousel added twice';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
select 'FASE 3 RLS TESTS PASSED' as result;
