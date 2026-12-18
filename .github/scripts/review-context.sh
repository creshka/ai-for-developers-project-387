#!/usr/bin/env bash
# Collect untrusted text with a read-only token before starting the model.
set -euo pipefail
mkdir review-context
cd review-context
api="repos/$GITHUB_REPOSITORY"
gh pr view "$NUMBER" --json title,body,headRefOid,comments,reviews,commits > pr.json
jq -e --arg sha "$HEAD_SHA" '.headRefOid == $sha' pr.json >/dev/null
gh pr diff "$NUMBER" > changes.diff
gh api --paginate "$api/pulls/$NUMBER/comments" --slurp > inline.json
gh api "$api/commits/$HEAD_SHA/check-runs" --jq '.check_runs[] | {name,status,conclusion,html_url}' > checks.jsonl
gh api "$api/commits/$HEAD_SHA/status" --jq '{state,total_count}' > status.json
gh api "$api/actions/runs?head_sha=$HEAD_SHA" --jq '.workflow_runs[] | {name,status,conclusion,html_url,head_sha}' > runs.jsonl

# Resolve only local issue numbers. Never follow URLs supplied by a PR.
jq -r '.body | scan("(?:#|/issues/)([0-9]+)") | .[0]' pr.json | sort -u | head -20 > refs.txt
while read -r ref; do
  if ! gh issue view "$ref" --json number,title,body,comments,url > "issue-$ref.json"; then
    echo "Missing issue #$ref" >> missing.txt
  fi
done < refs.txt
