-- Mind Little Shop schema (รันใน Supabase SQL Editor)
create extension if not exists pgcrypto;

create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text,
 phone text,
 address text,
 role text not null default 'customer' check (role in ('customer','admin')),
 created_at timestamptz not null default now()
);
create table if not exists public.categories (
 id uuid primary key default gen_random_uuid(),
 name text not null unique,
 created_at timestamptz not null default now()
);
create table if not exists public.products (
 id uuid primary key default gen_random_uuid(),
 category_id uuid references public.categories(id) on delete set null,
 name text not null,
 description text,
 price numeric(10,2) not null check(price >= 0),
 stock integer not null default 0 check(stock >= 0),
 image_url text,
 is_active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id),
 full_name text not null,
 phone text not null,
 address text not null,
 total numeric(10,2) not null check(total >= 0),
 status text not null default 'pending' check(status in ('pending','processing','shipped','completed','cancelled')),
 payment_method text not null default 'bank_transfer',
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','pending_review','paid','rejected')),
 created_at timestamptz not null default now()
);
create table if not exists public.order_items (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 product_id uuid references public.products(id) on delete set null,
 product_name text not null,
 unit_price numeric(10,2) not null,
 quantity integer not null check(quantity > 0)
);
create table if not exists public.payments (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 user_id uuid not null references public.profiles(id),
 method text not null,
 proof_url text,
 status text not null default 'pending_review' check(status in ('pending_review','approved','rejected')),
 created_at timestamptz not null default now()
);
create table if not exists public.reviews (
 id uuid primary key default gen_random_uuid(),
 product_id uuid not null references public.products(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 rating integer not null check(rating between 1 and 5),
 comment text,
 created_at timestamptz not null default now(),
 unique(product_id,user_id)
);
create table if not exists public.favorites (
 user_id uuid not null references public.profiles(id) on delete cascade,
 product_id uuid not null references public.products(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(user_id,product_id)
);

-- สร้างโปรไฟล์อัตโนมัติเมื่อสมัครสมาชิก
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
 insert into public.profiles(id,full_name)
 values(new.id, coalesce(new.raw_user_meta_data->>'full_name','')) on conflict(id) do nothing;
 return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- สร้างโปรไฟล์ให้สมาชิกเดิมที่ยังไม่มีข้อมูล
insert into public.profiles(id,full_name)
select id,coalesce(raw_user_meta_data->>'full_name','') from auth.users on conflict(id) do nothing;

-- ตรวจสอบสิทธิ์ Admin จาก profiles
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;

-- สั่งซื้อแบบ transaction: ตรวจสต็อกและตัดสต็อกในฐานข้อมูล
create or replace function public.place_order(
 p_full_name text, p_phone text, p_address text,
 p_payment_method text, p_items jsonb
) returns uuid language plpgsql security definer set search_path=public
as $$
declare
 v_order_id uuid;
 v_total numeric(10,2) := 0;
 v_item record;
 v_product public.products%rowtype;
begin
 if auth.uid() is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
 if length(trim(coalesce(p_full_name,'')))=0 or length(trim(coalesce(p_phone,'')))=0 or length(trim(coalesce(p_address,'')))=0 then
  raise exception 'กรุณากรอกข้อมูลจัดส่งให้ครบ';
 end if;
 if p_payment_method is null or p_payment_method not in ('cod','bank_transfer') then raise exception 'วิธีชำระเงินไม่รองรับ'; end if;
 if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'ข้อมูลสินค้าไม่ถูกต้อง'; end if;
 if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'จำนวนรายการสินค้าไม่ถูกต้อง'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) as e(item)
  where item->>'product_id' is null or jsonb_typeof(item->'quantity') is distinct from 'number'
  or coalesce(item->>'quantity','') !~ '^[1-9][0-9]?$') then
  raise exception 'จำนวนสินค้าไม่ถูกต้อง';
 end if;
 -- รวมสินค้าซ้ำและล็อกตาม ID เพื่อป้องกันตัดสต็อกเกินและลด deadlock
 for v_item in
  select (item->>'product_id')::uuid as product_id, sum((item->>'quantity')::integer)::integer as qty
  from jsonb_array_elements(p_items) as e(item) group by 1 order by 1
 loop
  if v_item.qty > 99 then raise exception 'จำนวนสินค้าเกิน 99 ชิ้นต่อรายการ'; end if;
  select * into v_product from public.products where id=v_item.product_id and is_active=true for update;
  if not found then raise exception 'ไม่พบสินค้า'; end if;
  if v_product.stock < v_item.qty then raise exception 'สินค้า % มีจำนวนไม่เพียงพอ',v_product.name; end if;
  v_total := v_total + v_product.price * v_item.qty;
 end loop;
 insert into public.orders(user_id,full_name,phone,address,total,payment_method)
 values(auth.uid(),trim(p_full_name),trim(p_phone),trim(p_address),v_total,p_payment_method)
 returning id into v_order_id;
 for v_item in
  select (item->>'product_id')::uuid as product_id,sum((item->>'quantity')::integer)::integer as qty
  from jsonb_array_elements(p_items) as e(item) group by 1 order by 1
 loop
  select * into v_product from public.products where id=v_item.product_id;
  update public.products set stock=stock-v_item.qty where id=v_product.id;
  insert into public.order_items(order_id,product_id,product_name,unit_price,quantity)
  values(v_order_id,v_product.id,v_product.name,v_product.price,v_item.qty);
 end loop;
 return v_order_id;
end; $$;
revoke all on function public.place_order(text,text,text,text,jsonb) from public,anon;
grant execute on function public.place_order(text,text,text,text,jsonb) to authenticated;

-- เปลี่ยนสถานะและคืนสต็อกเมื่อยกเลิกก่อนจัดส่ง (ไม่คืนซ้ำ)
create or replace function public.admin_set_order_status(p_order_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public
as $$
declare old_status text; old_payment text; old_method text; i record;
begin
 if not public.is_admin() then raise exception 'ไม่มีสิทธิ์'; end if;
 if p_status is null or p_status not in ('pending','processing','shipped','completed','cancelled') then raise exception 'สถานะไม่ถูกต้อง'; end if;
 select status,payment_status,payment_method into old_status,old_payment,old_method from public.orders where id=p_order_id for update;
 if not found then raise exception 'ไม่พบคำสั่งซื้อ'; end if;
 if old_status=p_status then return; end if;
 if old_status in ('cancelled','completed') then raise exception 'คำสั่งซื้อปิดแล้ว'; end if;
 if old_status='shipped' and p_status<>'completed' then raise exception 'คำสั่งซื้อจัดส่งแล้ว เปลี่ยนได้เฉพาะสำเร็จ'; end if;
 if p_status in ('shipped','completed') and old_method='bank_transfer' and old_payment<>'paid' then
  raise exception 'ตรวจสอบการชำระเงินก่อนจัดส่ง'; end if;
 if p_status='completed' and old_payment<>'paid' then raise exception 'ยืนยันรับเงินก่อนปิดคำสั่งซื้อ'; end if;
 if p_status='cancelled' then
  if old_payment in ('paid','pending_review') then raise exception 'ตรวจสอบการชำระเงินหรือจัดการคืนเงินกับลูกค้าก่อนยกเลิก'; end if;
  if old_status='shipped' then raise exception 'ไม่สามารถยกเลิกหลังจัดส่ง'; end if;
  for i in select product_id,sum(quantity)::integer as qty from public.order_items
    where order_id=p_order_id and product_id is not null group by product_id order by product_id
  loop
   update public.products set stock=stock+i.qty where id=i.product_id;
  end loop;
 end if;
 update public.orders set status=p_status where id=p_order_id;
end; $$;
revoke all on function public.admin_set_order_status(uuid,text) from public,anon;
grant execute on function public.admin_set_order_status(uuid,text) to authenticated;

-- RLS
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.reviews enable row level security;
alter table public.favorites enable row level security;

drop policy if exists "profiles read own or admin" on public.profiles;
create policy "profiles read own or admin" on public.profiles for select to authenticated using(id=auth.uid() or public.is_admin());
drop policy if exists "profiles update own or admin" on public.profiles;
create policy "profiles update own or admin" on public.profiles for update to authenticated using(id=auth.uid() or public.is_admin()) with check(id=auth.uid() or public.is_admin());

drop policy if exists "categories public read" on public.categories;
create policy "categories public read" on public.categories for select to anon,authenticated using(true);
drop policy if exists "categories admin manage" on public.categories;
create policy "categories admin manage" on public.categories for all to authenticated using(public.is_admin()) with check(public.is_admin());

drop policy if exists "active products public read" on public.products;
create policy "active products public read" on public.products for select to anon,authenticated using(is_active=true or public.is_admin());
drop policy if exists "products admin manage" on public.products;
create policy "products admin manage" on public.products for all to authenticated using(public.is_admin()) with check(public.is_admin());

drop policy if exists "orders own or admin read" on public.orders;
create policy "orders own or admin read" on public.orders for select to authenticated using(user_id=auth.uid() or public.is_admin());
drop policy if exists "orders admin update" on public.orders;
create policy "orders admin update" on public.orders for update to authenticated using(public.is_admin()) with check(public.is_admin());

drop policy if exists "order items own or admin read" on public.order_items;
create policy "order items own or admin read" on public.order_items for select to authenticated using(exists(select 1 from public.orders o where o.id=order_id and (o.user_id=auth.uid() or public.is_admin())));
drop policy if exists "payments own or admin read" on public.payments;
create policy "payments own or admin read" on public.payments for select to authenticated using(user_id=auth.uid() or public.is_admin());
drop policy if exists "payments own insert" on public.payments;
-- การส่งหลักฐานชำระเงินทำผ่าน RPC เท่านั้น
drop policy if exists "payments admin update" on public.payments;
create policy "payments admin update" on public.payments for update to authenticated using(public.is_admin()) with check(public.is_admin());

drop policy if exists "reviews public read" on public.reviews;
create policy "reviews public read" on public.reviews for select to anon,authenticated using(true);
drop policy if exists "reviews own insert" on public.reviews;
create policy "reviews own insert" on public.reviews for insert to authenticated with check(user_id=auth.uid());
drop policy if exists "reviews own update" on public.reviews;
create policy "reviews own update" on public.reviews for update to authenticated using(user_id=auth.uid() or public.is_admin()) with check(user_id=auth.uid() or public.is_admin());

drop policy if exists "favorites own manage" on public.favorites;
create policy "favorites own manage" on public.favorites for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- ตัวอย่างหมวดหมู่
insert into public.categories(name) values
('เสื้อผู้หญิง'),('เสื้อยืด'),('กระโปรง'),('กางเกง'),('เสื้อคลุม')
on conflict(name) do nothing;


-- จำกัดสิทธิ์ระดับคอลัมน์ด้วย ไม่ให้ลูกค้าเปลี่ยน role ของตัวเอง
revoke update on public.profiles from public,anon,authenticated;
revoke update(role) on public.profiles from public,anon,authenticated;
grant select on public.profiles to authenticated;
grant update(full_name,phone,address) on public.profiles to authenticated;

-- การเปลี่ยนสถานะคำสั่งซื้อและการชำระเงินทำผ่าน RPC เท่านั้น
revoke update on public.orders from public,anon,authenticated;
revoke update(payment_status) on public.orders from public,anon,authenticated;
grant select on public.orders,public.order_items to authenticated;
revoke insert,delete on public.orders,public.order_items from public,anon,authenticated;
grant select on public.categories,public.products to anon,authenticated;
grant insert,update,delete on public.categories,public.products to authenticated;
grant select,insert,update,delete on public.favorites to authenticated;

-- ตั้ง admin ครั้งแรกหลังสมัครบัญชีแล้ว (เปลี่ยนอีเมลก่อนรันบรรทัดนี้แยก)
-- update public.profiles set role='admin' where id=(select id from auth.users where email='YOUR_ADMIN_EMAIL');

-- เก็บหลักฐานการโอนแบบ private (ไม่เปิดเผยรูปสลิปต่อสาธารณะ)
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('payment-proofs','payment-proofs',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,
allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists "shop proof upload own" on storage.objects;
create policy "shop proof upload own" on storage.objects for insert to authenticated
with check(bucket_id='payment-proofs' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "shop proof read own or admin" on storage.objects;
create policy "shop proof read own or admin" on storage.objects for select to authenticated
using(bucket_id='payment-proofs' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));

-- ตรวจสอบคำสั่งซื้อและหลักฐานจากผู้ใช้จริง ก่อนบันทึกสถานะรอตรวจ
create or replace function public.submit_payment_proof(p_order_id uuid,p_path text)
returns void language plpgsql security definer set search_path=public
as $$
declare o public.orders%rowtype;
begin
 if auth.uid() is null then raise exception 'กรุณาเข้าสู่ระบบ'; end if;
 select * into o from public.orders where id=p_order_id and user_id=auth.uid() for update;
 if not found then raise exception 'ไม่พบคำสั่งซื้อของคุณ'; end if;
 if o.payment_method <> 'bank_transfer' or o.payment_status not in ('unpaid','rejected') or o.status='cancelled' then
  raise exception 'ไม่สามารถแจ้งชำระสำหรับคำสั่งซื้อนี้'; end if;
 if p_path is null or split_part(p_path,'/',1)<>auth.uid()::text or split_part(p_path,'/',2)<>p_order_id::text
 or not exists(select 1 from storage.objects where bucket_id='payment-proofs' and name=p_path) then
  raise exception 'ไม่พบหลักฐานการโอน'; end if;
 insert into public.payments(order_id,user_id,method,proof_url,status)
 values(o.id,auth.uid(),'bank_transfer',p_path,'pending_review');
 update public.orders set payment_status='pending_review' where id=o.id;
end; $$;
revoke all on function public.submit_payment_proof(uuid,text) from public,anon;
grant execute on function public.submit_payment_proof(uuid,text) to authenticated;

-- การอนุมัติหลักฐานโดยแอดมิน (ไม่ใช่การตรวจสลิปอัตโนมัติ)
create or replace function public.admin_set_payment(p_order_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public
as $$
declare o public.orders%rowtype;
begin
 if not public.is_admin() then raise exception 'ไม่มีสิทธิ์'; end if;
 select * into o from public.orders where id=p_order_id for update;
 if not found then raise exception 'ไม่พบคำสั่งซื้อ'; end if;
 if o.payment_status=p_status then return; end if;
 if o.status='cancelled' then raise exception 'คำสั่งซื้อถูกยกเลิก'; end if;
 if o.payment_method='bank_transfer' then
  if o.payment_status<>'pending_review' or p_status not in ('paid','rejected') or p_status is null then
   raise exception 'ต้องมีหลักฐานที่รอตรวจสอบก่อน'; end if;
  update public.payments set status=case when p_status='paid' then 'approved' else 'rejected' end
  where id=(select id from public.payments where order_id=o.id and status='pending_review' order by created_at desc limit 1);
  if not found then raise exception 'ไม่พบหลักฐานที่รอตรวจสอบ'; end if;
 elsif o.payment_method='cod' then
  if p_status is distinct from 'paid' or o.payment_status='paid' then raise exception 'COD บันทึกได้เฉพาะเมื่อได้รับเงินแล้ว'; end if;
 else raise exception 'วิธีชำระเงินไม่รองรับ';
 end if;
 update public.orders set payment_status=p_status where id=o.id;
end; $$;
revoke all on function public.admin_set_payment(uuid,text) from public,anon;
grant execute on function public.admin_set_payment(uuid,text) to authenticated;
revoke insert,update,delete on public.payments from public,anon,authenticated;
grant select on public.payments to authenticated;
