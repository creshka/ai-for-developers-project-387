# Only print fixed labels. Provider messages may contain credentials or user input.
[.[] | select(.type == "error") | .error | tostring] | join(" ") |
if test("reconnect|unauthorized|authentication|invalid.*key|401|403";"i") then "authentication"
elif test("credit|billing|balance|quota|402";"i") then "billing_or_quota"
elif test("rate.limit|429";"i") then "rate_limit"
elif test("context.length|too many tokens|context.window";"i") then "context_length"
elif test("timed? ?out|connection|network|fetch failed|5[0-9][0-9]";"i") then "provider_or_network"
elif test("permission|denied";"i") then "permission"
elif test("model.*not found";"i") then "model_unavailable"
else "unknown" end
