# GitHub Issues

Трекер проекта — [creshka/ai-for-developers-project-387](https://github.com/creshka/ai-for-developers-project-387/issues). Карты решений, спецификации и тикеты оформляй как issues в этом репозитории.

Используй GitHub CLI из корня проекта. Перед первой записью сверь `gh repo view --json nameWithOwner` с адресом выше. Если репозиторий отличается, остановись и уточни адрес.

## Работа с задачами

- Список открытых задач — `gh issue list --state open`. Для фильтрации укажи `--label` и [метку](triage-labels.md).
- Прочитать задачу — `gh issue view <n> --json number,title,body,labels,comments`.
- Создать задачу — `gh issue create --title "Заголовок" --body-file <file>`.
- Изменить метки — `gh issue edit <n> --add-label <label>` или `--remove-label <label>`.
- Перед закрытием оставь результат через `gh issue comment <n> --body-file <file>`, затем выполни `gh issue close <n>`.

**PRs as a request surface: no.**

## Карта решений и зависимости

Скилл `wayfinder` ведёт карту в одной задаче с меткой `wayfinder:map`. Для дочерних задач используй метки `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling` или `wayfinder:task` по типу работы.

Связывай задачи через GitHub sub-issues и отмечай блокирующие задачи через GitHub issue dependencies. Если эти функции недоступны, добавь в карту список задач, а в начало дочерней задачи — `Part of #<parent>` и при необходимости `Blocked by: #<n>`.

Выбирай первую по порядку карты открытую задачу без исполнителя и открытых блокирующих задач. Назначь её себе через `gh issue edit <n> --add-assignee @me`. После закрытия добавь краткий вывод и ссылку на задачу в раздел `Decisions so far` карты.
