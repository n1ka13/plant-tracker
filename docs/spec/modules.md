# 3. Модулі

## Структура

```
prisma/
  schema.prisma
  migrations/
  seed.js
prisma.config.js
docker-compose.yml
.env.example
vitest.config.js
stryker.config.json
vitest.mutation.config.js
tsconfig.json
packages/
  overview/                (бібліотека @plant-tracker/overview, TypeScript)
    package.json
    src/       index.ts  types.ts  overview.ts  schedule.ts  calendar.ts  dates.ts
    tests/     overview.test.ts  schedule.test.ts
scripts/
  load/                    (навантаження, профіль, EXPLAIN — розділ 11)
src/
  server.js
  app.js
  config.js
  error-handler.js
  db/
    database.js
  shared/
    context.js
    dates.js
    errors.js
  generated/prisma/        (генерується, не в git)
  modules/
    system/    system.routes.js
    users/     users.hook.js      users.service.js     users.repository.js
    plants/    plants.routes.js   plants.service.js    plants.repository.js
    care/      care.routes.js     care.service.js      care.repository.js
    overview/  overview.routes.js overview.service.js  overview.repository.js
tests/
  helpers/
  unit/
  integration/
  e2e/
```

## Шари

```mermaid
flowchart LR
  http["routes / hook (HTTP)"] --> service["service (логіка)"] --> repository["repository (збереження)"] --> db["db (ресурс БД)"]
```

Суцільна стрілка означає імпорт. Пунктир означає те, що `app.js` передає в сервіс: сервіс `plants` у сервіс `care` і бібліотеку overview у сервіс `overview`. `server.js` створює клієнт БД, підключається до бази і передає клієнт у `app.js`, а `app.js` передає його в репозиторії.

| Шар        | Файли                      | Знає про                                                                                                                 | Не знає про               |
| ---------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| HTTP       | `*.routes.js`, `*.hook.js` | Fastify, схеми запитів, коди статусів                                                                                    | БД, Prisma                |
| Логіка     | `*.service.js`             | правила зі spec, доступ, користувача з контексту, сервіси інших модулів                                                  | HTTP, Prisma, SQL         |
| Збереження | `*.repository.js`          | запити Prisma, транзакції, коди помилок Prisma; клієнт БД отримує через `app.js`                                         | HTTP, логіку, інші модулі |
| Ресурс БД  | `src/db/`                  | створення клієнта і пулу, таймаут, підключення на старті, логування запитів, збій з'єднання → `DatabaseUnavailableError` | модулі                    |

Логіка overview (наступна дата догляду, списки «сьогодні» і «прострочено», сортування і підсумки статистики за правилами 5, 6, 11 і 12) лежить не в модулі, а в бібліотеці `packages/overview`. У модулі `overview` лишились HTTP-шар, тонкий сервіс, який бере користувача з контексту і викликає бібліотеку, і репозиторій, який для бібліотеки читає БД.

## Контекст запиту

`src/shared/context.js` тримає контекст через AsyncLocalStorage: `bpId`, `logger` (прив'язаний до `bpId`) і `user`. Контекст створює один хук на початку запиту, а хук `users` додає користувача. Сервіси, репозиторії і логування БД читають усе з контексту, без додаткових параметрів.

## Модулі

| Модуль     | Відповідальність                                                                                                                                                              | Залежить від |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `system`   | `/health` і `/version`, без БД                                                                                                                                                | —            |
| `users`    | користувачі в БД; хук, який перевіряє `X-User-Id` і кладе користувача в контекст                                                                                              | —            |
| `plants`   | рослини: створення, перегляд, зміна, видалення, перевірка власника                                                                                                            | —            |
| `care`     | відмітки догляду: додати, переглянути, видалити                                                                                                                               | `plants`     |
| `overview` | сьогодні, прострочені, статистика: сервіс викликає бібліотеку overview, власний репозиторій тільки для читання одним запитом читає таблиці `Plant` і `CareEvent` (правило 19) | —            |
| `db`       | ресурс БД, а не модуль предметної області                                                                                                                                     | `shared`     |
| `shared`   | контекст, дати за Києвом, класи помилок                                                                                                                                       | —            |

```mermaid
flowchart LR
  server[server.js] --> db[db]
  server --> app[app.js]
  app --> system & users & plants & care & overview
  app --> library["@plant-tracker/overview"]
  care -.-> plants
  overview -.-> library
```

Суцільна стрілка означає імпорт. Пунктир означає те, що `app.js` передає в сервіс: сервіс `plants` у сервіс `care` і бібліотеку overview у сервіс `overview`.

Зміна порівняно з лабою 1: `overview` більше не отримує сервіси `plants` і `care`, а має власний репозиторій тільки для читання (ADR 0007). Він читає таблиці, якими керують `plants` і `care`, але нічого в них не змінює. У лабі 5 розрахунки overview винесено в бібліотеку (ADR 0012), а читання стало одним запитом без транзакції (ADR 0013).

## Бібліотека overview

- Пакет `@plant-tracker/overview` у `packages/overview` (npm workspaces), код на TypeScript. Застосунок підключає його як залежність і бере тільки те, що експортує `src/index.ts`.
- Бібліотека не знає про БД, Prisma, Fastify, контекст запиту і часовий пояс: сховище і календар їй передають ззовні, користувача — параметром.

| Що експортує                          | Призначення                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createOverview({ store, calendar })` | створює `Overview` з методами `today(userId)` і `stats(userId)`                                                                                         |
| `OverviewStore` (порт)                | `loadDue(userId)` — рослини й дата останньої відмітки кожного типу; `loadStats(userId, from, to)` — те саме і кількість відміток кожного типу за період |
| `Calendar` (порт)                     | `today()` — сьогоднішня дата; `dateOf(moment)` — дата моменту часу                                                                                      |
| `createZonedCalendar(timeZone)`       | готова реалізація `Calendar` для часового поясу                                                                                                         |
| типи результатів                      | `TodayOverview`, `StatsOverview`, `DueItem`, `OverdueItem`, `PlantStats`                                                                                |

- Сховище `overview.repository.js` (Prisma) лежить у застосунку. Календар `createZonedCalendar` — реалізація за замовчуванням із бібліотеки, застосунок передає лише часовий пояс `"Europe/Kyiv"`. З'єднує їх `app.js`.
- TypeScript працює без окремої компіляції: Node прибирає типи сам, esbuild і Vitest розуміють `.ts`. Типи перевіряє `tsc --noEmit` у суворому режимі (`strict`, `erasableSyntaxOnly`) в `make check`. Версія TypeScript — 6, бо dependency-cruiser 18 не читає `.ts` з TypeScript 7.0.

## Правила залежностей

1. Модулі не імпортують один одного. Сервіс іншого модуля передається через `app.js`, тільки за пунктирною стрілкою вище.
2. Модуль може імпортувати тільки файли свого модуля, `shared/` і пакети з `node_modules`.
3. `shared/` не імпортує нічого з `src/`, крім себе.
4. Модулі імпортує тільки `app.js`.
5. HTTP-шар не імпортує репозиторії. Сервіси й репозиторії не імпортують HTTP-шар і Fastify. Репозиторії не імпортують сервіси.
6. Клієнт Prisma (`src/generated/`), пакети `@prisma/*` і `pg` імпортує тільки `src/db/`.
7. `src/db/` імпортує тільки `server.js`.
8. Циклічних залежностей немає.
9. Код бібліотеки (`packages/overview/src/`) імпортує тільки власні файли.
10. Бібліотеку імпортує тільки `app.js`.
11. Застосунок бере з бібліотеки тільки `packages/overview/src/index.ts`.

Ці правила перевіряє dependency-cruiser (`.dependency-cruiser.cjs`, команда `make audit`) для `src/` і `packages/`.
