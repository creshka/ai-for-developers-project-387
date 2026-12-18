# Календарь звонков

- `src/` — интерфейс React. Vite собирает его в `dist/`.
- `server/app.ts` задаёт маршруты Fastify, `server/start.ts` раздаёт сборку и запускает сервер.
- Используйте Node.js из `.node-version` и npm из `package.json`. Установка — `npm ci`.
- `npm run dev` собирает и запускает приложение. После правок перезапустите команду.
- `npm run lint` проверяет код, `npm run format` форматирует, `npm test` запускает Vitest.
- Перед коммитом выполните `npm run check`. Эту же команду запускает CI.
- Коммиты по Conventional Commits, каждый коммит реализации ссылается на свой тикет, например `feat: показать каталог (#8)`.
- Сначала меняйте контракт TypeSpec, затем запускайте `npm run generate`. Не редактируйте вручную файлы в `generated/` (OpenAPI, типы и SDK). Обращайтесь к API из интерфейса только через сгенерированный SDK.
- Сохраняйте `.github/workflows/hexlet-check.yml` без изменений.

## Agent skills

### Issue tracker

Карты решений, спецификации и задачи ведём в [GitHub Issues](https://github.com/creshka/ai-for-developers-project-387/issues). См. [правила работы с трекером](docs/agents/issue-tracker.md).

### Triage labels

Для разбора задач используем [пять стандартных меток](docs/agents/triage-labels.md) из `mattpocock/skills`.

### Domain docs

У календаря один предметный контекст. Словарь хранится в `GLOSSARY.md`, решения — в `docs/adr/`. См. [правила работы с документацией](docs/agents/domain.md).
