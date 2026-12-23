\set ON_ERROR_STOP on
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000c5','j@test.com'),('00000000-0000-0000-0000-0000000000d5','k@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000c5';
-- tracked links
insert into tracked_links (id, label, target_url) values ('a0000000-0000-0000-0000-000000000001','Mentoría','https://pay.hotmart.com/XYZ');
do $$ begin
  if (select length(code) from tracked_links where id = 'a0000000-0000-0000-0000-000000000001') < 6 then raise exception 'FAIL: no code'; end if;
end $$;
do $$ begin
  insert into tracked_links (label, target_url) values ('x','http://inseguro.com');
  raise exception 'FAIL: http target accepted';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  insert into tracked_links (label, target_url) values ('x','javascript:alert(1)');
  raise exception 'FAIL: javascript target accepted';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- a visitor (anon) clicks
reset role;
set role anon;
do $$ declare c text; t text; begin
  select code into c from public.tracked_links where id = 'a0000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: anon read links';
exception when insufficient_privilege then null; end $$;
reset role;
do $$ declare c text; begin select code into c from tracked_links where id = 'a0000000-0000-0000-0000-000000000001'; perform set_config('test.code', c, false); end $$;
set role anon;
do $$ begin
  perform track_click(current_setting('test.code'));
  raise exception 'FAIL: anon can pump clicks';
exception when insufficient_privilege then null; end $$;
do $$ begin
  if link_target(current_setting('test.code')) <> 'https://pay.hotmart.com/XYZ' then raise exception 'FAIL: link_target'; end if;
end $$;
reset role;
set role service_role;
do $$ declare t text; begin
  t := track_click(current_setting('test.code'));
  if t <> 'https://pay.hotmart.com/XYZ' then raise exception 'FAIL: wrong target %', t; end if;
  t := track_click(current_setting('test.code'));
  if track_click('no-existe') is not null then raise exception 'FAIL: unknown code returned a target'; end if;
end $$;
reset role;
do $$ begin
  if (select clicks from tracked_links where id = 'a0000000-0000-0000-0000-000000000001') <> 2 then raise exception 'FAIL: clicks not counted'; end if;
  if (select sum(clicks) from link_clicks where link_id = 'a0000000-0000-0000-0000-000000000001') <> 2 then raise exception 'FAIL: daily clicks'; end if;
end $$;

-- Hotmart
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000c5';
do $$ declare k text; begin
  k := set_hotmart_hottok('mi-hottok-secreto');
  perform set_config('test.key', k, false);
  if length(k) < 24 then raise exception 'FAIL: weak webhook key'; end if;
  if exists (select 1 from sales_integrations where hottok_hash = 'mi-hottok-secreto') then raise exception 'FAIL: hottok stored in clear'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  perform record_hotmart_event(current_setting('test.key'), 'otro-hottok', 'HP1', 'approved', '123', 'Mentoría', 197, 'USD', null, null, now());
  raise exception 'FAIL: wrong hottok accepted';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  perform record_hotmart_event('llave-falsa', 'mi-hottok-secreto', 'HP1', 'approved', '123', 'Mentoría', 197, 'USD', null, null, now());
  raise exception 'FAIL: wrong key accepted';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
select record_hotmart_event(current_setting('test.key'), 'mi-hottok-secreto', 'HP1', 'approved', '123', 'Mentoría', 197, 'USD', 'sh_' || current_setting('test.code'), null, now());
select record_hotmart_event(current_setting('test.key'), 'mi-hottok-secreto', 'HP1', 'refunded', '123', 'Mentoría', 197, 'USD', 'sh_' || current_setting('test.code'), null, now());
reset role;
do $$ begin
  if (select count(*) from sales where transaction = 'HP1') <> 1 then raise exception 'FAIL: replay duplicated the sale'; end if;
  if (select status from sales where transaction = 'HP1') <> 'refunded' then raise exception 'FAIL: status not updated'; end if;
  if (select link_id from sales where transaction = 'HP1') is distinct from 'a0000000-0000-0000-0000-000000000001' then raise exception 'FAIL: sale not attributed to the link'; end if;
end $$;

-- metrics written by the worker
insert into posts (id, user_id, title, platforms, format, status) values ('b0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000c5','P',array['Instagram'],'reel','aprobada');
insert into publications (id, user_id, post_id, platform, status) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000c5','b0000000-0000-0000-0000-000000000001','Instagram','publicada');
set role service_role;
insert into post_metric_snapshots (publication_id, user_id, platform, day, views, likes) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000c5','Instagram', current_date, 1500, 70);
reset role;

set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000c5';
do $$ begin
  if (select count(*) from post_metric_snapshots) <> 1 then raise exception 'FAIL: owner cannot read metrics'; end if;
  insert into insights_reports (days, report) values (30, '{"summary":"x"}');
end $$;
do $$ begin
  insert into sales (provider, transaction, status) values ('hotmart','fake','approved');
  raise exception 'FAIL: user inserted a sale';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into post_metric_snapshots (publication_id, user_id, platform, day, views) values ('c0000000-0000-0000-0000-000000000001', auth.uid(), 'Instagram', current_date - 1, 999999);
  raise exception 'FAIL: user wrote metrics';
exception when insufficient_privilege then null; end $$;

-- the other user sees nothing
set test.uid = '00000000-0000-0000-0000-0000000000d5';
do $$ declare n int; begin
  select count(*) into n from tracked_links; if n <> 0 then raise exception 'FAIL: K sees links'; end if;
  select count(*) into n from link_clicks; if n <> 0 then raise exception 'FAIL: K sees clicks'; end if;
  select count(*) into n from sales; if n <> 0 then raise exception 'FAIL: K sees sales'; end if;
  select count(*) into n from sales_integrations; if n <> 0 then raise exception 'FAIL: K sees integrations'; end if;
  select count(*) into n from post_metric_snapshots; if n <> 0 then raise exception 'FAIL: K sees metrics'; end if;
  select count(*) into n from insights_reports; if n <> 0 then raise exception 'FAIL: K sees reports'; end if;
  update tracked_links set target_url = 'https://malo.com'; get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL: K changed J link'; end if;
end $$;
-- a late "approved" never revives a refunded sale
reset role;
set role anon;
select record_hotmart_event(current_setting('test.key'), 'mi-hottok-secreto', 'HP1', 'approved', '123', 'Mentoría', 197, 'USD', null, null, now());
reset role;
do $$ begin
  if (select status from sales where transaction = 'HP1') <> 'refunded' then raise exception 'FAIL: late approved revived a refund'; end if;
end $$;

-- stats marker merges into settings, service role only
reset role;
insert into social_accounts (id, user_id, platform, external_id, settings) values ('d0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000c5','Instagram','ig1','{"keep":"me"}');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000c5';
do $$ begin
  perform mark_account_stats('d0000000-0000-0000-0000-000000000001', 'x', now());
  raise exception 'FAIL: user called mark_account_stats';
exception when insufficient_privilege then null; end $$;
reset role;
set role service_role;
select mark_account_stats('d0000000-0000-0000-0000-000000000001', 'Falta permiso', now());
reset role;
do $$ begin
  if (select settings->>'keep' from social_accounts where id = 'd0000000-0000-0000-0000-000000000001') <> 'me' then raise exception 'FAIL: settings overwritten'; end if;
  if (select settings->>'stats_error' from social_accounts where id = 'd0000000-0000-0000-0000-000000000001') <> 'Falta permiso' then raise exception 'FAIL: stats_error not set'; end if;
end $$;

-- a failed AI run gives the credit back
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000c5';
do $$ declare before int; after int; begin
  perform consume_ai_credit();
  select ai_used into before from usage where user_id = auth.uid();
  perform refund_ai_credit();
  select ai_used into after from usage where user_id = auth.uid();
  if after <> before - 1 then raise exception 'FAIL: refund % -> %', before, after; end if;
  perform refund_ai_credit(); perform refund_ai_credit();
  select ai_used into after from usage where user_id = auth.uid();
  if after < 0 then raise exception 'FAIL: negative usage'; end if;
end $$;
select 'FASE 5 RLS TESTS PASSED' as result;
