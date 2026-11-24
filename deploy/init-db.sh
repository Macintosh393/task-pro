#!/usr/bin/env bash
set -euo pipefail
psql --username postgres --dbname "$POSTGRES_DB" --set=app_user="$TASKPRO_APP_USER" --set=app_password="$TASKPRO_APP_PASSWORD" --set=database="$POSTGRES_DB" --set=ON_ERROR_STOP=1 <<'SQL'
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'app_user', :'app_password') \gexec
SELECT format('ALTER DATABASE %I OWNER TO %I', :'database', :'app_user') \gexec
SELECT format('ALTER SCHEMA public OWNER TO %I', :'app_user') \gexec
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
