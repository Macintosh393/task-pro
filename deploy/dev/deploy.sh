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
cleanup() {
  result=$?
  trap - EXIT
  rm -f "$release_dir/image.tar.gz" "$release_dir/release.tar.gz" /opt/taskpro/backups/before-deploy.sql.gz.tmp
  if (( result != 0 )); then
    "${compose[@]}" logs --no-color --tail=60 app > /opt/taskpro/last-deploy-failure.log 2>&1 || true
    if [[ $(readlink -f /opt/taskpro/current 2>/dev/null || true) != "$release_dir" ]]; then
      docker image rm "taskpro:$release_sha" >/dev/null 2>&1 || true
    fi
  fi
  exit "$result"
}
trap cleanup EXIT
gzip -dc "$release_dir/image.tar.gz" | docker load
"${compose[@]}" up -d --wait --wait-timeout 180 db
if [[ -L /opt/taskpro/current ]]; then
  install -d -m 0700 /opt/taskpro/backups
  "${compose[@]}" exec -T db sh -c 'pg_dump -U postgres "$POSTGRES_DB"' | gzip > /opt/taskpro/backups/before-deploy.sql.gz.tmp
  mv /opt/taskpro/backups/before-deploy.sql.gz.tmp /opt/taskpro/backups/before-deploy.sql.gz
fi
"${compose[@]}" run --rm --no-deps app node node_modules/typeorm/cli.js -d dist/data-source.js migration:run
if ! "${compose[@]}" up -d --wait --wait-timeout 180 app; then
  "${compose[@]}" logs --tail=60 app
  exit 1
fi
for attempt in $(seq 1 12); do
  if [[ $(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 5 http://127.0.0.1:3000/api/health) == 204 ]]; then
    printf 'RELEASE_SHA=%s\n' "$release_sha" > "$release_dir/release.env"
    ln -sfn "$release_dir" /opt/taskpro/current
    install -m 0755 "$release_dir/watchdog.sh" /opt/taskpro/watchdog.sh
    install -m 0644 "$release_dir/taskpro-watchdog.service" /etc/systemd/system/taskpro-watchdog.service
    install -m 0644 "$release_dir/taskpro-watchdog.timer" /etc/systemd/system/taskpro-watchdog.timer
    systemctl daemon-reload
    systemctl enable --now taskpro-watchdog.timer
    "${compose[@]}" up -d proxy
    rm -f "$release_dir/image.tar.gz" "$release_dir/release.tar.gz"
    docker image prune --all --force --filter 'label=org.opencontainers.image.title=TaskPro'
    for previous in /opt/taskpro/releases/*; do
      [[ "$previous" == "$release_dir" ]] && continue
      [[ "${previous##*/}" =~ ^[0-9a-f]{40}$ ]] || continue
      rm -rf -- "$previous"
    done
    printf 'Deployed %s\n' "$release_sha"
    exit 0
  fi
  sleep 5
done
"${compose[@]}" logs --tail=60 app
exit 1
