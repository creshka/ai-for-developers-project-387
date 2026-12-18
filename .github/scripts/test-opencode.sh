#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GITHUB_EVENT_PATH="$tmp/event" GITHUB_OUTPUT="$tmp/output" GITHUB_REPOSITORY=owner/repo
gh() {
  [[ $1 == api && $2 == repos/owner/repo/pulls/42 ]] || return 1
  echo "$source_repo"
}
export -f gh
export source_repo=owner/repo
check() {
  : > "$GITHUB_OUTPUT"
  jq -n '{action:"created",sender:{login:"creshka"},issue:{number:42},
    comment:{user:{type:"User",login:"creshka"},body:"/oc explain this issue"}} | '"$1" > "$GITHUB_EVENT_PATH"
  bash "$(dirname "$0")/opencode-gate.sh"
  [[ $(cat "$GITHUB_OUTPUT") == "$2" ]] || { echo "Failed: $1"; exit 1; }
}
check '.' number=42
check '.comment.body="/opencode\nпроверить"' number=42
check '.comment.body="/octopus"' ''
check '.comment.body="quote /oc"' ''
check '.comment.user.type="Bot"' ''
check '.action="edited"' ''
check '.comment.user.login="someone" | .sender.login="someone"' ''
check '.issue.pull_request={}' number=42
review='del(.issue) | .pull_request={number:42}'
check "$review" number=42
source_repo=owner/fork
check '.issue.pull_request={}' ''
check "$review" ''
echo 'OpenCode gate OK'
