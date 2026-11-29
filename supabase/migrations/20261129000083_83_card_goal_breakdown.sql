-- =====================================================================
-- Sorrel 83: where a card stands -- the debt goal's breakdown
--
-- docs/Goals-and-Import.md, Part B, as overridden by "Rulings after
-- Phase 1" (2026-11-28), Part B: the starting balance stays recorded
-- once (70); no start-date rule; no anchor history.
--
-- 1. categories.role: null, 'interest' or 'fees'. Expense categories
--    only -- a CHECK on the row, as category_type itself is enforced.
--    Existing users' categories are NOT changed: nothing here writes a
--    role onto an existing row. New users (seed_default_categories(),
--    called only by handle_new_user()) get "Interest charges" (role
--    'interest') and the existing default "Service Charges/Fees" seeded
--    with role 'fees'.
--
-- 2. v_card_goal_lines: THE classifier. One row per transaction that
--    moves a followed card's balance after the link:
--      - the rows v_account_balances counts (counts_in_balance, as of
--        current_date -- the user's today inside a request), and
--      - "after the link": dated after the link day, or on the link day
--        and created after linked_at. The link day is linked_at in the
--        user's zone (user_day), named explicitly as 70 does.
--    Each is one line:
--      payments   Income, with a transfer group
--      credits    Income, no transfer group
--      advances   Expense, with a transfer group (cash advance, balance
--                 transfer)
--      interest   Expense, category role 'interest'
--      fees       Expense, category role 'fees'
--      charges    every other Expense (no role, or no category)
--
-- 3. v_card_goal_breakdown: per followed goal, each line's sum, the
--    starting balance (70's, recorded once), what the card owes now
--    (v_account_balances, as v_goal_progress reads it) and the remainder,
--    which is defined so that
--      started_at - payments + charges + interest + fees + advances
--        - credits + remainder = owes_now
--    exactly, and added_since_start (owes_now above started_at, else 0)
--    for "New charges have added $310 since Oct 1". The remainder is
--    "earlier entries and balance updates":
--    an edit or a back-dated row before the link, or a new balance set
--    after it. Shown, never hidden. TypeScript only displays it.
--
-- 4. card_goal_line_transactions(goal, line): the transactions behind
--    one line, as transactions rows, so the list's own filters, order,
--    paging and transfer pairing apply on top. It reads
--    v_card_goal_lines, so a line and its list are one definition.
--
-- v_goal_progress is NOT changed: the meter, owed and completion of
-- every existing goal stay exactly as they are.
--
-- Views carry migration 57's grant block and security_invoker. Run
-- docs/view-acl-check.sql after the push.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. categories.role
-- ---------------------------------------------------------------------
alter table public.categories
  add column role text,
  add constraint categories_role_check check (role in ('interest', 'fees')),
  add constraint categories_role_expense_only check (role is null or category_type = 'Expense');

comment on column public.categories.role is
  'What an expense category is used for on a card: ''interest'' or ''fees'', else null (migration 83). Expense only (categories_role_expense_only). Read by v_card_goal_lines to show interest and fees apart from new charges. Set by the person in category settings; new users'' "Interest charges" and "Service Charges/Fees" are seeded with it. Never inferred from a name.';

-- 57's block for a function: closed to public and anon, as before.
create or replace function public.seed_default_categories(p_userid uuid) returns void
    language plpgsql security definer
    set search_path to ''
    as $$
begin
  insert into public.category_groups (userid, name, sort_order)
  select p_userid, v.name, v.sort_order
    from (values
      ('Income',0),
      ('Housing',1),
      ('Food & Dining',2),
      ('Transportation',3),
      ('Bills & Utilities',4),
      ('Shopping',5),
      ('Health & Personal',6),
      ('Entertainment',7),
      ('Financial',8),
      ('Business',9),
      ('Other',10)
    ) as v(name, sort_order)
   where not exists (
     select 1 from public.category_groups cg
      where cg.userid = p_userid and cg.name = v.name
   );

  insert into public.categories (userid, groupid, category_name, category_type, color, is_active, role)
  select p_userid, g.id, v.category_name, v.category_type, v.color, v.is_active, v.role
    from (values
      ('Income','Consulting','Income','#3987e5',true,null),
      ('Income','Deposits','Income','#3987e5',true,null),
      ('Income','Dividends Received','Income','#3987e5',true,null),
      ('Income','Dividends Received (tax-advantaged)','Income','#3987e5',true,null),
      ('Income','Interest','Income','#3987e5',true,null),
      ('Income','Investment Income','Income','#3987e5',true,null),
      ('Income','Other Income','Income','#3987e5',true,null),
      ('Income','Paychecks/Salary','Income','#3987e5',true,null),
      ('Income','Refunds & Reimbursements','Income','#3987e5',true,null),
      ('Income','Retirement Income','Income','#3987e5',true,null),
      ('Income','Rewards','Income','#3987e5',true,null),
      ('Income','Sales','Income','#3987e5',true,null),
      ('Income','Services','Income','#3987e5',true,null),
      ('Housing','Rent','Expense','#d95926',true,null),
      ('Housing','Mortgages','Expense','#d95926',true,null),
      ('Housing','Home Improvement','Expense','#d95926',true,null),
      ('Housing','Home Maintenance','Expense','#d95926',true,null),
      ('Housing','Insurance','Expense','#d95926',true,null),
      ('Food & Dining','Groceries','Expense','#199e70',true,null),
      ('Food & Dining','Restaurants','Expense','#199e70',true,null),
      ('Transportation','Automotive','Expense','#c98500',true,null),
      ('Transportation','Gasoline/Fuel','Expense','#c98500',true,null),
      ('Transportation','Parking & Tolls','Expense','#c98500',true,null),
      ('Transportation','Public Transportation','Expense','#c98500',true,null),
      ('Transportation','Travel','Expense','#c98500',true,null),
      ('Bills & Utilities','Utilities','Expense','#d55181',true,null),
      ('Bills & Utilities','Telephone','Expense','#d55181',true,null),
      ('Bills & Utilities','Cable/Satellite','Expense','#d55181',true,null),
      ('Bills & Utilities','Online Services','Expense','#d55181',true,null),
      ('Bills & Utilities','Other Bills','Expense','#d55181',true,null),
      ('Shopping','Clothing/Shoes','Expense','#008300',true,null),
      ('Shopping','Electronics','Expense','#008300',true,null),
      ('Shopping','General Merchandise','Expense','#008300',true,null),
      ('Shopping','Gifts','Expense','#008300',true,null),
      ('Shopping','Hobbies','Expense','#008300',true,null),
      ('Health & Personal','Healthcare/Medical','Expense','#9085e9',true,null),
      ('Health & Personal','Personal Care','Expense','#9085e9',true,null),
      ('Health & Personal','Child/Dependent','Expense','#9085e9',true,null),
      ('Health & Personal','Pets/Pet Care','Expense','#9085e9',true,null),
      ('Health & Personal','Education','Expense','#9085e9',true,null),
      ('Entertainment','Entertainment','Expense','#c98500',true,null),
      ('Entertainment','Dues & Subscriptions','Expense','#c98500',true,null),
      ('Financial','Loans','Expense','#3987e5',true,null),
      ('Financial','Taxes','Expense','#3987e5',true,null),
      ('Financial','Service Charges/Fees','Expense','#3987e5',true,'fees'),
      ('Financial','Interest charges','Expense','#3987e5',true,'interest'),
      ('Financial','Charitable Giving','Expense','#3987e5',true,null),
      ('Financial','Advisory Fee','Expense','#3987e5',true,null),
      ('Financial','Checks','Expense','#3987e5',true,null),
      ('Financial','ATM/Cash','Expense','#3987e5',true,null),
      ('Business','Advertising','Expense','#d95926',false,null),
      ('Business','Business Miscellaneous','Expense','#d95926',false,null),
      ('Business','Office Maintenance','Expense','#d95926',false,null),
      ('Business','Office Supplies','Expense','#d95926',false,null),
      ('Business','Postage & Shipping','Expense','#d95926',false,null),
      ('Business','Printing','Expense','#d95926',false,null),
      ('Business','Wages Paid','Expense','#d95926',false,null),
      ('Other','Other Expenses','Expense','#199e70',true,null)
    ) as v(group_name, category_name, category_type, color, is_active, role)
    join public.category_groups g on g.userid = p_userid and g.name = v.group_name
   where not exists (
     select 1 from public.categories c
      where c.userid = p_userid
        and c.category_name = v.category_name
        and c.category_type = v.category_type
   );
end;
$$;

comment on function public.seed_default_categories(uuid) is
  'Idempotently tops up a user''s category_groups/categories to the full 11-group/58-category set. Matches existing rows by (category_name, category_type); never updates, moves, or reactivates one -- so a role is only ever written on a row it creates. "Interest charges" (role interest) and "Service Charges/Fees" (role fees) carry a role (migration 83). Called only by handle_new_user(). Seeds no category on red (slot 8).';

revoke all on function public.seed_default_categories(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. v_card_goal_lines: THE classifier
-- ---------------------------------------------------------------------
create view public.v_card_goal_lines with (security_invoker = true) as
select g.id            as goal_id,
       g.userid,
       t.id            as transaction_id,
       t.transaction_date,
       t.transaction_type,
       t.amount,
       case
         when t.transaction_type = 'Income' and t.transfer_group_id is not null then 'payments'
         when t.transaction_type = 'Income'                                     then 'credits'
         when t.transfer_group_id is not null                                   then 'advances'
         when c.role = 'interest'                                               then 'interest'
         when c.role = 'fees'                                                   then 'fees'
         else 'charges'
       end             as line
  from public.goals g
  join public.accounts a on a.id = g.accountid
 cross join lateral (select public.user_day(g.userid, g.linked_at) as link_day) d
  join public.transactions t on t.accountid = a.id
  left join public.categories c on c.id = t.categoryid
 where g.tracking_method = 'LinkedAccount'
   and public.counts_in_balance(t.transaction_date, t.created_at,
                                a.opening_date, a.opening_set_at,
                                t.counts_despite_anchor, t.anchor_answer_set_at,
                                current_date)
   and (t.transaction_date > d.link_day
        or (t.transaction_date = d.link_day and t.created_at > g.linked_at));

comment on view public.v_card_goal_lines is
  'Per goal following a card: each transaction that counts in the card''s balance (counts_in_balance, as v_account_balances) and came after the link (dated after the link day, or on it and created after linked_at), with its breakdown line: payments (Income, transfer), credits (Income, no transfer), advances (Expense, transfer), interest / fees (Expense, category role), charges (any other Expense). THE classifier: v_card_goal_breakdown sums it and card_goal_line_transactions() lists it (migration 83).';

revoke all on table public.v_card_goal_lines from public, anon, authenticated, service_role;
grant select, references, trigger, truncate, maintain on table public.v_card_goal_lines to authenticated;
grant references, trigger, truncate, maintain on table public.v_card_goal_lines to service_role;

-- ---------------------------------------------------------------------
-- 3. v_card_goal_breakdown
-- ---------------------------------------------------------------------
create view public.v_card_goal_breakdown with (security_invoker = true) as
select g.id                                   as goal_id,
       g.userid,
       g.accountid,
       g.linked_at,
       public.user_day(g.userid, g.linked_at) as link_day,
       g.starting_balance                     as started_at,
       s.payments,
       s.charges,
       s.interest,
       s.fees,
       s.advances,
       s.credits,
       o.owes_now,
       o.owes_now - (g.starting_balance - s.payments + s.charges + s.interest
                     + s.fees + s.advances - s.credits) as remainder,
       exists (select 1 from public.categories c
                where c.userid = g.userid and c.is_active and c.role = 'interest') as has_interest_category,
       exists (select 1 from public.categories c
                where c.userid = g.userid and c.is_active and c.role = 'fees')     as has_fees_category,
       greatest(o.owes_now - g.starting_balance, 0::numeric)                     as added_since_start
  from public.goals g
  left join public.v_account_balances b on b.account_id = g.accountid
 cross join lateral (select -coalesce(b.balance, 0::numeric) as owes_now) o
 cross join lateral (
   select coalesce(sum(l.amount) filter (where l.line = 'payments'), 0::numeric) as payments,
          coalesce(sum(l.amount) filter (where l.line = 'charges'),  0::numeric) as charges,
          coalesce(sum(l.amount) filter (where l.line = 'interest'), 0::numeric) as interest,
          coalesce(sum(l.amount) filter (where l.line = 'fees'),     0::numeric) as fees,
          coalesce(sum(l.amount) filter (where l.line = 'advances'), 0::numeric) as advances,
          coalesce(sum(l.amount) filter (where l.line = 'credits'),  0::numeric) as credits
     from public.v_card_goal_lines l
    where l.goal_id = g.id
 ) s
 where g.tracking_method = 'LinkedAccount';

comment on view public.v_card_goal_breakdown is
  'Per goal following a card, "where it stands" since the link: started_at (goals.starting_balance, recorded once), each line of v_card_goal_lines summed (positive amounts), owes_now (-v_account_balances.balance, as v_goal_progress) and remainder -- earlier entries and balance updates -- so that started_at - payments + charges + interest + fees + advances - credits + remainder = owes_now exactly. has_*_category: an active category carries that role. added_since_start: how far the card is above where it started, else 0. Migration 83.';

revoke all on table public.v_card_goal_breakdown from public, anon, authenticated, service_role;
grant select, references, trigger, truncate, maintain on table public.v_card_goal_breakdown to authenticated;
grant references, trigger, truncate, maintain on table public.v_card_goal_breakdown to service_role;

-- ---------------------------------------------------------------------
-- 4. The rows behind one line
-- ---------------------------------------------------------------------
create function public.card_goal_line_transactions(p_goal_id uuid, p_line text)
returns setof public.transactions
language sql
stable
security invoker
set search_path to ''
as $$
  select t.*
    from public.transactions t
   where t.id in (select l.transaction_id
                    from public.v_card_goal_lines l
                   where l.goal_id = p_goal_id
                     and l.line = p_line);
$$;

comment on function public.card_goal_line_transactions(uuid, text) is
  'The transactions behind one line of a followed card''s breakdown (v_card_goal_lines), as transactions rows so the list''s filters, order and paging apply on top. Security invoker: RLS scopes it to the caller. Migration 83.';

revoke all on function public.card_goal_line_transactions(uuid, text) from public, anon;
grant execute on function public.card_goal_line_transactions(uuid, text) to authenticated, service_role;
