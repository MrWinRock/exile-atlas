#!/usr/bin/env bash
set -euo pipefail

stack="${1:-/opt/stacks/exile-atlas}"
if [[ ! "$stack" =~ ^/opt/stacks/[a-zA-Z0-9_-]+$ ]]; then
  echo "Stack path must be a single directory under /opt/stacks/" >&2
  exit 1
fi
if [[ ! "${EXILE_ATLAS_IMAGE:-}" =~ ^ghcr\.io/mrwinrock/exile-atlas@sha256:[a-f0-9]{64}$ ]]; then
  echo "Use an immutable digest from ghcr.io/mrwinrock/exile-atlas" >&2
  exit 1
fi
if [[ "$(realpath -m "$stack")" != "$stack" ]]; then
  echo "Stack directory must not resolve through a symlink" >&2
  exit 1
fi
if [[ ! -f "$stack/.env" ]]; then
  echo "Create the server-only environment at $stack/.env before deployment" >&2
  exit 1
fi

export EXILE_ATLAS_IMAGE
exec 9>"$stack/.deploy.lock"
flock -w 600 9
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if [[ -n "${UMAMI_WEBSITE_ID:-}" ]]; then
  python3 "$script_dir/configure-analytics.py" "$stack"
fi
install -m 644 "$script_dir/compose.yaml" "$stack/docker-compose.yml"
# Compose prefers compose.yaml; retire the legacy name after installing the
# requested filename so plain commands always use the current definition.
if [[ -f "$stack/compose.yaml" ]]; then
  mv -- "$stack/compose.yaml" "$stack/deploy/legacy-compose.yaml"
fi

compose() {
  local args=(--project-directory "$stack" --env-file "$stack/.env")
  docker compose "${args[@]}" -f "$stack/docker-compose.yml" "$@"
}
compose config --quiet

readarray -t endpoint < <(compose config --format json | python3 "$script_dir/validate-endpoints.py")
tailnet_url="${endpoint[0]:?Configure valid APP_URL and TAILNET_URL}"

# Only the private image pull needs registry credentials. Keep Compose on
# the VPS user's Docker configuration so its CLI plugin remains discoverable.
pull_private_image() (
  export DOCKER_CONFIG
  DOCKER_CONFIG="$(mktemp -d)"
  cleanup_registry() {
    rm -f -- "$DOCKER_CONFIG/config.json"
    rmdir -- "$DOCKER_CONFIG" 2>/dev/null || true
  }
  trap cleanup_registry EXIT
  printf '%s\n' "$GHCR_TOKEN" | docker login ghcr.io --username "${GHCR_USER:?Set GHCR_USER}" --password-stdin
  docker pull --quiet "$EXILE_ATLAS_IMAGE"
)

# Web, worker and db-setup all use the same immutable image. Reuse cached
# digests for rollback even after the job's registry token has expired.
if ! docker image inspect "$EXILE_ATLAS_IMAGE" >/dev/null 2>&1; then
  if [[ -n "${GHCR_TOKEN:-}" ]]; then
    pull_private_image
  else
    docker pull --quiet "$EXILE_ATLAS_IMAGE"
  fi
fi
unset GHCR_TOKEN
compose pull --quiet postgres redis
compose up -d --wait --wait-timeout 180 web worker

tailscale serve --bg --https="${endpoint[1]}" "http://127.0.0.1:${endpoint[2]}"
curl --fail --silent --show-error --retry 5 --retry-delay 2 --retry-connrefused "$tailnet_url/api/status"
printf '\n'

python3 "$script_dir/record-image.py" "$stack" "$EXILE_ATLAS_IMAGE"
compose ps
