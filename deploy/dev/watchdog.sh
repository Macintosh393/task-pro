#!/usr/bin/env bash
set -euo pipefail
exec 9>/opt/taskpro/deploy.lock
flock -n 9 || exit 0
[[ -f /opt/taskpro/current/release.env ]] || exit 0
source /opt/taskpro/current/release.env
export RELEASE_SHA
compose=(docker compose --project-name taskpro --env-file /opt/taskpro/.env -f /opt/taskpro/current/compose.yml)
container=$("${compose[@]}" ps --all --quiet app)
[[ -n "$container" ]] || exit 0
running=$(docker inspect --format '{{.State.Running}}' "$container")
[[ "$running" == true ]] || exit 0
health=$(docker inspect --format '{{.State.Health.Status}}' "$container")
state=/opt/taskpro/watchdog-state
failures=0
window_start=$(date +%s)
restarts=0
last_restart=0
if [[ -f "$state" ]]; then
  read -r failures window_start restarts last_restart < "$state"
fi
now=$(date +%s)
if (( now - window_start >= 3600 )); then
  window_start=$now
  restarts=0
fi
status=$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 5 http://127.0.0.1:3000/api/health || true)
if [[ "$status" == 204 ]]; then
  failures=0
elif [[ "$health" == unhealthy && ( "$status" == 000 || "$status" =~ ^5[0-9]{2}$ ) ]]; then
  failures=$((failures + 1))
else
  failures=0
fi
if (( failures >= 3 && restarts < 3 && now - last_restart >= 300 )); then
  "${compose[@]}" restart app
  restarts=$((restarts + 1))
  last_restart=$now
  failures=0
fi
printf '%s %s %s %s\n' "$failures" "$window_start" "$restarts" "$last_restart" > "$state"
