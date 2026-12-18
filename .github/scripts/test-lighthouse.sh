#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export RUNNER_TEMP="$tmp" REPORT="$tmp" GH_REPO=test/slotly GITHUB_SERVER_URL=https://github.com
export GITHUB_RUN_ID=123 GITHUB_STEP_SUMMARY="$tmp/summary"
script=.github/scripts/lighthouse.sh
printf '%040d\n' 1 > "$tmp/commit.txt"
echo '[]' > "$tmp/issues"
echo '[]' > "$tmp/comments"
cat > "$tmp/gh" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$*" in
  api*comments*) cat "$RUNNER_TEMP/comments" ;;
  api*) cat "$RUNNER_TEMP/issues" ;;
  "issue create"*)
    jq -n --arg body "$8" '[{state:"open",user:{login:"github-actions[bot]"},number:42,body:$body,title:"demo"}]' > "$RUNNER_TEMP/issues"
    echo https://github.com/test/slotly/issues/42
    echo create >> "$RUNNER_TEMP/events" ;;
  "issue comment"*)
    jq --arg body "$5" '. + [{user:{login:"github-actions[bot]"},body:$body}]' "$RUNNER_TEMP/comments" > "$RUNNER_TEMP/next"
    mv "$RUNNER_TEMP/next" "$RUNNER_TEMP/comments"
    echo comment >> "$RUNNER_TEMP/events" ;;
  *) exit 1 ;;
esac
MOCK
chmod +x "$tmp/gh"
export PATH="$tmp:$PATH"
report() {
  jq -n --argjson size "$1" '{finalDisplayedUrl:"http://127.0.0.1:3000/",
    audits:{"network-requests":{details:{items:[
      {resourceType:"Script",resourceSize:$size},{resourceType:"Script",resourceSize:800},
      {resourceType:"Image",resourceSize:300000}]}}}}' > "$tmp/report.json"
}
publish() {
  jq -n --arg action "$1" '{action:$action,text:"Проверить сборку"}' > "$tmp/decision.json"
  bash "$script" publish
}
report null
if bash "$script" prepare; then exit 1; fi
report 204001
bash "$script" prepare
publish create
bash "$script" prepare
if publish create; then exit 1; fi
publish existing
[[ $(cat "$tmp/events") == $'create\ncomment' ]]
report 204000
bash "$script" prepare
publish ok
[[ $(cat "$tmp/events") == $'create\ncomment\ncomment' ]]

export REPLAY=123
report 204001
bash "$script" prepare
publish existing
[[ $(wc -l < "$tmp/events") -eq 3 ]]
echo '[{"number":42,"state":"closed","title":"JavaScript главной страницы — бюджет","body":"JavaScript до сжатия — 1204801 байт при бюджете"}]' > "$tmp/issues"
bash "$script" prepare
jq -e '.existingIssue == 42' "$tmp/metrics.json"
unset REPLAY
bash "$script" prepare
jq -e '.existingIssue == null' "$tmp/metrics.json"
echo '[{"state":"open","number":43,"title":"JavaScript главной страницы — бюджет"}]' > "$tmp/issues"
bash "$script" prepare
publish existing
[[ $(wc -l < "$tmp/events") -eq 4 ]]
grep -q 'Задача #43' "$tmp/comments"
cat > "$tmp/opencode" <<'MOCK'
#!/usr/bin/env bash
jq -n --arg text "$MODEL" '{type:"text",part:{text:$text}}'
MOCK
chmod +x "$tmp/opencode"
export MODEL='{"action":"existing","text":"Измерить вклад модулей"}'
bash "$script" analyse
bash "$script" publish
[[ $(wc -l < "$tmp/events") -eq 4 ]]
export MODEL=invalid
if bash "$script" analyse 2>/dev/null; then exit 1; fi
