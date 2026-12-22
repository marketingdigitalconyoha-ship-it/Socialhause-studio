\set ON_ERROR_STOP on
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000dd','d@test.com'),('00000000-0000-0000-0000-0000000000ee','e@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000dd';
insert into products (id, name, price, photos) values ('40000000-0000-0000-0000-000000000001','Mentoría',197,array['00000000-0000-0000-0000-0000000000dd/p/1.jpg']);
insert into carousels (title, style, product_id, slides) values ('Beneficios','comercial','40000000-0000-0000-0000-000000000001','[]');
reset role;
insert into campaigns (user_id, product_id, name, goal, days, plan, status) values ('00000000-0000-0000-0000-0000000000dd','40000000-0000-0000-0000-000000000001','Lanzamiento','lanzamiento',14,'{}','listo');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000dd';
do $$ begin
  insert into products (name, photos) values ('X', array['00000000-0000-0000-0000-0000000000ee/p/1.jpg']);
  raise exception 'FAIL: foreign photo path accepted';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;

set test.uid = '00000000-0000-0000-0000-0000000000ee';
do $$ declare n int; begin
  select count(*) into n from products; if n <> 0 then raise exception 'FAIL: E sees products'; end if;
  select count(*) into n from carousels; if n <> 0 then raise exception 'FAIL: E sees carousels'; end if;
  select count(*) into n from campaigns; if n <> 0 then raise exception 'FAIL: E sees campaigns'; end if;
end $$;
do $$ begin
  insert into carousels (title, style, product_id, slides) values ('robo','comercial','40000000-0000-0000-0000-000000000001','[]');
  raise exception 'FAIL: E referenced D product in a carousel';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  insert into campaigns (product_id, name, goal, days, plan) values ('40000000-0000-0000-0000-000000000001','robo','promocion',7,'{}');
  raise exception 'FAIL: E referenced D product in a campaign';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;

-- daily AI credits
do $$ declare r int; begin
  for i in 1..40 loop r := consume_ai_credit(); end loop;
  if r <> 0 then raise exception 'FAIL: expected 0 remaining, got %', r; end if;
end $$;
do $$ begin
  perform consume_ai_credit();
  raise exception 'FAIL: 41st credit accepted';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
do $$ begin
  update usage set ai_used = 0;
  raise exception 'FAIL: user reset own credits';
exception when insufficient_privilege then null; end $$;
-- ── review fixes (fase 2) ──
reset role;
do $$ declare b storage.buckets; begin
  select * into b from storage.buckets where id = 'media';
  if b.file_size_limit is distinct from 5242880 or not (b.allowed_mime_types @> array['image/jpeg','image/png','image/webp']) or cardinality(b.allowed_mime_types) <> 3 then
    raise exception 'FAIL: media bucket limits missing';
  end if;
end $$;
update usage set ai_used = 0 where user_id = '00000000-0000-0000-0000-0000000000dd';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000dd';
-- queue a campaign: takes a credit, creates the campaign in "generando" and a job
do $$ declare c uuid; n int; begin
  c := request_campaign('40000000-0000-0000-0000-000000000001', 'promocion', 7);
  if (select status from campaigns where id = c) <> 'generando' then raise exception 'FAIL: campaign not generando'; end if;
  select count(*) into n from jobs where kind = 'generate_campaign' and payload->>'campaign_id' = c::text; if n <> 1 then raise exception 'FAIL: job not queued'; end if;
  if (select ai_used from usage where user_id = auth.uid()) <> 1 then raise exception 'FAIL: credit not taken'; end if;
end $$;
-- a second campaign while one is generating is rejected
do $$ begin
  perform request_campaign('40000000-0000-0000-0000-000000000001', 'promocion', 7);
  raise exception 'FAIL: two campaign jobs at once';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- users cannot write campaign status or plan
do $$ begin
  update campaigns set status = 'listo';
  raise exception 'FAIL: user wrote campaign status';
exception when insufficient_privilege then null; end $$;
-- carousels: at most 10 slides
do $$ begin
  insert into carousels (title, slides) values ('grande', (select jsonb_agg('{}'::jsonb) from generate_series(1, 11)));
  raise exception 'FAIL: 11 slides accepted';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
-- another user cannot queue a campaign for D's product
set test.uid = '00000000-0000-0000-0000-0000000000ee';
do $$ begin
  perform request_campaign('40000000-0000-0000-0000-000000000001', 'promocion', 7);
  raise exception 'FAIL: E queued a campaign for D product';
exception when others then if sqlerrm like 'FAIL:%' then raise; end if; end $$;
select 'FASE 2 REVIEW FIXES PASSED' as result;
select 'FASE 2 RLS TESTS PASSED' as result;
