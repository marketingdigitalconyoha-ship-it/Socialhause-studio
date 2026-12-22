\set ON_ERROR_STOP on
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000a4','h@test.com'),('00000000-0000-0000-0000-0000000000b4','i@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000a4';
-- connect an account (tokens arrive already encrypted from the server)
select save_social_account('Instagram','ig-123','Mi marca','@mimarca',null,'v1:enc-access','v1:enc-refresh', now() + interval '50 days','instagram_business_basic,instagram_business_content_publish','{}'::jsonb);
do $$ declare n int; begin
  select count(*) into n from social_accounts where platform = 'Instagram' and status = 'conectada'; if n <> 1 then raise exception 'FAIL: account not saved'; end if;
end $$;
do $$ begin
  if (select count(*) from my_social_token('Instagram')) <> 1 then raise exception 'FAIL: owner cannot read own encrypted token'; end if;
end $$;
-- the browser can never read the tokens table
do $$ begin
  perform * from social_tokens;
  raise exception 'FAIL: user read tokens';
exception when insufficient_privilege then null; end $$;
-- posts: consent is required for auto publishing and cleared when content changes
insert into posts (id, title, platforms, format, status) values ('70000000-0000-0000-0000-000000000001','Reel',array['Instagram'],'reel','aprobada');
update posts set status = 'programada', scheduled_at = now() + interval '1 day', publish_consent_at = now() where id = '70000000-0000-0000-0000-000000000001';
update posts set caption = 'nuevo texto' where id = '70000000-0000-0000-0000-000000000001';
do $$ begin
  if (select publish_consent_at from posts where id = '70000000-0000-0000-0000-000000000001') is not null then raise exception 'FAIL: consent kept after content change'; end if;
end $$;
-- moving the date keeps consent
update posts set publish_consent_at = now() where id = '70000000-0000-0000-0000-000000000001';
update posts set scheduled_at = now() + interval '2 days' where id = '70000000-0000-0000-0000-000000000001';
do $$ begin
  if (select publish_consent_at from posts where id = '70000000-0000-0000-0000-000000000001') is null then raise exception 'FAIL: consent lost on reschedule'; end if;
end $$;
-- consent never sticks to a post that is not scheduled
do $$ declare pid uuid; begin
  insert into posts (title, platforms, format, publish_consent_at) values ('x',array['Instagram'],'reel', now()) returning id into pid;
  if (select publish_consent_at from posts where id = pid) is not null then raise exception 'FAIL: consent on a draft'; end if;
  update posts set status = 'aprobada' where id = '70000000-0000-0000-0000-000000000001' and false;
end $$;
-- un-scheduling drops consent
do $$ declare pid uuid; begin
  insert into posts (title, platforms, format, status) values ('z',array['Instagram'],'reel','aprobada') returning id into pid;
  update posts set status = 'programada', scheduled_at = now() + interval '3 days', publish_consent_at = now() where id = pid;
  update posts set status = 'aprobada' where id = pid;
  if (select publish_consent_at from posts where id = pid) is not null then raise exception 'FAIL: consent kept after unscheduling'; end if;
end $$;
-- publish now moves the date to now
select publish_now('70000000-0000-0000-0000-000000000001');
do $$ begin
  if (select scheduled_at from posts where id = '70000000-0000-0000-0000-000000000001') > now() + interval '1 minute' then raise exception 'FAIL: publish_now did not move date'; end if;
end $$;
-- users cannot write publications or notifications
do $$ begin
  insert into publications (post_id, platform) values ('70000000-0000-0000-0000-000000000001','Instagram');
  raise exception 'FAIL: user inserted publication';
exception when insufficient_privilege then null; end $$;
reset role;
insert into publications (id, user_id, post_id, platform, status, error) values ('80000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a4','70000000-0000-0000-0000-000000000001','Instagram','error','La red no respondió');
insert into notifications (user_id, kind, title) values ('00000000-0000-0000-0000-0000000000a4','error','No se pudo publicar');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000a4';
select retry_publication('80000000-0000-0000-0000-000000000001');
do $$ begin
  if (select status from publications where id = '80000000-0000-0000-0000-000000000001') <> 'pendiente' then raise exception 'FAIL: retry did not reset'; end if;
end $$;
select mark_notifications_read();

-- user B sees nothing and cannot act on A's data
set test.uid = '00000000-0000-0000-0000-0000000000b4';
do $$ declare n int; begin
  select count(*) into n from social_accounts; if n <> 0 then raise exception 'FAIL: B sees accounts'; end if;
  select count(*) into n from publications; if n <> 0 then raise exception 'FAIL: B sees publications'; end if;
  select count(*) into n from notifications; if n <> 0 then raise exception 'FAIL: B sees notifications'; end if;
end $$;
do $$ begin
  if (select count(*) from my_social_token('Instagram')) <> 0 then raise exception 'FAIL: B read A token'; end if;
end $$;
do $$ begin
  perform publish_now('70000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: B published A post';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  perform retry_publication('80000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: B retried A publication';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  perform disconnect_social_account('Instagram');
exception when others then null; end $$;
set test.uid = '00000000-0000-0000-0000-0000000000a4';
do $$ begin
  if (select status from social_accounts where platform = 'Instagram') <> 'conectada' then raise exception 'FAIL: B disconnected A'; end if;
end $$;
-- disconnecting removes the tokens
select disconnect_social_account('Instagram');
reset role;
do $$ begin
  if exists (select 1 from social_tokens t join social_accounts a on a.id = t.account_id where a.user_id = '00000000-0000-0000-0000-0000000000a4') then raise exception 'FAIL: tokens kept after disconnect'; end if;
end $$;
-- worker functions: enqueue once, claim atomically, reap stuck rows
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000b4';
insert into posts (id, title, platforms, format, status) values ('70000000-0000-0000-0000-0000000000b1','Due',array['Instagram','TikTok'],'reel','aprobada');
update posts set status = 'programada', scheduled_at = now() - interval '1 minute', publish_consent_at = now() where id = '70000000-0000-0000-0000-0000000000b1';
insert into posts (id, title, platforms, format, status) values ('70000000-0000-0000-0000-0000000000b2','No consent',array['Instagram'],'reel','aprobada');
update posts set status = 'programada', scheduled_at = now() - interval '1 minute' where id = '70000000-0000-0000-0000-0000000000b2';
reset role;
set role service_role;
do $$ declare n int; r publications; begin
  n := enqueue_due_publications();
  if (select count(*) from publications where post_id = '70000000-0000-0000-0000-0000000000b1') <> 2 then raise exception 'FAIL: expected 2 rows for the due post'; end if;
  if exists (select 1 from publications where post_id = '70000000-0000-0000-0000-0000000000b2') then raise exception 'FAIL: enqueued a post without consent'; end if;
  n := enqueue_due_publications();
  if (select count(*) from publications where post_id = '70000000-0000-0000-0000-0000000000b1') <> 2 then raise exception 'FAIL: enqueued twice'; end if;
  select * into r from claim_publication();
  if r.status <> 'publicando' or r.attempts <> 1 then raise exception 'FAIL: claim'; end if;
  update publications set started_at = now() - interval '31 minutes' where id = r.id;
  if (select count(*) from reap_publications()) <> 1 then raise exception 'FAIL: reap'; end if;
end $$;
reset role;
set role authenticated;
do $$ begin
  perform enqueue_due_publications();
  raise exception 'FAIL: user called enqueue';
exception when insufficient_privilege then null; end $$;
-- consent records which carousel images were authorized
set test.uid = '00000000-0000-0000-0000-0000000000b4';
insert into carousels (id, title, slides) values ('90000000-0000-0000-0000-0000000000c1','Carrusel',(select jsonb_agg('{}'::jsonb) from generate_series(1,5)));
update carousels set export_paths = array['00000000-0000-0000-0000-0000000000b4/carousels/x/01.png','00000000-0000-0000-0000-0000000000b4/carousels/x/02.png'], exported_at = '2027-01-01T10:00:00Z' where id = '90000000-0000-0000-0000-0000000000c1';
insert into posts (id, title, platforms, format, status, carousel_id) values ('70000000-0000-0000-0000-0000000000c2','Carrusel',array['Instagram'],'carrusel','aprobada','90000000-0000-0000-0000-0000000000c1');
update posts set status = 'programada', scheduled_at = now() + interval '1 day', publish_consent_at = now() where id = '70000000-0000-0000-0000-0000000000c2';
do $$ begin
  if (select consent_snapshot->>'carousel_exported_at' from posts where id = '70000000-0000-0000-0000-0000000000c2') is null then raise exception 'FAIL: no consent snapshot'; end if;
end $$;
do $$ begin
  update posts set consent_snapshot = '{}' where id = '70000000-0000-0000-0000-0000000000c2';
  raise exception 'FAIL: user wrote the snapshot';
exception when insufficient_privilege then null; end $$;
-- a row skipped while unauthorized comes back when the post is authorized and due again
reset role;
update publications set status = 'omitida' where post_id = '70000000-0000-0000-0000-0000000000b1' and platform = 'TikTok';
set role service_role;
do $$ begin
  perform enqueue_due_publications();
  if (select status from publications where post_id = '70000000-0000-0000-0000-0000000000b1' and platform = 'TikTok') <> 'pendiente' then raise exception 'FAIL: omitida not revived'; end if;
end $$;
reset role;
-- reconnecting Pinterest keeps the chosen board
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000b4';
select save_social_account('Pinterest','pin','P','@p',null,'v1:a',null,null,'', '{"board_id":"b1","boards":[{"id":"b1"},{"id":"b2"}]}'::jsonb);
update social_accounts set settings = settings || '{"board_id":"b2"}'::jsonb where platform = 'Pinterest';
select save_social_account('Pinterest','pin','P','@p',null,'v1:a',null,null,'', '{"board_id":"b1","boards":[{"id":"b1"},{"id":"b2"}]}'::jsonb);
do $$ begin
  if (select settings->>'board_id' from social_accounts where platform = 'Pinterest') <> 'b2' then raise exception 'FAIL: board reset on reconnect'; end if;
end $$;
select 'FASE 4 RLS TESTS PASSED' as result;
