\set ON_ERROR_STOP on
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000dd','d@test.com'),('00000000-0000-0000-0000-0000000000ee','e@test.com');
set role authenticated;
set test.uid = '00000000-0000-0000-0000-0000000000dd';
insert into products (id, name, price, photos) values ('40000000-0000-0000-0000-000000000001','Mentoría',197,array['00000000-0000-0000-0000-0000000000dd/p/1.jpg']);
insert into carousels (title, style, product_id, slides) values ('Beneficios','comercial','40000000-0000-0000-0000-000000000001','[]');
insert into campaigns (product_id, name, goal, days, plan) values ('40000000-0000-0000-0000-000000000001','Lanzamiento','lanzamiento',14,'{}');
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
select 'FASE 2 RLS TESTS PASSED' as result;
