\set ON_ERROR_STOP on
-- two users
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@test.com'),('00000000-0000-0000-0000-00000000000b','b@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
insert into projects (id, name) values ('10000000-0000-0000-0000-000000000001','Proyecto A');
insert into source_videos (project_id, idx, path, filename, duration, size_bytes, uploaded) values ('10000000-0000-0000-0000-000000000001',0,'00000000-0000-0000-0000-00000000000a/p/0.mp4','a.mp4',60,1000,false);
insert into outputs (project_id, approach) values ('10000000-0000-0000-0000-000000000001', 1);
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
insert into source_videos (project_id, idx, path, filename, duration, size_bytes, uploaded) values ('10000000-0000-0000-0000-000000000002',0,'00000000-0000-0000-0000-00000000000a/q/0.mp4','b.mp4',60,1000,true);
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
  update outputs set status = 'aprobado'; get diagnostics n = row_count;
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
select 'ALL RLS TESTS PASSED' as result;
