#!/usr/bin/env bash
# publish-github.sh — publish the VSC ecosystem to GitHub.
#
# The provided fine-grained PAT cannot create repositories (verified 2026-12-17:
# POST /user/repos → 403 "Resource not accessible by personal access token"),
# so there are two modes:
#
#   1. REPO_ALREADY_EXISTS (or a token with repo-creation rights):
#        GH_TOKEN=… ./scripts/publish-github.sh --repo matinsizen/vsc-video-format
#
#   2. A token WITH repo-creation rights and no target yet:
#        GH_TOKEN=… ./scripts/publish-github.sh --create --repo vsc
#
# The token is read from the GH_TOKEN environment variable only — it is never
# written to disk, git config, or logs by this script.
#
# After pushing, the release workflow (.github/workflows/release.yml) builds
# installers/packages on CI runners and attaches them to the GitHub Release.
set -euo pipefail

API="https://api.github.com"
: "${GH_TOKEN:?Set GH_TOKEN to a GitHub token (never commit it)}"

MODE="push"           # push | create
REPO=""               # owner/name (push) or name (create)
BRANCH="main"
TAG="v1.0.0"
RELEASE_NAME="VSC 1.0.0"
DRY_RUN="no"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo) REPO="$2"; shift 2 ;;
    --create) MODE="create"; shift ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --tag) TAG="$2"; shift 2 ;;
    --release-name) RELEASE_NAME="$2"; shift 2 ;;
    --dry-run) DRY_RUN="yes"; shift ;;
    *) echo "unknown arg: $1"; exit 2 ;;
  esac
done

AUTH=(-H "Authorization: Bearer $GH_TOKEN" -H "Accept: application/vnd.github+json" -H "X-GitHub-Api-Version: 2022-11-28")
UPLOADS="https://uploads.github.com"   # release assets MUST be uploaded to this host; api.github.com returns 404

LOGIN="$(curl -sf "${AUTH[@]}" "$API/user" | python3 -c 'import sys,json;print(json.load(sys.stdin)["login"])')"
case "$MODE" in
  create)
    [[ "$REPO" == *"/"* ]] && { echo "--create expects a bare repo name"; exit 2; }
    FULL="$LOGIN/$REPO"
    ;;
  push)
    [[ "$REPO" == *"/"* ]] || { echo "--repo expects owner/name"; exit 2; }
    FULL="$REPO"
    ;;
esac

echo "Publishing to: $FULL (mode: $MODE)"
if [[ "$DRY_RUN" == "yes" ]]; then echo "(dry run — stopping before any change)"; exit 0; fi

if [[ "$MODE" == "create" ]]; then
  echo "== creating repository =="
  CODE=$(curl -s -o /tmp/vsc_repo.json -w "%{http_code}" "${AUTH[@]}" -X POST "$API/user/repos" \
    -d '{"name":"'"${REPO}"'","description":"VSC — Visual Self-Contained Computing: single-file .vsc format (HTML/CSS/JS, all assets embedded), Chromium-powered Player with deterministic MP4/WebM export, and an MCP plugin for AI video agents.","homepage":"","private":false,"has_issues":true,"has_projects":false,"has_wiki":false,"auto_init":false}')
  if [[ "$CODE" != "201" ]]; then
    python3 -c 'import json;d=json.load(open("/tmp/vsc_repo.json"));print("ERROR:",d.get("message"))' 2>/dev/null || true
    exit 1
  fi
  echo "created $FULL"
fi

cd "$(dirname "$0")/.."

echo "== git push =="
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$FULL.git"
git -c credential.helper= -c "credential.helper=!f(){ printf 'username=x-access-token\npassword=%s\n' \"$GH_TOKEN\"; };f" push -u origin "$BRANCH"

echo "== repository metadata =="
curl -s -o /dev/null -w "PATCH repo: %{http_code}\n" "${AUTH[@]}" -X PATCH "$API/repos/$FULL" \
  -d '{"description":"VSC — Visual Self-Contained Computing: single-file .vsc format (HTML/CSS/JS, all assets embedded), Chromium-powered Player with deterministic MP4/WebM export, and an MCP plugin for AI video agents.","homepage":"https://github.com/'"$FULL"'/blob/main/docs/site/index.html"}'

TOPICS='["video-generation","video-rendering","html","javascript","css","animation","mcp","mcp-server","ai-agents","self-contained","visual-computing","developer-tools","electron","chromium","single-file","webgl","canvas","ffmpeg","html5-animation","open-source"]'
curl -s -o /dev/null -w "PUT topics: %{http_code}\n" "${AUTH[@]}" -X PUT "$API/repos/$FULL/topics" \
  -d '{"names":'"$TOPICS"'}'

echo "== social preview =="
# NOTE: this endpoint is not part of the documented REST API — a 404 here is
# normal; set the image manually in repo Settings → General → Social preview.
if [[ -f branding/png/github-preview.png ]]; then
  curl -s -o /dev/null -w "POST social preview: %{http_code}\n" "${AUTH[@]}" \
    -H "Content-Type: image/png" --data-binary @branding/png/github-preview.png \
    "$API/repos/$FULL/social-preview"
fi

echo "== tag + release =="
git -c credential.helper= -c "credential.helper=!f(){ printf 'username=x-access-token\npassword=%s\n' \"$GH_TOKEN\"; };f" push origin "$TAG" || true

RELEASE_BODY=$(python3 - <<PYEOF
import json
with open("docs/release-notes/v1.0.0.md", encoding="utf-8") as fh:
    body = fh.read()
print(json.dumps({"tag_name": "$TAG", "name": "$RELEASE_NAME", "body": body, "draft": True}))
PYEOF
)
CODE=$(curl -s -o /tmp/vsc_release.json -w "%{http_code}" "${AUTH[@]}" -X POST "$API/repos/$FULL/releases" -d "$RELEASE_BODY")
echo "POST release: $CODE"
if [[ "$CODE" == "201" ]]; then
  REL_ID=$(python3 -c 'import json;print(json.load(open("/tmp/vsc_release.json"))["id"])')
  echo "release id: $REL_ID (created as draft; CI attaches build artifacts and publishes)"
  # Upload the already-built local artifacts (agent package + example renders + checksums)
  for f in packages/agent/dist/vsc-agent-plugin-*.zip packages/agent/dist/*.sha256 \
           release/examples/*.mp4 SHA256SUMS.txt; do
    [[ -f "$f" ]] || continue
    NAME=$(basename "$f")
    echo "  uploading $NAME"
    curl -s -o /dev/null -w "    %{http_code}\n" "${AUTH[@]}" -H "Content-Type: application/octet-stream" \
      --data-binary @"$f" "$UPLOADS/repos/$FULL/releases/$REL_ID/assets?name=$NAME"
  done
else
  python3 -c 'import json;d=json.load(open("/tmp/vsc_release.json"));print("ERROR:",d.get("message"))' 2>/dev/null || true
fi

echo
echo "DONE. Next steps:"
echo "  1. Watch CI: https://github.com/$FULL/actions"
echo "  2. The release workflow builds the Windows installer + agent package and attaches them to the draft release, then publishes it."
echo "  3. Review and publish the draft release on GitHub."
