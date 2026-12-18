#!/usr/bin/env bash
set -euo pipefail

# Exit successfully without an output for an ignored event. API errors fail closed.
jq -e '
  .action == "created" and .comment.user.type == "User" and
  .comment.user.login == "creshka" and .sender.login == .comment.user.login and
  (.comment.body | test("^/(oc|opencode)([[:space:]]|$)"))
' "$GITHUB_EVENT_PATH" >/dev/null || exit 0

number=$(jq -er '.issue.number // .pull_request.number' "$GITHUB_EVENT_PATH")
[[ $number =~ ^[1-9][0-9]*$ ]]
if jq -e '.pull_request or .issue.pull_request' "$GITHUB_EVENT_PATH" >/dev/null; then
  # issue_comment only includes a URL for a PR, not the source repository.
  source=$(gh api "repos/$GITHUB_REPOSITORY/pulls/$number" --jq '.head.repo.full_name')
  [[ $source == "$GITHUB_REPOSITORY" ]] || exit 0
fi
echo "number=$number" >> "$GITHUB_OUTPUT"
