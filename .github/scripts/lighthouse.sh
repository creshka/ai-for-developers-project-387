#!/usr/bin/env bash
set -euo pipefail

journal=12
key='slotly:home:js-resource-size:v1'
budget=204800
context="$RUNNER_TEMP/metrics.json"
result="$RUNNER_TEMP/decision.json"
api="repos/$GH_REPO/issues"
run="$GITHUB_SERVER_URL/$GH_REPO/actions/runs/$GITHUB_RUN_ID"

prepare() {
  local bytes existing
  bytes=$(jq -er '
    select(.runtimeError == null and .finalDisplayedUrl == "http://127.0.0.1:3000/")
    | [.audits["network-requests"].details.items[] | select(.resourceType == "Script") | .resourceSize]
    | select(all(.[]; type == "number")) | add
    | select(type == "number" and . > 0 and . == floor)' "$REPORT/report.json")
  [[ "$bytes" =~ ^[0-9]+$ ]]
  # List directly rather than relying on search indexing after a recent creation.
  existing=$(gh api --paginate "$api?state=all&per_page=100" |
    jq -sc --arg marker "<!-- $key -->" --arg size "JavaScript до сжатия — $bytes байт при бюджете" --arg replay "${REPLAY:-}" '
      [ .[][] | select(has("pull_request") | not)
        | select($replay != "" or .state == "open" or ((.body // "") | contains($size)))
        | select((.user.login == "github-actions[bot]" and ((.body // "") | contains($marker))) or
          (.title | test("(?i)(javascript|\\bjs\\b)") and test("(?i)главн") and test("(?i)(бюджет|200 ки|размер)")))
        | .number ] | first')
  jq -n --argjson bytes "$bytes" --argjson budget "$budget" --argjson issue "$existing" \
    '{scriptBytes:$bytes, budgetBytes:$budget, existingIssue:$issue}' > "$context"
}

analyse() {
  timeout -k 10s 300s opencode run --standalone --archived --agent plan --format json \
    --model opencode/deepseek-v4.1-flash "
    Проанализируй данные Lighthouse главной страницы Slotly /. scriptBytes — объём
    загруженного JavaScript до сжатия, budgetBytes — бюджет проекта в байтах.
    Найди дубль по результату поиска задач existingIssue (номер или null).
    Сохрани вывод для журнала. Если бюджет превышен и дубля нет, создай задачу
    через действие create. При превышении с дублем выбери existing, иначе ok.
    Публикацию через gh выполнит обёртка. Верни только JSON без Markdown
    с полями action (create, existing или ok) и text (по-русски краткий вывод
    и конкретный следующий шаг по замеру, без вымышленных причин и ссылок).
    Не вызывай инструменты. Данные: $(cat "$context")" </dev/null > "$RUNNER_TEMP/audit.jsonl"
  jq -es '
    if any(.type == "error") then error("OpenCode failed") else
      [.[] | select(.type == "text") | (.part.text // .text)] | last | fromjson
    end' "$RUNNER_TEMP/audit.jsonl" > "$result"
}

validate_decision() {
  sha=$(cat "$REPORT/commit.txt")
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]]
  action=$(jq -er --slurpfile metrics "$context" '
    $metrics[0] as $m | .action | select(. ==
      (if $m.scriptBytes <= $m.budgetBytes then "ok"
       elif $m.existingIssue then "existing" else "create" end))' "$result")
  note=$(jq -er '.text | select(type == "string" and test("\\S") and length <= 1200)
    | select(test("@|https?://|<!--") | not)' "$result")
}

publish() {
  local action note bytes issue sha body marker previous
  validate_decision
  bytes=$(jq -r .scriptBytes "$context")
  issue=$(jq -r '.existingIssue // empty' "$context")
  body="Slotly, главная страница / · Lighthouse network-requests

JavaScript до сжатия — $bytes байт при бюджете $budget байт.

$note

[Запуск и отчёт lighthouse]($run) · [проверенный код]($GITHUB_SERVER_URL/$GH_REPO/commit/$sha)"
  if [[ "$action" == create ]]; then
    url=$(gh issue create --label needs-triage --title 'Slotly — JavaScript главной страницы превышает бюджет 200 КиБ' \
      --body "$body

Проверить вклад каждого Script в network-requests и вынести код, ненужный при загрузке главной, в отдельный динамический импорт. Повторить замер после изменения.

Журнал #$journal
<!-- $key -->")
    issue=${url##*/}
    [[ "$issue" =~ ^[0-9]+$ ]]
  fi
  if [[ "$action" != ok ]]; then
    body="$body

Задача #$issue"
  fi
  if [[ "$action" == ok ]]; then issue=; fi
  marker="<!-- $key:$bytes:${issue:-ok} -->"
  # A replay can refer to an older measurement, even after newer results.
  previous=$(gh api --paginate "$api/$journal/comments?per_page=100" |
    jq -sr --arg prefix "<!-- $key:" --arg replay "${REPLAY:-}" '[.[][] | select(.user.login=="github-actions[bot]" and
      (.body | contains($prefix))) | .body] | if $replay == "" then last // "" else join("\n") end')
  if [[ "$previous" != *"$marker"* ]]; then
    gh issue comment "$journal" --body "$body

$marker"
  fi
  printf '%s\n\nOpenCode: %s\n' "$body" "$action" >> "$GITHUB_STEP_SUMMARY"
  echo "action=$action bytes=$bytes issue=$issue"
}

case "$1" in
  prepare) prepare ;;
  analyse) analyse ;;
  publish) publish ;;
  *) exit 2 ;;
esac
