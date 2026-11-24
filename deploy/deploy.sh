#!/usr/bin/env bash
set -euo pipefail
release_sha=${1:?commit SHA required}
[[ "$release_sha" =~ ^[0-9a-f]{40}$ ]] || exit 2
[[ "$EUID" == 0 ]] || exit 2
release_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
[[ "$release_dir" == "/opt/taskpro/releases/$release_sha" ]] || exit 2
exec 9>/opt/taskpro/deploy.lock
flock -w 900 9
export RELEASE_SHA="$release_sha"
compose=(docker compose --project-name taskpro --env-file /opt/taskpro/.env -f "$release_dir/compose.yml")
gzip -dc "$release_dir/image.tar.gz" | docker load
"${compose[@]}" up -d --wait --wait-timeout 180 db
if [[ -L /opt/taskpro/current ]]; then
  install -d -m 0700 /opt/taskpro/backups
  "${compose[@]}" exec -T db sh -c 'pg_dump -U postgres "$POSTGRES_DB"' | gzip > "/opt/taskpro/backups/$(date -u +%Y%m%dT%H%M%SZ)-$release_sha.sql.gz"
fi
"${compose[@]}" run --rm --no-deps app node node_modules/typeorm/cli.js -d dist/data-source.js migration:run
if ! "${compose[@]}" up -d --wait --wait-timeout 180 app; then
  "${compose[@]}" logs --tail=60 app
  exit 1
fi
for attempt in $(seq 1 12); do
  if [[ $(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 5 http://127.0.0.1/api/health) == 204 ]]; then
    printf 'RELEASE_SHA=%s\n' "$release_sha" > "$release_dir/release.env"
    ln -sfn "$release_dir" /opt/taskpro/current
    install -m 0755 "$release_dir/watchdog.sh" /opt/taskpro/watchdog.sh
    install -m 0644 "$release_dir/taskpro-watchdog.service" /etc/systemd/system/taskpro-watchdog.service
    install -m 0644 "$release_dir/taskpro-watchdog.timer" /etc/systemd/system/taskpro-watchdog.timer
    systemctl daemon-reload
    systemctl enable --now taskpro-watchdog.timer
    printf 'Deployed %s\n' "$release_sha"
    exit 0
  fi
  sleep 5
done
"${compose[@]}" logs --tail=60 app
exit 1
