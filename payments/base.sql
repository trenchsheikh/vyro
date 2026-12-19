create table vyro_private.paid_lobbies(
 id uuid primary key default gen_random_uuid(),
 capacity smallint not null check(capacity in (6,10,12)),
 kind text not null check(kind in ('chess','four','pairs','three')),
 locked_at timestamptz
);
create table vyro_private.paid_receipts(
 tx text primary key check(tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'),
 lobby uuid not null references vyro_private.paid_lobbies(id),
 person uuid not null,
 payer text not null check(payer ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
 asset text not null check(asset in ('SOL','USDC')),
 units bigint not null check(units>0 and (asset='SOL' or units=10000000)),
 status text not null check(status in ('entered','refund_pending','refunded')),
 received_at timestamptz not null default now(),
 refund_tx text unique,
 check((status='refunded')=(refund_tx is not null))
);
create unique index paid_player_seat on vyro_private.paid_receipts(lobby,person) where status='entered';
create unique index paid_wallet_seat on vyro_private.paid_receipts(lobby,payer) where status='entered';
alter table vyro_private.paid_lobbies enable row level security;
alter table vyro_private.paid_receipts enable row level security;
revoke all on vyro_private.paid_lobbies,vyro_private.paid_receipts from public,anon,authenticated;
-- Private accounting only. Caller must independently validate a finalised deposit,
-- exact quote, payer, eligibility, escrow, lobby and account binding before recording.
create function vyro_private.record_paid_seat(lid uuid,uid uuid,receipt text,wallet text,currency text,amount bigint)
returns text language plpgsql security invoker set search_path=vyro_private,pg_catalog as $$
declare room paid_lobbies; state text; prior paid_receipts;
begin
 select * into strict room from paid_lobbies where id=lid for update;
 select * into prior from paid_receipts where tx=receipt;
 if found then
  if (prior.lobby,prior.person,prior.payer,prior.asset,prior.units) is distinct from (lid,uid,wallet,currency,amount) then raise exception 'Receipt conflict';end if;
  return prior.status;
 end if;
 state:='entered';
 if room.locked_at is not null or exists(select 1 from paid_receipts where lobby=lid and status='entered' and (person=uid or payer=wallet)) then state:='refund_pending';end if;
 insert into paid_receipts(tx,lobby,person,payer,asset,units,status) values(receipt,lid,uid,wallet,currency,amount,state);
 if state='entered' and (select count(*) from paid_receipts where lobby=lid and status='entered')=room.capacity then
  update paid_lobbies set locked_at=clock_timestamp() where id=lid;
 end if;
 return state;
end $$;
create function vyro_private.cancel_paid_seat(lid uuid,uid uuid,receipt text)
returns text language plpgsql security invoker set search_path=vyro_private,pg_catalog as $$
declare room paid_lobbies; state text;
begin
 select * into strict room from paid_lobbies where id=lid for update;
 select status into strict state from paid_receipts where tx=receipt and lobby=lid and person=uid for update;
 if state<>'entered' then return state;end if;
 if room.locked_at is not null then return 'locked';end if;
 update paid_receipts set status='refund_pending' where tx=receipt;
 return 'refund_pending';
end $$;
revoke all on function vyro_private.record_paid_seat(uuid,uuid,text,text,text,bigint),vyro_private.cancel_paid_seat(uuid,uuid,text) from public,anon,authenticated;