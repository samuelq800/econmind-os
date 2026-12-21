\set ON_ERROR_STOP on
-- Disposable PostgreSQL only. No live identities or migration history.
\ir em-pet-codes.sql
alter table auth.users add column deleted_at timestamptz, add column banned_until timestamptz;
\ir christmas-superme-roles.sql
create schema supabase_migrations;
create table supabase_migrations.schema_migrations(version text primary key, name text, statements text[]);
