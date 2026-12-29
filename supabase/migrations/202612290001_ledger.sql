create schema ledger;
set search_path=ledger,public;
create table profiles(id uuid primary key references auth.users,email text not null);
create table companies(id uuid primary key default gen_random_uuid(),name text not null,currency text not null check(currency ~ '^[A-Z]{3}$'),zone text not null,quota int default 50 check(quota between 0 and 500));
create table memberships(company uuid references companies,id uuid references profiles,role text not null check(role in ('Owner','Finance Staff')),primary key(company,id));
create index by_user on memberships(id);
create table invitations(company uuid not null references companies,id uuid primary key default gen_random_uuid(),email text not null,expires timestamptz default now()+interval '7 days',state text default 'pending' check(state in ('pending','accepted','revoked')));
create table categories(name text primary key);
insert into categories values ('Rent'),('Salaries'),('Electricity'),('Water'),('Internet'),('Marketing'),('Software'),('Transport'),('Office Supplies'),('Other');
create domain money_minor as bigint check(value between 1 and 99999999999999);
create table customers(company uuid not null references companies,id uuid default gen_random_uuid(),name text not null,business text,email text,phone text,notes text,archived boolean default false,primary key(company,id));
create table invoices(company uuid,id uuid default gen_random_uuid(),customer uuid not null,number text not null,day date not null,due date not null check(due>=day),description text not null,total money_minor not null,state text not null default 'draft' check(state in ('draft','finalized','voided')),reason text,replaces uuid,primary key(company,id),unique(company,number),unique(company,replaces),foreign key(company,customer) references customers,foreign key(company,replaces) references invoices,check(state!='voided' or length(trim(coalesce(reason,'')))>0));
create table items(company uuid,id uuid default gen_random_uuid(),invoice uuid not null,label text not null,qty integer not null check(qty>0),price money_minor not null,primary key(company,id),foreign key(company,invoice) references invoices);
create table payments(company uuid,id uuid,invoice uuid not null,amount money_minor not null,day date not null,method text not null,reference text,notes text,primary key(company,id),foreign key(company,invoice) references invoices);
create table reversals(company uuid,id uuid,reason text not null check(length(trim(reason))>0),primary key(company,id),foreign key(company,id) references payments);
create table attachments(company uuid references companies,id uuid,hash text not null,mime text not null,primary key(company,id));
create table scans(company uuid,id uuid,draft jsonb,error text,primary key(company,id),foreign key(company,id) references attachments);
create table expenses(company uuid references companies,id uuid,description text not null,supplier text,category text not null references categories,amount money_minor not null,currency text not null,day date not null,notes text,document text,attachment uuid,reason text check(length(trim(reason))>0),primary key(company,id),unique(company,attachment),foreign key(company,attachment) references attachments);
create table usage_log(company uuid references companies,id uuid default gen_random_uuid(),model text,kind text,request_key text,tokens jsonb,primary key(company,id));
create table reports(company uuid references companies,id uuid default gen_random_uuid(),period text not null,snapshot jsonb not null,result jsonb not null,model text,tokens jsonb,primary key(company,id));
create table audit(company uuid not null references companies,id uuid primary key default gen_random_uuid(),actor uuid not null,at timestamptz default now(),entity text,operation text,before_row jsonb,after_row jsonb);

create index audit_time on audit(company,at);
create index expenses_day on expenses(company,day);
create index invoice_day on invoices(company,day);
create index payments_invoice on payments(company,invoice);
create index items_invoice on items(company,invoice);
create function stamp() returns trigger language plpgsql as $$
begin
if tg_op='INSERT' then new.created_by:=auth.uid();end if;
new.updated_by:=auth.uid();new.updated_at:=clock_timestamp();return new;
end $$;
create function history() returns trigger language plpgsql security definer set search_path=ledger,pg_temp as $$
declare r jsonb:=coalesce(to_jsonb(new),to_jsonb(old));
begin
insert into audit(company,actor,entity,operation,before_row,after_row) values(coalesce(r->>'company',r->>'id')::uuid,auth.uid(),tg_table_name,tg_op,to_jsonb(old),to_jsonb(new));return null;
end $$;
create function member(c uuid,owner_only boolean default false) returns boolean language sql stable security definer set search_path=ledger,pg_temp as $$
select exists(select from memberships where company=c and id=auth.uid() and (not owner_only or role='Owner')) $$;
do $$
declare t text;
begin
foreach t in array array['companies','profiles','memberships','invitations','customers','invoices','items','payments','reversals','expenses','attachments','scans','usage_log','reports','audit'] loop
execute format('alter table %I enable row level security',t);
if t!='audit' then
execute format('alter table %I add created_at timestamptz default now(),add updated_at timestamptz,add created_by uuid,add updated_by uuid',t);
execute format('create trigger stamp before insert or update on %I for each row execute function ledger.stamp()',t);
if t!='profiles' then
execute format('create trigger history after insert or update or delete on %I for each row execute function ledger.history()',t);
end if;
end if;
execute format('create policy scoped on %I for select to authenticated using (%s)',t,case when t='profiles' then 'id=auth.uid()' when t='companies' then 'ledger.member(id)' when t in ('audit','invitations','usage_log') then 'ledger.member(company,true)' else 'ledger.member(company)' end);
execute format('grant select on %I to authenticated',t);
end loop;
end $$;
create index usage_actor on usage_log(created_by,created_at);
create index usage_period on usage_log(company,created_at);
grant usage on schema ledger to authenticated;
create function protect() returns trigger language plpgsql set search_path=ledger,pg_temp as $$
begin
if tg_table_name='memberships' then
if old.role='Owner' then raise exception 'Owner removal disabled';end if;return old;
elsif tg_table_name='companies' then
if new.currency<>old.currency and (exists(select from invoices where company=old.id) or exists(select from expenses where company=old.id)) then raise exception 'Currency locked';end if;
elsif tg_table_name='invoices' then
if old.state='voided' or (old.state='finalized' and (new.state!='voided' or (to_jsonb(old)-array['reason','state'])<>(to_jsonb(new)-array['reason','state']))) then raise exception 'Locked invoice';end if;
if new.state='voided' and exists(select from payments p left join reversals r using(company,id) where p.company=new.company and p.invoice=new.id and r.id is null) then raise exception 'Reverse payments first';end if;
end if;return new;
end $$;
create trigger guard before delete or update on memberships for each row execute function protect();
create trigger guard before update on companies for each row execute function protect();
create trigger guard before update on invoices for each row execute function protect();
create function payment_limit() returns trigger language plpgsql set search_path=ledger,pg_temp as $$
declare i invoices;
begin
select * into strict i from invoices where company=new.company and id=new.invoice for update;
if i.state!='finalized' or new.day<i.day or new.day>(now() at time zone (select zone from companies where id=new.company))::date then raise exception 'Invalid payment date or invoice';end if;
if new.amount+(select coalesce(sum(p.amount),0) from payments p left join reversals r using(company,id) where p.company=new.company and p.invoice=i.id and r.id is null)>i.total then raise exception 'Overpayment';end if;return new;
end $$;
create trigger limits before insert on payments for each row execute function payment_limit();
insert into storage.buckets(id,name,public) values('receipts','receipts',false);
create policy receipt_read on storage.objects for select to authenticated using(bucket_id='receipts' and exists(select from ledger.attachments a where name=a.company::text||'/'||a.id::text and ledger.member(a.company)));
reset search_path;
