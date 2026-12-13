-- =============================================================================
-- RAGNAROK – THE LAST STAND | Realistic Tournament Sample Seed Data
-- Requires supabase/setup.sql (with is_test columns) to be executed first.
-- Every inserted row sets is_test = true so supabase/clear-seed.sql removes
-- it cleanly without affecting real registrations.
-- =============================================================================

begin;

-- Clear any previous test seed rows first so this script is safely re-runnable
delete from public.matches where is_test = true;
delete from public.payments where is_test = true;
delete from public.players where is_test = true;
delete from public.squads where is_test = true;
delete from public.announcements where is_test = true;

-- -----------------------------------------------------------------------------
-- 1. 24 SQUADS (18 confirmed, 4 pending_payment, 1 cancelled, 1 disqualified)
-- -----------------------------------------------------------------------------
insert into public.squads (
  id, squad_code, squad_name, captain_name, captain_phone, captain_email,
  captain_whatsapp, status, admin_notes, is_test, created_at
) values
  ('10000000-0000-4000-8000-000000000001', 'RGN-VNG01', 'Team Vanguard',        'Karthik Raja',    '9000000001', 'captain1@example.com',  '9000000001', 'confirmed',       'Seed test squad', true, now() - interval '6 days'),
  ('10000000-0000-4000-8000-000000000002', 'RGN-CHN02', 'Chennai Phantoms',     'Arjun Kumar',     '9000000002', 'captain2@example.com',  '9000000002', 'confirmed',       'Seed test squad', true, now() - interval '6 days'),
  ('10000000-0000-4000-8000-000000000003', 'RGN-KNG03', 'Kongu Strikers',       'Praveen M',       '9000000003', 'captain3@example.com',  '9000000003', 'confirmed',       'Seed test squad', true, now() - interval '5 days'),
  ('10000000-0000-4000-8000-000000000004', 'RGN-ERD04', 'Erode Elites',         'Dinesh Babu',     '9000000004', 'captain4@example.com',  '9000000004', 'confirmed',       'Seed test squad', true, now() - interval '5 days'),
  ('10000000-0000-4000-8000-000000000005', 'RGN-SHW05', 'Shadow Wolves',        'Vikram Singh',    '9000000005', 'captain5@example.com',  '9000000005', 'confirmed',       'Seed test squad', true, now() - interval '5 days'),
  ('10000000-0000-4000-8000-000000000006', 'RGN-CBE06', 'Kovai Predators',      'Sathish Nair',    '9000000006', 'captain6@example.com',  '9000000006', 'confirmed',       'Seed test squad', true, now() - interval '4 days'),
  ('10000000-0000-4000-8000-000000000007', 'RGN-MDU07', 'Madurai Titans',       'Vigneshwaran S',  '9000000007', 'captain7@example.com',  '9000000007', 'confirmed',       'Seed test squad', true, now() - interval '4 days'),
  ('10000000-0000-4000-8000-000000000008', 'RGN-BLR08', 'Bengaluru Blaze',      'Rohan Gowda',     '9000000008', 'captain8@example.com',  '9000000008', 'confirmed',       'Seed test squad', true, now() - interval '4 days'),
  ('10000000-0000-4000-8000-000000000009', 'RGN-HYD09', 'Deccan Reapers',       'Sai Kiran',       '9000000009', 'captain9@example.com',  '9000000009', 'confirmed',       'Seed test squad', true, now() - interval '3 days'),
  ('10000000-0000-4000-8000-000000000010', 'RGN-MUM10', 'Mumbai Mavericks',     'Aditya Patil',    '9000000010', 'captain10@example.com', '9000000010', 'confirmed',       'Seed test squad', true, now() - interval '3 days'),
  ('10000000-0000-4000-8000-000000000011', 'RGN-KOC11', 'Kochi Kraken',         'Nikhil Thomas',   '9000000011', 'captain11@example.com', '9000000011', 'confirmed',       'Seed test squad', true, now() - interval '3 days'),
  ('10000000-0000-4000-8000-000000000012', 'RGN-SLM12', 'Salem Spartans',       'Manoj Kumar',     '9000000012', 'captain12@example.com', '9000000012', 'confirmed',       'Seed test squad', true, now() - interval '2 days'),
  ('10000000-0000-4000-8000-000000000013', 'RGN-TRI13', 'Trichy Thunder',       'Harish Balaji',   '9000000013', 'captain13@example.com', '9000000013', 'confirmed',       'Seed test squad', true, now() - interval '2 days'),
  ('10000000-0000-4000-8000-000000000014', 'RGN-VLR14', 'Vellore Valkyries',    'Deepak Raj',      '9000000014', 'captain14@example.com', '9000000014', 'confirmed',       'Seed test squad', true, now() - interval '2 days'),
  ('10000000-0000-4000-8000-000000000015', 'RGN-PUN15', 'Pune Frostbite',       'Omkar Joshi',     '9000000015', 'captain15@example.com', '9000000015', 'confirmed',       'Seed test squad', true, now() - interval '1 day'),
  ('10000000-0000-4000-8000-000000000016', 'RGN-DEL16', 'Delhi Berserkers',     'Kabir Sharma',    '9000000016', 'captain16@example.com', '9000000016', 'confirmed',       'Seed test squad', true, now() - interval '1 day'),
  ('10000000-0000-4000-8000-000000000017', 'RGN-TJR17', 'Tanjore Fenrir',       'Surya Prakash',   '9000000017', 'captain17@example.com', '9000000017', 'confirmed',       'Seed test squad', true, now() - interval '1 day'),
  ('10000000-0000-4000-8000-000000000018', 'RGN-POL18', 'Pollachi Ronin',       'Naveen Kumar',    '9000000018', 'captain18@example.com', '9000000018', 'confirmed',       'Seed test squad', true, now() - interval '12 hours'),
  ('10000000-0000-4000-8000-000000000019', 'RGN-PND19', 'Tiruppur Fury',        'Ashwin K',        '9000000019', 'captain19@example.com', '9000000019', 'pending_payment', 'Awaiting UPI UTR verification', true, now() - interval '8 hours'),
  ('10000000-0000-4000-8000-000000000020', 'RGN-PND20', 'Hosur Hunters',        'Yashwanth R',     '9000000020', 'captain20@example.com', '9000000020', 'pending_payment', 'Awaiting UPI UTR submission', true, now() - interval '6 hours'),
  ('10000000-0000-4000-8000-000000000021', 'RGN-PND21', 'Nagercoil Ninjas',     'Jebin Samuel',    '9000000021', 'captain21@example.com', '9000000021', 'pending_payment', 'UTR submitted — verify against bank statement', true, now() - interval '4 hours'),
  ('10000000-0000-4000-8000-000000000022', 'RGN-PND22', 'Karur Knights',        'Santhosh V',      '9000000022', 'captain22@example.com', '9000000022', 'pending_payment', 'Draft created', true, now() - interval '2 hours'),
  ('10000000-0000-4000-8000-000000000023', 'RGN-CNC23', 'Ooty Outlaws',         'Gokul Krishnan',  '9000000023', 'captain23@example.com', '9000000023', 'cancelled',       'Captain requested withdrawal', true, now() - interval '3 days'),
  ('10000000-0000-4000-8000-000000000024', 'RGN-DSQ24', 'Dindigul Dragoons',    'Bala Murugan',    '9000000024', 'captain24@example.com', '9000000024', 'disqualified',    'Emulator detected in screening', true, now() - interval '2 days');

-- -----------------------------------------------------------------------------
-- 2. PLAYERS (4 starters + optional substitute per squad, 900000xxxx fake mobiles)
-- -----------------------------------------------------------------------------
insert into public.players (squad_id, player_name, player_phone, player_email, role, verified, is_test)
select
  s.id,
  case gs.slot
    when 1 then s.captain_name
    when 2 then split_part(s.squad_name, ' ', 1) || ' Player 2'
    when 3 then split_part(s.squad_name, ' ', 1) || ' Player 3'
    when 4 then split_part(s.squad_name, ' ', 1) || ' Player 4'
    else split_part(s.squad_name, ' ', 1) || ' Substitute'
  end as player_name,
  (9000001000 + (right(s.id::text, 2)::integer * 10) + gs.slot)::text as player_phone,
  'player' || right(s.id::text, 2) || '.' || gs.slot::text || '@example.com' as player_email,
  case when gs.slot = 5 then 'substitute' else 'player' end as role,
  case when s.status = 'confirmed' then true else false end as verified,
  true as is_test
from public.squads s
cross join lateral generate_series(
  1,
  case when (right(s.id::text, 2)::integer % 2 = 1) then 5 else 4 end
) as gs(slot)
where s.is_test = true;

-- Mark two pending squads under manual UPI review so admin Payments tab has pending UTR rows
update public.squads
set
  manual_payment_status = 'under_review',
  manual_payment_claimed_at = now() - interval '3 hours',
  expires_at = now() + interval '30 days'
where id in (
  '10000000-0000-4000-8000-000000000019',
  '10000000-0000-4000-8000-000000000021'
);

-- -----------------------------------------------------------------------------
-- 3. PAYMENTS (UPI QR paid entries for 18 confirmed + submitted UTRs for 2 pending)
-- -----------------------------------------------------------------------------
insert into public.payments (
  squad_id, payment_method, utr, payer_note, amount, amount_received, status,
  submitted_at, verified_at, confirmed_by, confirmed_at, is_test, created_at
)
select
  s.id,
  'upi_qr',
  '4123456789' || lpad(right(s.id::text, 2), 2, '0'),
  s.captain_name,
  14900,
  case when s.status = 'confirmed' then 149 else null end,
  case when s.status = 'confirmed' then 'paid' else 'submitted' end,
  s.created_at + interval '2 minutes',
  case when s.status = 'confirmed' then s.created_at + interval '10 minutes' else null end,
  case when s.status = 'confirmed' then 'admin@velomvisuals.com' else null end,
  case when s.status = 'confirmed' then s.created_at + interval '10 minutes' else null end,
  true,
  s.created_at
from public.squads s
where s.is_test = true
  and (
    s.status = 'confirmed'
    or s.id in ('10000000-0000-4000-8000-000000000019', '10000000-0000-4000-8000-000000000021')
  );

-- -----------------------------------------------------------------------------
-- 4. 16-SQUAD KNOCKOUT BRACKET (R16 + QF completed, SF scheduled, Final pending)
-- -----------------------------------------------------------------------------

-- ROUND OF 16 (8 completed matches)
insert into public.matches (
  id, round, match_order, status, squad_a, squad_b, winner,
  squad_a_kills, squad_b_kills, scheduled_at, room_id, room_password, is_test
) values
  ('20000000-0000-4000-8000-000000000101', 'ROUND OF 16', 1, 'completed',
   '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000016',
   '10000000-0000-4000-8000-000000000001', 16, 8,  now() - interval '1 day', 'RGN101', 'FROST1', true),
  ('20000000-0000-4000-8000-000000000102', 'ROUND OF 16', 2, 'completed',
   '10000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000009',
   '10000000-0000-4000-8000-000000000008', 14, 11, now() - interval '1 day', 'RGN102', 'FROST2', true),
  ('20000000-0000-4000-8000-000000000103', 'ROUND OF 16', 3, 'completed',
   '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000014',
   '10000000-0000-4000-8000-000000000003', 18, 7,  now() - interval '1 day', 'RGN103', 'FROST3', true),
  ('20000000-0000-4000-8000-000000000104', 'ROUND OF 16', 4, 'completed',
   '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000013',
   '10000000-0000-4000-8000-000000000004', 15, 10, now() - interval '1 day', 'RGN104', 'FROST4', true),
  ('20000000-0000-4000-8000-000000000105', 'ROUND OF 16', 5, 'completed',
   '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000015',
   '10000000-0000-4000-8000-000000000002', 19, 9,  now() - interval '22 hours', 'RGN105', 'FROST5', true),
  ('20000000-0000-4000-8000-000000000106', 'ROUND OF 16', 6, 'completed',
   '10000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000010',
   '10000000-0000-4000-8000-000000000007', 13, 12, now() - interval '22 hours', 'RGN106', 'FROST6', true),
  ('20000000-0000-4000-8000-000000000107', 'ROUND OF 16', 7, 'completed',
   '10000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000012',
   '10000000-0000-4000-8000-000000000005', 17, 6,  now() - interval '20 hours', 'RGN107', 'FROST7', true),
  ('20000000-0000-4000-8000-000000000108', 'ROUND OF 16', 8, 'completed',
   '10000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000011',
   '10000000-0000-4000-8000-000000000006', 15, 9,  now() - interval '20 hours', 'RGN108', 'FROST8', true);

-- QUARTERFINALS (4 completed matches)
insert into public.matches (
  id, round, match_order, status, squad_a, squad_b, winner,
  squad_a_kills, squad_b_kills, scheduled_at, room_id, room_password, is_test
) values
  ('20000000-0000-4000-8000-000000000201', 'QUARTERFINALS', 1, 'completed',
   '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000008',
   '10000000-0000-4000-8000-000000000001', 15, 11, now() - interval '14 hours', 'RGN201', 'EMBER1', true),
  ('20000000-0000-4000-8000-000000000202', 'QUARTERFINALS', 2, 'completed',
   '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004',
   '10000000-0000-4000-8000-000000000003', 16, 13, now() - interval '14 hours', 'RGN202', 'EMBER2', true),
  ('20000000-0000-4000-8000-000000000203', 'QUARTERFINALS', 3, 'completed',
   '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000007',
   '10000000-0000-4000-8000-000000000002', 17, 10, now() - interval '12 hours', 'RGN203', 'EMBER3', true),
  ('20000000-0000-4000-8000-000000000204', 'QUARTERFINALS', 4, 'completed',
   '10000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000006',
   '10000000-0000-4000-8000-000000000005', 14, 12, now() - interval '12 hours', 'RGN204', 'EMBER4', true);

-- SEMIFINALS (2 scheduled matches)
insert into public.matches (
  id, round, match_order, status, squad_a, squad_b, winner,
  squad_a_kills, squad_b_kills, scheduled_at, room_id, room_password, is_test
) values
  ('20000000-0000-4000-8000-000000000301', 'SEMIFINALS', 1, 'scheduled',
   '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003',
   null, 0, 0, now() + interval '2 hours', 'RGN301', 'VALHAL1', true),
  ('20000000-0000-4000-8000-000000000302', 'SEMIFINALS', 2, 'scheduled',
   '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000005',
   null, 0, 0, now() + interval '3 hours', 'RGN302', 'VALHAL2', true);

-- GRAND FINAL (1 pending match)
insert into public.matches (
  id, round, match_order, status, squad_a, squad_b, winner,
  squad_a_kills, squad_b_kills, scheduled_at, room_id, room_password, is_test
) values
  ('20000000-0000-4000-8000-000000000401', 'GRAND FINAL', 1, 'scheduled',
   null, null, null, 0, 0, now() + interval '5 hours', null, null, true);

-- -----------------------------------------------------------------------------
-- 5. 5 ANNOUNCEMENTS
-- -----------------------------------------------------------------------------
insert into public.announcements (title, body, tag, pinned, is_test, created_at) values
  ('RAGNAROK REGISTRATIONS OPEN — ₹8,000 PRIZE POOL',
   'Squad registrations are live at ₹149 per squad until 18 December 2026, 23:59 IST. Enter your squad and player contact details during registration to lock your slot.',
   'INFO', true, true, now() - interval '4 days'),
  ('RULES UPDATE: MOBILE ONLY & POV RECORDING',
   'PC emulators, triggers, and panel configs are strictly banned. Semifinal and Final squads must keep full POV screen recordings ready for referee inspection.',
   'URGENT', true, true, now() - interval '2 days'),
  ('KNOCKOUT MATCH SCHEDULE RELEASED',
   'Round of 16 and Quarterfinals results are locked on the Leaderboard. Semifinal 1 (Team Vanguard vs Kongu Strikers) and Semifinal 2 (Chennai Phantoms vs Shadow Wolves) kick off today!',
   'MATCH', false, true, now() - interval '6 hours'),
  ('ROOM ID & PASSWORD TIMING PROTOCOL',
   'Custom Room credentials unlock inside the Captain Vault on /live 15 minutes before your scheduled match. Verify with your Squad Code + Captain Phone or Email.',
   'INFO', false, true, now() - interval '3 hours'),
  ('OFFICIAL YOUTUBE LIVE STREAM LINK',
   'Grand Finals and Semifinals will be streamed live with live commentary on the Velom Visuals YouTube channel. Head to /live to watch!',
   'RESULT', false, true, now() - interval '1 hour');

commit;
