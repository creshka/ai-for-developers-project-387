# Метки GitHub Issues

Для каждой роли скилла `triage` используй одноимённую метку в [трекере проекта](https://github.com/creshka/ai-for-developers-project-387/labels).

| Роль | Метка GitHub | Когда использовать |
| --- | --- | --- |
| `needs-triage` | `needs-triage` | Задача ожидает первичного разбора |
| `needs-info` | `needs-info` | Нужны дополнительные сведения |
| `ready-for-agent` | `ready-for-agent` | Задача описана достаточно подробно для самостоятельной работы агента |
| `ready-for-human` | `ready-for-human` | Для реализации нужен человек |
| `wontfix` | `wontfix` | Принято решение не выполнять задачу |

Автотриаж рассматривает открытые обращения владельца без метки состояния или с `needs-triage`. Метки `needs-info`, `ready-for-agent`, `ready-for-human` и `wontfix` исключают повторный разбор. При создании тикетов через `to-tickets` сразу ставь `ready-for-agent` или `ready-for-human` и используй штатный `GH_TOKEN` из `GITHUB_TOKEN`.
