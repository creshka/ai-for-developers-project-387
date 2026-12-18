#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
check() {
  result=$(jq -n '{state:"open",user:{login:"creshka",type:"User"},labels:[]} | '"$1" | jq -f triage.jq)
  [[ $result == "$2" ]] || { echo "Failed: $1"; exit 1; }
}
check '.' true
check '.labels=[{name:"needs-triage"},{name:"enhancement"}]' true
check '.user.login="other"' false
check '.user.type="Bot"' false
check '.state="closed"' false
check '.pull_request={}' false
for label in ready-for-agent ready-for-human needs-info wontfix READY-FOR-AGENT; do
  check ".labels=[{name:\"needs-triage\"},{name:\"$label\"}]" false
done
echo 'Triage filter OK'
