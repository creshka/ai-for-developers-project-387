# The API returns one entry per run, including cancelled runs. A re-run increments
# run_attempt on the original entry. Never infer usage from editable comments.
[.[].workflow_runs[] | select(.display_title == ("OpenCode PR #" + $number))]
| unique_by(.id)
| if any(.id == $id and .run_attempt == $attempt) then .
  else error("Current attempt missing from Actions history") end
| if all(.run_attempt >= 1 and (.run_attempt | type) == "number") then .
  else error("Incomplete Actions history") end
# First attempts ignore commands queued later. A re-run uses the full
# history, even if its initial run was the first one on this PR.
| (map(select(.id == $id))[0].run_number) as $position
| map(select($attempt > 1 or .run_number <= $position) | .run_attempt) | add
