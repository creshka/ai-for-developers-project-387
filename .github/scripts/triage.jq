.state == "open" and .user.type == "User" and .user.login == "creshka" and
(.pull_request == null) and
all(.labels[]; (.name | ascii_downcase) as $label |
  ["ready-for-agent", "ready-for-human", "needs-info", "wontfix"] | index($label) == null)
