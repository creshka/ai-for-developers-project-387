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

# One cancelled attempt, one re-run and one unrelated PR.
budget() {
  jq -er --arg number 42 --argjson id 2 --argjson attempt "$1" -f "$(dirname "$0")/pr-budget.jq"
}
history='[{"workflow_runs":[{"display_title":"OpenCode PR #42","id":1,"run_number":1,"run_attempt":1,"conclusion":"cancelled"},
{"display_title":"OpenCode PR #420","id":3,"run_number":3,"run_attempt":4}]},
{"workflow_runs":[{"display_title":"OpenCode PR #42","id":2,"run_number":2,"run_attempt":2}]}]'
[[ $(echo "$history" | budget 2) == 3 ]]
[[ $(echo "$history" | jq '.[1].workflow_runs[0].run_attempt=3' | budget 3) == 4 ]]
if echo "$history" | budget 3 2>/dev/null; then exit 1; fi
queue=$(echo "$history" | jq '.[1].workflow_runs[0].run_attempt=1 | .[0].workflow_runs[1].display_title="OpenCode PR #42"')
[[ $(echo "$queue" | budget 1) == 2 ]]
echo 'PR attempt accounting OK'

# Run the actual reporting command outside a checkout, without making a network request.
report=$(sed -n '/^  report:/,$p' "$(dirname "$0")/../workflows/opencode.yml" | sed -n '/^        run: |/,$p' | tail -n +2)
(
  cd "$tmp"
  gh() {
    [[ $1 == issue && $2 == comment && $3 == 42 && $4 == -R && $5 == owner/repo && $6 == --body && $7 == *limit_exhausted* ]]
  }
  export -f gh
  IS_PR=false GITHUB_SHA=abc NUMBER=42 REASON=limit_exhausted GITHUB_SERVER_URL=https://github.com \
    GITHUB_RUN_ID=11 GITHUB_RUN_ATTEMPT=2 bash -e -c "$report"
)
echo 'Report without checkout OK'
result=$(echo '{"type":"error","error":{"message":"insufficient credits PRIVATE"}}' |
  jq -rs -f "$(dirname "$0")/agent-error.jq")
[[ $result == billing_or_quota ]]
