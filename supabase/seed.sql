-- Optional only in a disposable database after creating demo@example.test in Auth.
do $$
declare u uuid; c uuid; k uuid;
begin
select id into u from auth.users where email='demo@example.test';
if u is null then return;end if;
perform set_config('request.jwt.claim.sub',u::text,true);
insert into ledger.profiles(id,email) values(u,'demo@example.test') on conflict do nothing;
insert into ledger.companies(name,currency,zone) values('DEMO · Fictional Studio','LKR','Asia/Colombo') returning id into c;
insert into ledger.memberships(company,id,role) values(c,u,'Owner');
insert into ledger.customers(company,name) values(c,'Demo Printing') returning id into k;
insert into ledger.invoices(company,customer,number,day,due,description,total,state) values(c,k,'DEMO-01',current_date,current_date+7,'Design work',200000,'finalized');
insert into ledger.items(company,invoice,label,qty,price) select c,id,'Artwork',2,100000 from ledger.invoices where company=c;
insert into ledger.expenses(company,id,description,category,amount,currency,day) values(c,gen_random_uuid(),'Demo license','Software',35000,'LKR',current_date);
end $$;
