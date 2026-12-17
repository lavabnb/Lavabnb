-- =====================================================================
-- LavaBNB · Pulizie, Guida ospiti, Fatture
-- Da eseguire UNA VOLTA nella console SQL di Neon (SQL Editor).
-- Crea solo tabelle nuove con prefisso pz_: non modifica le tabelle esistenti.
-- Si può rieseguire senza danni (usa "if not exists" / "or replace").
-- =====================================================================

-- ---------- Funzioni di supporto per i permessi ----------
-- Utente collegato è staff della lavanderia?
create or replace function pz_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id::text = auth.user_id());
$$;

-- Clienti (strutture) dell'utente collegato
create or replace function pz_my_client_ids() returns setof text
language sql stable security definer set search_path = public as $$
  select id::text from clients where user_id::text = auth.user_id();
$$;

-- ---------- Tabelle ----------
create table if not exists pz_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb
);
insert into pz_settings (id, data)
values (1, '{"reviewEvery":10,"bonusPerFive":5,"autoAssign":true,"videoMaxPerClient":2,"videoMaxMb":50}')
on conflict (id) do nothing;

create table if not exists pz_services (
  client_id text primary key,
  pulizie boolean not null default false,
  guida boolean not null default false
);
-- (aggiornamento dic 2026) kit di biancheria del cliente: {"target":4,"oddExtra":true,"comp":{"<id capo>":{"name":..,"d":2,"s":0,"g":0,"c":0}}}
alter table pz_services add column if not exists kit jsonb not null default '{}'::jsonb;
-- (aggiornamento dic 2026) chi gestisce le pulizie: 'lavanderia' (affidate) oppure 'host' (con le sue addette)
alter table pz_services add column if not exists mode text not null default 'lavanderia';
-- (aggiornamento dic 2026, CRM) sezioni visibili nell'app del cliente: {"biancheria":true,"riepilogo":true,"pulizie":true,"guida":true}
alter table pz_services add column if not exists sections jsonb not null default '{}'::jsonb;

create table if not exists pz_cleaners (
  id text primary key default gen_random_uuid()::text,
  user_id text unique,
  name text not null,
  email text not null unique,
  phone text default '',
  tip_links jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- (aggiornamento dic 2026) addetta di un host (null = addetta della lavanderia)
alter table pz_cleaners add column if not exists owner_client_id text;
-- (aggiornamento dic 2026) addetta eliminata = archiviata: non entra più, ma si può ripristinare con tutto il suo storico
alter table pz_cleaners add column if not exists archived_at timestamptz;

-- Addetta collegata all'utente attuale
create or replace function pz_my_cleaner_id() returns text
language sql stable security definer set search_path = public as $$
  select id from pz_cleaners where user_id = auth.user_id() and archived_at is null limit 1;
$$;

create table if not exists pz_apartments (
  id text primary key default gen_random_uuid()::text,
  client_id text not null,
  name text not null default '',
  address text not null default '',
  ical_links jsonb not null default '[]'::jsonb,
  checkout_time text not null default '10:00',
  cleaning_from text not null default '10:00',
  cleaning_to text not null default '13:00',
  kit text not null default '',
  auto_order boolean not null default true,
  preferred_cleaner_id text references pz_cleaners(id) on delete set null,
  price numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pz_apartments_client on pz_apartments(client_id);
-- (aggiornamento dic 2026) collegamento alle strutture della biancheria ed esclusioni per servizio
alter table pz_apartments add column if not exists address_id text;
alter table pz_apartments add column if not exists pulizie_off boolean not null default false;
alter table pz_apartments add column if not exists guida_off boolean not null default false;
create unique index if not exists pz_apartments_address on pz_apartments(client_id, address_id) where address_id is not null;
-- (aggiornamento dic 2026) ore a forfait, posizione sulla mappa: {"hoursFlat":2.5,"lat":..,"lng":..,"mapUrl":".."}
alter table pz_apartments add column if not exists info jsonb not null default '{}'::jsonb;
-- (aggiornamento dic 2026, CRM) esito dell'ultima lettura dei calendari: {"at":..,"ok":true,"error":"",...}
alter table pz_apartments add column if not exists sync jsonb not null default '{}'::jsonb;

create table if not exists pz_cleanings (
  id text primary key default gen_random_uuid()::text,
  apartment_id text not null references pz_apartments(id) on delete cascade,
  date date not null,
  time text not null default '10:00',
  source text not null default '',
  note text default '',
  cleaner_id text references pz_cleaners(id) on delete set null,
  assigned_by text,
  helpers jsonb not null default '[]'::jsonb,
  status text not null default 'da_assegnare',
  checklist jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  ended_at timestamptz,
  duration_min int,
  created_at timestamptz not null default now(),
  unique (apartment_id, date)
);
create index if not exists pz_cleanings_date on pz_cleanings(date);
-- (aggiornamento dic 2026) numero ospiti letto dal calendario del channel manager
alter table pz_cleanings add column if not exists guests int;
-- (aggiornamento dic 2026) resoconto dell'addetta: kit usati, tempo extra con motivo, danni
alter table pz_cleanings add column if not exists report jsonb not null default '{}'::jsonb;
-- (aggiornamento dic 2026) prossimo arrivo dopo la pulizia, dal calendario: {"arrival":"2027-01-23","nights":2,"guests":3,"blocked":false}
-- "guests" = ospiti da preparare (quelli della prossima prenotazione)
alter table pz_cleanings add column if not exists next jsonb not null default '{}'::jsonb;

-- Appartamenti in cui l'addetta collegata ha almeno una pulizia (per leggerne nome e indirizzo)
create or replace function pz_my_cleaner_apartment_ids() returns setof text
language sql stable security definer set search_path = public as $$
  select distinct c.apartment_id from pz_cleanings c
  where c.cleaner_id = pz_my_cleaner_id()
     or c.helpers @> jsonb_build_array(jsonb_build_object('cleanerId', pz_my_cleaner_id()));
$$;
create or replace function pz_my_apartment_ids() returns setof text
language sql stable security definer set search_path = public as $$
  select id from pz_apartments where client_id in (select pz_my_client_ids());
$$;

create table if not exists pz_reviews (
  id text primary key default gen_random_uuid()::text,
  client_id text not null,
  client_name text not null default '',
  cleaner_id text not null references pz_cleaners(id) on delete cascade,
  date date not null default current_date,
  rating int not null check (rating between 1 and 5),
  guests text not null default '',
  note text not null default '',
  covered int not null default 0,
  bonus numeric(10,2) not null default 0,
  bonus_paid boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists pz_hour_adjustments (
  id text primary key default gen_random_uuid()::text,
  cleaner_id text not null references pz_cleaners(id) on delete cascade,
  date date not null,
  minutes int not null,
  note text not null default ''
);

create table if not exists pz_payslips (
  id text primary key default gen_random_uuid()::text,
  cleaner_id text not null references pz_cleaners(id) on delete cascade,
  month text not null,
  file_name text not null,
  mime text not null default 'application/pdf',
  file_data text not null,           -- file in base64 (PDF piccoli)
  created_at timestamptz not null default now(),
  unique (cleaner_id, month)
);

create table if not exists pz_notifications (
  id text primary key default gen_random_uuid()::text,
  recipient text not null,           -- 'admin' | 'cleaner:<id>' | 'client:<id>'
  kind text not null,
  text text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists pz_notifications_recipient on pz_notifications(recipient);
-- (aggiornamento dic 2026) a cosa si riferisce la notifica, per il pulsante "Vai": cleaning:<id> | apt:<id>
alter table pz_notifications add column if not exists ref text not null default '';

create table if not exists pz_guides (
  apartment_id text primary key references pz_apartments(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- (aggiornamento dic 2026) kit di biancheria in casa del cliente: controlli inventario e consegne
-- kind: inventario (pezzi contati in casa), consegna (pezzi portati), richiesta (consegna da fare: pezzi mancanti, entro "due")
create table if not exists pz_kit_events (
  id text primary key default gen_random_uuid()::text,
  apartment_id text not null references pz_apartments(id) on delete cascade,
  kind text not null,
  items jsonb not null default '{}'::jsonb,
  due date,
  status text not null default '',
  by_name text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);
alter table pz_kit_events add column if not exists items jsonb not null default '{}'::jsonb;
alter table pz_kit_events add column if not exists due date;
alter table pz_kit_events add column if not exists status text not null default '';
alter table pz_kit_events drop column if exists qty;
alter table pz_kit_events drop constraint if exists pz_kit_events_kind_check;
create index if not exists pz_kit_events_apt on pz_kit_events(apartment_id);

-- (aggiornamento dic 2026, CRM) registro modifiche: chi ha cambiato cosa, con il valore di prima per annullare
create table if not exists pz_audit (
  id text primary key default gen_random_uuid()::text,
  created_at timestamptz not null default now(),
  who text not null default '',
  who_role text not null default 'lavanderia',
  user_id text default auth.user_id(),
  entity text not null default '',
  entity_id text not null default '',
  label text not null default '',
  op text not null default '',
  before jsonb,
  after jsonb,
  undone boolean not null default false,
  seen boolean not null default false
);
create index if not exists pz_audit_created on pz_audit(created_at desc);

-- (aggiornamento dic 2026) tutorial già visto: una riga per account ({"host": "2026-12-16T…", "addetta": …})
create table if not exists pz_onboarding (
  user_id text primary key default auth.user_id(),
  seen jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists pz_requests (
  id text primary key default gen_random_uuid()::text,
  apartment_id text not null references pz_apartments(id) on delete cascade,
  type text not null,
  text text not null,
  status text not null default 'nuova',
  created_at timestamptz not null default now()
);

create table if not exists pz_company (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  next_number int not null default 1,
  year int not null default extract(year from now())::int
);
insert into pz_company (id, data) values (1, '{"denominazione":"Lavabnb di Yegor Horbach","regimeFiscale":"RF01"}')
on conflict (id) do nothing;

create table if not exists pz_invoices (
  id text primary key default gen_random_uuid()::text,
  numero text not null,
  anno int not null,
  progressivo int not null,
  data date not null default current_date,
  client_id text,
  buyer jsonb not null,
  seller jsonb not null,
  lines jsonb not null,
  imponibile numeric(12,2) not null,
  iva numeric(12,2) not null,
  totale numeric(12,2) not null,
  order_ids jsonb not null default '[]'::jsonb,
  cleaning_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (anno, progressivo)
);
-- (aggiornamento dic 2026) scadenza, pagamento, invio allo SdI, promemoria, cestino
alter table pz_invoices add column if not exists scadenza date;
alter table pz_invoices add column if not exists paid_at timestamptz;
alter table pz_invoices add column if not exists sdi_sent_at timestamptz;
alter table pz_invoices add column if not exists reminded_at timestamptz;
alter table pz_invoices add column if not exists deleted_at timestamptz;
-- il numero deve essere unico solo tra le fatture non eliminate (una fattura eliminata si può rifare con lo stesso numero)
alter table pz_invoices drop constraint if exists pz_invoices_anno_progressivo_key;
create unique index if not exists pz_invoices_num_live on pz_invoices (anno, progressivo) where deleted_at is null;

-- Il prezzo a pulizia e il cliente di un appartamento li cambia solo la lavanderia
create or replace function pz_protect_apartment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not pz_is_staff() then
    if tg_op = 'UPDATE' then
      new.price := old.price;
      new.client_id := old.client_id;
      new.pulizie_off := old.pulizie_off;
      new.guida_off := old.guida_off;
      -- le ore a forfait le decide la lavanderia
      -- ore a forfait e limiti dei video li decide la lavanderia
      new.info := (coalesce(new.info, '{}'::jsonb) - 'hoursFlat' - 'videoMax' - 'videoMaxMb')
        || jsonb_strip_nulls(jsonb_build_object('hoursFlat', old.info -> 'hoursFlat', 'videoMax', old.info -> 'videoMax', 'videoMaxMb', old.info -> 'videoMaxMb'));
    else
      new.info := coalesce(new.info, '{}'::jsonb) - 'hoursFlat' - 'videoMax' - 'videoMaxMb';
      new.price := 0;
      new.pulizie_off := false;
      new.guida_off := false;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists pz_protect_apartment on pz_apartments;
create trigger pz_protect_apartment before insert or update on pz_apartments
  for each row execute function pz_protect_apartment();

-- ---------- Funzioni chiamate dall'app ----------
-- Ruolo dell'utente: 'staff', 'addetta' oppure null
create or replace function pz_whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when pz_is_staff() then jsonb_build_object('role', 'staff')
    when pz_my_cleaner_id() is not null then jsonb_build_object('role', 'addetta', 'cleanerId', pz_my_cleaner_id())
    else jsonb_build_object('role', null)
  end;
$$;

-- L'addetta che si registra con la stessa email inserita dalla lavanderia viene collegata al suo profilo
create or replace function pz_claim_cleaner() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text;
  v_id text;
begin
  if auth.user_id() is null then
    return jsonb_build_object('ok', false, 'error', 'Non sei collegato');
  end if;
  v_email := lower(coalesce(auth.session() ->> 'email', ''));
  if v_email = '' then
    begin
      execute 'select lower(email) from neon_auth."user" where id::text = $1' into v_email using auth.user_id();
    exception when others then
      v_email := '';
    end;
  end if;
  if coalesce(v_email, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Email dell''account non trovata');
  end if;
  update pz_cleaners set user_id = auth.user_id()
   where lower(email) = v_email and (user_id is null or user_id = auth.user_id()) and archived_at is null
   returning id into v_id;
  if v_id is null then
    return jsonb_build_object('ok', false, 'error', 'Questa email non è abilitata come addetta: chiedi alla lavanderia');
  end if;
  return jsonb_build_object('ok', true, 'cleanerId', v_id);
end;
$$;

-- (aggiornamento dic 2026, inviti) Cliente creato dalla lavanderia: chi accede o si registra con la stessa email
-- viene collegato alla scheda già pronta (strutture, listino, ordini). Vale anche per le addette.
create or replace function pz_claim_account() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text;
  v_type text;
  v_client text;
  v_cleaner text;
begin
  if auth.user_id() is null then
    return jsonb_build_object('ok', false, 'error', 'Non sei collegato');
  end if;
  v_email := lower(coalesce(auth.session() ->> 'email', ''));
  if v_email = '' then
    begin
      execute 'select lower(email) from neon_auth."user" where id::text = $1' into v_email using auth.user_id();
    exception when others then
      v_email := '';
    end;
  end if;
  if coalesce(v_email, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'Email dell''account non trovata');
  end if;
  -- cliente invitato (user_id vuoto) con la stessa email; se l'account ha già un cliente non si fa nulla
  if not exists (select 1 from clients where user_id::text = auth.user_id()) then
    select id::text into v_client from clients where lower(email) = v_email and user_id is null order by id limit 1;
    if v_client is not null then
      select format_type(atttypid, atttypmod) into v_type from pg_attribute
       where attrelid = 'public.clients'::regclass and attname = 'user_id';
      begin
        execute format('update clients set user_id = $1::%s where id::text = $2', v_type) using auth.user_id(), v_client;
      exception when others then
        v_client := null;
      end;
    end if;
  end if;
  update pz_cleaners set user_id = auth.user_id()
   where lower(email) = v_email and user_id is null and archived_at is null
   returning id into v_cleaner;
  return jsonb_build_object('ok', true, 'clientId', v_client, 'cleanerId', v_cleaner);
end;
$$;

-- Numero progressivo della fattura (riparte da 1 a ogni nuovo anno)
create or replace function pz_next_invoice_number() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_year int := extract(year from now())::int;
  v_num int;
begin
  if not pz_is_staff() then
    raise exception 'Solo la lavanderia può creare fatture';
  end if;
  update pz_company
     set next_number = case when year = v_year then next_number + 1 else 2 end,
         year = v_year
   where id = 1
  returning next_number - 1 into v_num;
  return jsonb_build_object('numero', v_num, 'anno', v_year);
end;
$$;

-- Elimina una fattura (va nel cestino). Se era l'ultima emessa, il suo numero torna libero per rifarla.
create or replace function pz_delete_invoice(p_id text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v pz_invoices;
  v_freed boolean := false;
begin
  if not pz_is_staff() then raise exception 'Solo la lavanderia può eliminare fatture'; end if;
  select * into v from pz_invoices where id = p_id and deleted_at is null;
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'Fattura non trovata'); end if;
  if v.sdi_sent_at is not null then
    return jsonb_build_object('ok', false, 'error', 'Questa fattura è già stata inviata allo SdI: non si elimina, serve una nota di credito');
  end if;
  update pz_invoices set deleted_at = now() where id = p_id;
  update pz_company set next_number = next_number - 1
   where id = 1 and year = v.anno and next_number = v.progressivo + 1
  returning true into v_freed;
  return jsonb_build_object('ok', true, 'freed', coalesce(v_freed, false));
end;
$$;
-- Ripristina una fattura eliminata (se il suo numero non è stato riusato)
create or replace function pz_restore_invoice(p_id text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v pz_invoices;
begin
  if not pz_is_staff() then raise exception 'Solo la lavanderia può ripristinare fatture'; end if;
  select * into v from pz_invoices where id = p_id and deleted_at is not null;
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'Fattura non trovata nel cestino'); end if;
  if exists (select 1 from pz_invoices where anno = v.anno and progressivo = v.progressivo and deleted_at is null) then
    return jsonb_build_object('ok', false, 'error', 'Il numero ' || v.numero || ' è già stato usato da un''altra fattura');
  end if;
  update pz_invoices set deleted_at = null where id = p_id;
  update pz_company set next_number = greatest(next_number, v.progressivo + 1) where id = 1 and year = v.anno;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- Permessi (Row Level Security) ----------
do $$
declare t text;
begin
  foreach t in array array['pz_settings','pz_services','pz_cleaners','pz_apartments','pz_cleanings','pz_reviews',
    'pz_hour_adjustments','pz_payslips','pz_notifications','pz_guides','pz_requests','pz_company','pz_invoices','pz_kit_events','pz_audit','pz_onboarding']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;
grant execute on function pz_is_staff(), pz_my_client_ids(), pz_my_cleaner_id(), pz_my_cleaner_apartment_ids(),
  pz_my_apartment_ids(), pz_whoami(), pz_claim_cleaner(), pz_claim_account(), pz_next_invoice_number(),
  pz_delete_invoice(text), pz_restore_invoice(text) to authenticated;

-- (aggiornamento dic 2026, inviti) la lavanderia crea clienti senza account: l'account arriva quando si attivano
alter table clients alter column user_id drop not null;
-- (aggiornamento dic 2026) cestino: clienti, strutture e ordini eliminati restano 7 giorni e si possono ripristinare
alter table clients add column if not exists deleted_at timestamptz;
alter table client_addresses add column if not exists deleted_at timestamptz;
alter table orders add column if not exists deleted_at timestamptz;
-- (aggiornamento dic 2026) listino generale: prezzo base e note per ogni articolo
alter table catalog_items add column if not exists price numeric;
alter table catalog_items add column if not exists description text;
do $$
begin
  if exists (select 1 from pg_class where relname = 'clients' and relnamespace = 'public'::regnamespace and relrowsecurity) then
    execute 'drop policy if exists pz_clients_staff on clients';
    execute 'create policy pz_clients_staff on clients for all to authenticated using (pz_is_staff()) with check (pz_is_staff())';
  end if;
end $$;

-- Elimina e ricrea le regole, così il file si può rieseguire
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' and tablename like 'pz\_%' loop
    execute format('drop policy %I on %I', r.policyname, r.tablename);
  end loop;
end $$;

-- Impostazioni: tutti le leggono, solo la lavanderia le cambia
create policy pz_settings_read on pz_settings for select to authenticated using (true);
create policy pz_settings_write on pz_settings for update to authenticated using (pz_is_staff()) with check (pz_is_staff());

-- Servizi sbloccati: la lavanderia gestisce, il cliente legge i propri
create policy pz_services_read on pz_services for select to authenticated
  using (pz_is_staff() or client_id in (select pz_my_client_ids()));
create policy pz_services_write on pz_services for all to authenticated using (pz_is_staff()) with check (pz_is_staff());

-- Addette: tutti i collegati vedono i nomi (servono all'host); l'addetta modifica il proprio profilo (link mance)
create policy pz_cleaners_read on pz_cleaners for select to authenticated using (true);
create policy pz_cleaners_staff on pz_cleaners for all to authenticated using (pz_is_staff()) with check (pz_is_staff());
create policy pz_cleaners_self on pz_cleaners for update to authenticated
  using (id = pz_my_cleaner_id()) with check (id = pz_my_cleaner_id());
-- L'host che gestisce da sé le pulizie aggiunge, modifica e toglie le sue addette
create policy pz_cleaners_host on pz_cleaners for all to authenticated
  using (owner_client_id in (select pz_my_client_ids()))
  with check (owner_client_id in (select pz_my_client_ids())
    and exists (select 1 from pz_services sv where sv.client_id = owner_client_id and sv.mode = 'host'));

-- Appartamenti: lavanderia tutto, cliente i suoi, addetta legge quelli dove lavora
create policy pz_apartments_read on pz_apartments for select to authenticated
  using (pz_is_staff() or client_id in (select pz_my_client_ids()) or id in (select pz_my_cleaner_apartment_ids()));
create policy pz_apartments_write on pz_apartments for all to authenticated
  using (pz_is_staff() or client_id in (select pz_my_client_ids()))
  with check (pz_is_staff() or client_id in (select pz_my_client_ids()));

-- Pulizie
create policy pz_cleanings_read on pz_cleanings for select to authenticated
  using (pz_is_staff()
    or apartment_id in (select pz_my_apartment_ids())
    or cleaner_id = pz_my_cleaner_id()
    or helpers @> jsonb_build_array(jsonb_build_object('cleanerId', pz_my_cleaner_id())));
create policy pz_cleanings_insert on pz_cleanings for insert to authenticated
  with check (pz_is_staff() or apartment_id in (select pz_my_apartment_ids()));
create policy pz_cleanings_update on pz_cleanings for update to authenticated
  using (pz_is_staff()
    or apartment_id in (select pz_my_apartment_ids())
    or cleaner_id = pz_my_cleaner_id()
    or helpers @> jsonb_build_array(jsonb_build_object('cleanerId', pz_my_cleaner_id())))
  with check (true);
create policy pz_cleanings_delete on pz_cleanings for delete to authenticated
  using (pz_is_staff() or apartment_id in (select pz_my_apartment_ids()));

-- Valutazioni: l'host le scrive per sé, l'addetta legge le proprie, la lavanderia tutto
create policy pz_reviews_read on pz_reviews for select to authenticated
  using (pz_is_staff() or client_id in (select pz_my_client_ids()) or cleaner_id = pz_my_cleaner_id());
create policy pz_reviews_insert on pz_reviews for insert to authenticated
  with check (pz_is_staff() or client_id in (select pz_my_client_ids()));
create policy pz_reviews_staff on pz_reviews for update to authenticated using (pz_is_staff()) with check (pz_is_staff());

-- Ore e buste paga: solo lavanderia e addetta interessata
create policy pz_hours_read on pz_hour_adjustments for select to authenticated
  using (pz_is_staff() or cleaner_id = pz_my_cleaner_id());
create policy pz_hours_staff on pz_hour_adjustments for all to authenticated using (pz_is_staff()) with check (pz_is_staff());
create policy pz_payslips_read on pz_payslips for select to authenticated
  using (pz_is_staff() or cleaner_id = pz_my_cleaner_id());
create policy pz_payslips_staff on pz_payslips for all to authenticated using (pz_is_staff()) with check (pz_is_staff());

-- Notifiche: ognuno vede le proprie; chiunque collegato può crearne
create policy pz_notif_read on pz_notifications for select to authenticated
  using ((recipient = 'admin' and pz_is_staff())
    or recipient = 'cleaner:' || coalesce(pz_my_cleaner_id(), '-')
    or recipient in (select 'client:' || x from pz_my_client_ids() x));
create policy pz_notif_update on pz_notifications for update to authenticated
  using ((recipient = 'admin' and pz_is_staff())
    or recipient = 'cleaner:' || coalesce(pz_my_cleaner_id(), '-')
    or recipient in (select 'client:' || x from pz_my_client_ids() x))
  with check (true);
create policy pz_notif_insert on pz_notifications for insert to authenticated with check (true);

-- Guide e richieste degli ospiti: lavanderia e host proprietario
create policy pz_guides_all on pz_guides for all to authenticated
  using (pz_is_staff() or apartment_id in (select pz_my_apartment_ids()))
  with check (pz_is_staff() or apartment_id in (select pz_my_apartment_ids()));
create policy pz_requests_all on pz_requests for all to authenticated
  using (pz_is_staff() or apartment_id in (select pz_my_apartment_ids()))
  with check (pz_is_staff() or apartment_id in (select pz_my_apartment_ids()));

-- Kit in casa: lavanderia tutto; host e addette leggono e registrano i controlli dei propri appartamenti
create policy pz_kit_read on pz_kit_events for select to authenticated
  using (pz_is_staff() or apartment_id in (select pz_my_apartment_ids()) or apartment_id in (select pz_my_cleaner_apartment_ids()));
create policy pz_kit_insert on pz_kit_events for insert to authenticated
  with check (pz_is_staff()
    or (kind in ('inventario', 'richiesta') and (apartment_id in (select pz_my_apartment_ids()) or apartment_id in (select pz_my_cleaner_apartment_ids()))));
-- un inventario nuovo sostituisce la richiesta aperta (la segna annullata)
create policy pz_kit_update on pz_kit_events for update to authenticated
  using (kind = 'richiesta' and (apartment_id in (select pz_my_apartment_ids()) or apartment_id in (select pz_my_cleaner_apartment_ids())))
  with check (kind = 'richiesta' and status in ('aperta', 'annullata'));
create policy pz_kit_staff on pz_kit_events for all to authenticated using (pz_is_staff()) with check (pz_is_staff());

-- Registro modifiche: chiunque collegato scrive le proprie modifiche, solo la lavanderia lo legge e lo aggiorna
create policy pz_audit_insert on pz_audit for insert to authenticated with check (user_id = auth.user_id());
create policy pz_audit_staff on pz_audit for all to authenticated using (pz_is_staff()) with check (pz_is_staff());

-- Tutorial: ognuno legge e scrive solo il proprio
create policy pz_onboarding_self on pz_onboarding for all to authenticated using (user_id = auth.user_id()) with check (user_id = auth.user_id());

-- Dati aziendali e fatture: solo la lavanderia
create policy pz_company_staff on pz_company for all to authenticated using (pz_is_staff()) with check (pz_is_staff());
create policy pz_invoices_staff on pz_invoices for all to authenticated using (pz_is_staff()) with check (pz_is_staff());
