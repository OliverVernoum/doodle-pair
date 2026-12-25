#!/bin/sh
# Runs the migration and its tests in a throwaway Postgres container.
set -e
cd "$(dirname "$0")/.."
db=$(docker run -d --rm -e POSTGRES_PASSWORD=x postgres:17-alpine)
trap 'docker kill "$db" >/dev/null' EXIT
until docker exec "$db" pg_isready -qh 127.0.0.1 -U postgres; do sleep 0.3; done
cat tests/fake_auth.sql migrations/*.sql tests/server_test.sql |
  docker exec -i "$db" psql -qtA -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -f -
