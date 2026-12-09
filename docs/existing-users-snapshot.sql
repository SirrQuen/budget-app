-- =====================================================================
-- Existing users: a snapshot to compare (ruled 2026-12-07)
--
--   npx supabase db query --remote=tztbebdzlezlhvsbylsf --read-only -f docs/existing-users-snapshot.sql
--
-- Read-only: counts and checksums, no personal data (ids, counts and
-- md5 digests only). Run it before a billing migration or a change to
-- live_at, and again after; every row must match, except where the
-- step is meant to add rows (a new table starts at 0).
--
--   - the Founding 50 and beta records: founding_members,
--     founding_places, invite codes, survey answers -- count and md5 of
--     their content
--   - per account, for the 3 oldest accounts: rows in every table with
--     a userid column, and an md5 of their transactions
--
-- Ordered so two runs compare line by line.
-- =====================================================================

with oldest as (
  select u.id, row_number() over (order by u.created_at) as n
    from auth.users u join public.profiles p on p.id = u.id
   order by u.created_at
   limit 3
),
user_tables as (
  select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
   where c.table_schema = 'public' and c.column_name = 'userid'
),
per_account as (
  select 'account ' || o.n || ' ' || ut.table_name as item,
         (xpath('/row/c/text()',
                query_to_xml(format('select count(*) as c from public.%I where userid = %L', ut.table_name, o.id),
                             false, true, '')))[1]::text as value
    from oldest o cross join user_tables ut
),
tx_sum as (
  select 'account ' || o.n || ' transactions md5' as item,
         coalesce(md5(string_agg(concat_ws('|', t.id, t.accountid, t.categoryid, t.amount, t.transaction_type,
                                           t.transaction_date, t.description, t.transfer_group_id, t.recurringid,
                                           t.counts_despite_anchor, t.anchor_answer_set_at, t.updated_at),
                                 ',' order by t.id) filter (where t.id is not null)), 'none') as value
    from oldest o left join public.transactions t on t.userid = o.id
   group by o.n
),
records as (
  select 'founding_members' as item,
         count(*) || ' rows, md5 ' || coalesce(md5(string_agg(concat_ws('|', userid, place, earned_at), ',' order by place)), '-') as value
    from public.founding_members
  union all
  select 'founding_places',
         count(*) || ' rows, md5 ' || coalesce(md5(string_agg(row_to_json(f)::text, ',' order by row_to_json(f)::text)), '-')
    from public.founding_places f
  union all
  select 'profiles invite codes',
         count(invite_code) || ' codes, md5 ' || coalesce(md5(string_agg(id || '|' || invite_code, ',' order by id)), '-')
    from public.profiles
  union all
  select 'beta_survey_responses',
         count(*) || ' rows, md5 ' || coalesce(md5(string_agg(row_to_json(b)::text, ',' order by row_to_json(b)::text)), '-')
    from public.beta_survey_responses b
  union all
  select 'accounts in all (auth.users / profiles)',
         (select count(*) from auth.users) || ' / ' || (select count(*) from public.profiles)
  union all
  select 'oldest 3 ids',
         (select string_agg(n || '=' || id, ' ' order by n) from oldest)
)
select item, value from records
union all
select item, value from per_account
union all
select item, value from tx_sum
order by 1;
