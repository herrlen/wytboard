#!/usr/bin/env bash
# Builds and pushes the wytboard images without GitHub Actions (e.g. while CI is blocked).
#
#   scripts/build-local.sh              CI checks locally, build web + sync, push to ghcr.io
#   scripts/build-local.sh --e2e        additionally run the Playwright suite (needs Postgres and
#                                       Mailpit from `docker compose up -d db mailpit`)
#   scripts/build-local.sh --dry-run    checks and image build, but no login and no push
#   scripts/build-local.sh --skip-checks  only build (and push) – when the checks just ran
#
# Mirrors .github/workflows/ci.yml: job "check" (format, lint, typecheck, unit, build, migrations,
# DB tests, optional E2E) and job "docker" (apps/<app>/Dockerfile, context = repo root,
# GIT_SHA=<full sha>, tags sha-<short> and latest, linux/amd64). The images are built from
# `git archive HEAD`, so only committed files end up in them.
#
# Push needs: on main, clean tree, HEAD pushed to origin/main, and a gh token with
# write:packages (`gh auth refresh -s write:packages`). The token goes straight from gh to
# `docker login` via stdin and is never printed.
# Afterwards roll out with mw (docs/DEPLOYMENT.md §6): web first, then sync.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
OWNER=herrlen
APPS=(web sync)

DRY_RUN=0
E2E=0
CHECKS=1
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --e2e) E2E=1 ;;
    --skip-checks) CHECKS=0 ;;
    -h | --help)
      sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unbekannte Option: $arg (siehe --help)" >&2
      exit 2
      ;;
  esac
done

step() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
fail() {
  printf '\033[31mFEHLER: %s\033[0m\n' "$*" >&2
  exit 1
}

export PATH="$PATH:/Applications/Docker.app/Contents/Resources/bin"
command -v docker >/dev/null || fail "docker nicht gefunden – Docker Desktop installieren"
docker info >/dev/null 2>&1 || fail "Docker läuft nicht – Docker Desktop starten"

step "Stand"
SHA="$(git rev-parse HEAD)"
SHORT="$(git rev-parse --short=7 HEAD)"
echo "Commit $(git log --oneline -1)"
if [[ "$DRY_RUN" == 0 ]]; then
  [[ "$(git rev-parse --abbrev-ref HEAD)" == "main" ]] || fail "nicht auf main"
  git diff --quiet HEAD -- || fail "nicht committete Änderungen"
  git fetch -q origin main
  [[ "$SHA" == "$(git rev-parse origin/main)" ]] || fail "HEAD ist nicht origin/main – erst pushen"
  command -v gh >/dev/null || fail "gh nicht gefunden"
  gh auth status 2>&1 | grep -q "write:packages" ||
    fail "gh-Token ohne write:packages – einmal: gh auth refresh -s write:packages"
else
  git diff --quiet HEAD -- || echo "Hinweis: nicht committete Änderungen landen nicht im Image (git archive HEAD)."
fi

if [[ "$CHECKS" == 1 ]]; then
  step "Prüfungen wie in CI"
  export DATABASE_URL="${DATABASE_URL:-postgres://wytboard:wytboard@localhost:5452/wytboard}"
  pnpm install --frozen-lockfile >/dev/null
  # Wie `pnpm format:check`, aber nur eingecheckte Dateien (lokale Notizen stören nicht)
  git ls-files -z | xargs -0 pnpm exec prettier --check --ignore-unknown --log-level warn
  pnpm lint
  pnpm typecheck
  pnpm test
  pnpm build
  node packages/db/dist/migrate.js
  pnpm test:db
  if [[ "$E2E" == 1 ]]; then
    pnpm --filter @wytboard/web test:e2e
  fi
fi

BUILD_DIR="$(mktemp -d)"
trap 'rm -rf "$BUILD_DIR"' EXIT
git archive HEAD | tar -x -C "$BUILD_DIR"

for app in "${APPS[@]}"; do
  IMAGE="ghcr.io/$OWNER/wytboard-$app"
  step "Image $IMAGE:sha-$SHORT bauen"
  docker build \
    --platform linux/amd64 \
    --file "$BUILD_DIR/apps/$app/Dockerfile" \
    --build-arg "GIT_SHA=$SHA" \
    --label "org.opencontainers.image.source=https://github.com/$OWNER/wytboard" \
    --label "org.opencontainers.image.revision=$SHA" \
    --label "org.opencontainers.image.created=$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    --tag "$IMAGE:sha-$SHORT" \
    --tag "$IMAGE:latest" \
    "$BUILD_DIR"
done

if [[ "$DRY_RUN" == 1 ]]; then
  step "Trockenlauf – nichts gepusht"
  for app in "${APPS[@]}"; do
    docker image ls "ghcr.io/$OWNER/wytboard-$app" --format '{{.Repository}}:{{.Tag}}  {{.Size}}' |
      grep -E ":(sha-$SHORT|latest) "
  done
  exit 0
fi

step "Pushen nach ghcr.io"
gh auth token | docker login ghcr.io -u "$OWNER" --password-stdin >/dev/null
for app in "${APPS[@]}"; do
  IMAGE="ghcr.io/$OWNER/wytboard-$app"
  docker push -q "$IMAGE:sha-$SHORT"
  docker push -q "$IMAGE:latest"
done

step "Fertig: sha-$SHORT und latest gepusht"
cat <<NEXT
Ausrollen (docs/DEPLOYMENT.md §6) – erst web, /health abwarten, dann sync:
  mw container recreate c-xu5rmk -p p-af2zj7 --pull --force
  curl -s https://app.wytboard.com/health   # "version":"$SHORT"
  mw container recreate c-p52mqe -p p-af2zj7 --pull --force
NEXT
