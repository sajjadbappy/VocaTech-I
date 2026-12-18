#!/usr/bin/env bash
# Run only against a new, network-isolated, disposable PostgreSQL cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
node catalog.mjs
engine=${CONTAINER_ENGINE:-podman}
{
  cat <<'BOOTSTRAP'
create role anon nologin;
create role authenticated nologin;
-- Simulate a migration owner without superuser or RLS bypass privileges.
create role schema_admin nologin createrole;
grant create on database postgres to schema_admin;
grant usage, create on schema public to schema_admin with grant option;
set role schema_admin;
create schema auth;
create table auth.users(id uuid primary key,email_confirmed_at timestamptz,deleted_at timestamptz,
  is_anonymous boolean default false,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users,not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt()->>'sub')::uuid $$;
grant usage on schema auth to anon, authenticated;
-- Model permissive API default grants. Migrations must explicitly remove them.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
BOOTSTRAP
  for migration in migrations/*.sql; do
    printf '\\echo Applying %s\nbegin;\n' "$migration"
    cat "$migration"
    printf '\ncommit;\n'
  done
  printf 'reset role;\n'
  cat tests/permissions.sql
} | "$engine" run --rm -i --network=none --user postgres --entrypoint sh \
    docker.io/library/postgres:17-alpine -ec '
      export PGDATA=/tmp/test-db PGHOST=/tmp
      initdb --encoding=UTF8 --locale=C.UTF-8 --auth-local=trust --auth-host=reject >/dev/null
      pg_ctl -l /tmp/log -o "-k /tmp -c listen_addresses=" -w start
      psql -X -q -v ON_ERROR_STOP=1 -d postgres
    '
