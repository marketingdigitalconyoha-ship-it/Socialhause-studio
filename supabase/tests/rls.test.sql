\set ON_ERROR_STOP on
-- two users
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@test.com'),('00000000-0000-0000-0000-00000000000b','b@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into projects (id, name) values ('10000000-0000-0000-0000-000000000001','Proyecto A');
insert into source_videos (project_id, idx, path, filename, duration, size_bytes) values ('10000000-0000-0000-0000-000000000001',0,'00000000-0000-0000-0000-00000000000a/10000000-0000-0000-0000-000000000001/0.mp4','a.mp4',60,1000);
reset role;
insert into outputs (project_id, user_id, approach) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a', 1);
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into storage.objects (bucket_id, name) values ('sources','00000000-0000-0000-0000-00000000000a/p/0.mp4');

-- start_project with a pending upload raises
do $$ begin
  perform start_project('10000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: start_project should reject pending uploads';
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
end $$;

update source_videos set uploaded = true;
select start_project('10000000-0000-0000-0000-000000000001');
insert into projects (id, name) values ('10000000-0000-0000-0000-000000000002','Proyecto A2');
insert into source_videos (project_id, idx, path, filename, duration, size_bytes) values ('10000000-0000-0000-0000-000000000002',0,'00000000-0000-0000-0000-00000000000a/10000000-0000-0000-0000-000000000002/0.mp4','b.mp4',60,1000);
update source_videos set uploaded = true where project_id = '10000000-0000-0000-0000-000000000002';
do $$ begin
  perform start_project('10000000-0000-0000-0000-000000000002');
  raise exception 'FAIL: second concurrent project should be rejected';
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
end $$;

-- user B sees nothing of A
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ declare n int; begin
  select count(*) into n from projects; if n <> 0 then raise exception 'FAIL: B sees % projects', n; end if;
  select count(*) into n from source_videos; if n <> 0 then raise exception 'FAIL: B sees sources'; end if;
  select count(*) into n from jobs; if n <> 0 then raise exception 'FAIL: B sees jobs'; end if;
  select count(*) into n from storage.objects; if n <> 0 then raise exception 'FAIL: B sees A files'; end if;
  update outputs set plan = '{}'::jsonb; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B updated A output'; end if;
end $$;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('sources','00000000-0000-0000-0000-00000000000a/x.mp4');
  raise exception 'FAIL: B wrote into A folder';
exception when insufficient_privilege then null; end $$;
do $$ begin
  perform request_render((select id from outputs limit 1));
exception when others then null; end $$;

-- non-admin cannot read admin_usage
do $$ begin
  perform * from admin_usage();
  raise exception 'FAIL: non-admin read admin_usage';
exception when others then
  if sqlerrm like 'FAIL:%' then raise; end if;
end $$;

-- users cannot claim jobs or promote themselves
do $$ begin
  perform claim_job();
  raise exception 'FAIL: user called claim_job';
exception when insufficient_privilege then null; end $$;
do $$ declare n int; begin
  update profiles set role = 'admin'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: user changed own role'; end if;
exception when insufficient_privilege then null; end $$;

-- worker claims the job; admin reads usage
reset role;
set role service_role;
do $$ declare j jobs; begin
  select * into j from claim_job();
  if j.id is null or j.status <> 'running' then raise exception 'FAIL: claim_job returned nothing'; end if;
end $$;
reset role;
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ declare n int; begin
  select count(*) into n from admin_usage(); if n <> 2 then raise exception 'FAIL: admin sees % users', n; end if;
  select count(*) into n from projects; if n <> 0 then raise exception 'FAIL: admin sees projects content'; end if;
end $$;
-- ── review fixes ──
reset role;
insert into auth.users values ('00000000-0000-0000-0000-00000000000c','c@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000c';
insert into music_tracks (id, name, path, rights_confirmed) values ('30000000-0000-0000-0000-000000000001','pista C','00000000-0000-0000-0000-00000000000c/m.mp3', true);
set test.uid = '00000000-0000-0000-0000-00000000000b';
insert into projects (id, name) values ('20000000-0000-0000-0000-000000000001','Proyecto B');
-- B cannot point a source at A's files
do $$ begin
  insert into source_videos (project_id, idx, path, filename, duration, size_bytes) values ('20000000-0000-0000-0000-000000000001',0,'00000000-0000-0000-0000-00000000000a/p/0.mp4','x.mp4',60,1000);
  raise exception 'FAIL: B registered a source in A folder';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- B cannot use A's logo or C's music
do $$ begin
  insert into brand_kits (logo_path) values ('00000000-0000-0000-0000-00000000000a/logo.png');
  raise exception 'FAIL: B set a logo in A folder';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  update projects set music_track_id = '30000000-0000-0000-0000-000000000001' where id = '20000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: B used C music';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
insert into brand_kits (logo_path) values ('00000000-0000-0000-0000-00000000000b/logo.png');
insert into source_videos (project_id, idx, path, filename, duration, size_bytes) values ('20000000-0000-0000-0000-000000000001',0,'00000000-0000-0000-0000-00000000000b/20000000-0000-0000-0000-000000000001/src-0.mp4','x.mp4',60,1000);
update source_videos set uploaded = true where project_id = '20000000-0000-0000-0000-000000000001';
-- users cannot write status / file paths / version directly
do $$ begin
  update projects set status = 'borrador' where id = '20000000-0000-0000-0000-000000000001';
  raise exception 'FAIL: user wrote projects.status';
exception when insufficient_privilege then null; end $$;
do $$ begin
  update source_videos set path = '00000000-0000-0000-0000-00000000000b/other.mp4';
  raise exception 'FAIL: user rewrote source path';
exception when insufficient_privilege then null; end $$;
-- starting the same project twice is rejected
select start_project('20000000-0000-0000-0000-000000000001');
do $$ begin
  perform start_project('20000000-0000-0000-0000-000000000001');
  raise exception 'FAIL: started the same project twice';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- output status only through set_output_status, only between review states
reset role;
insert into outputs (project_id, user_id, approach, status) values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b',2,'listo');
update jobs set status = 'done' where user_id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  update outputs set status = 'aprobado';
  raise exception 'FAIL: user wrote outputs.status';
exception when insufficient_privilege then null; end $$;
select set_output_status((select id from outputs where approach = 2 and user_id = auth.uid()), 'aprobado');
do $$ begin
  perform set_output_status((select id from outputs where approach = 2 and user_id = auth.uid()), 'generando');
  raise exception 'FAIL: user set status generando';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- only one active job per user
select request_render((select id from outputs where approach = 2 and user_id = auth.uid()));
reset role;
update outputs set status = 'listo' where approach = 2;
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  perform request_render((select id from outputs where approach = 2 and user_id = auth.uid()));
  raise exception 'FAIL: second active job queued';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
select 'REVIEW FIXES PASSED' as result;
select 'ALL RLS TESTS PASSED' as result;
