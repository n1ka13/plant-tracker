https://github.com/n1ka13/plant-tracker, працюю в гілці features, в main мерджу через PR, наступний буде #12

коротко про проєкт: апі трекера догляду за кімнатними рослинами, фронту немає. node 26, javascript esm, fastify 5, pino (логи вже пишуться синхронно), prisma 7 + postgresql 17 в докері на 55432 (тестова база на 55433), vitest, esbuild збирає все в dist/server.js. модулі users, plants, care, overview, шари routes, services, repositories, залежності вже передаються через фабрики типу createOverviewRepository({ db }), межі модулів перевіряє dependency-cruiser. юзер передається заголовком X-User-Id, в seed є 1 Nika і 2 Test. makefile: check, run, build, audit, db-up, migrate, seed, test-db, test, mutation. pre-commit хук запускає make check, commit-msg запускає commitlint. є CI на github actions (jobs commits, check, audit, test), на main стоїть ruleset: тільки через PR із зеленим CI, мерджу merge commit-ом зі стандартним повідомленням Merge pull request #N from n1ka13/features. staging на render free + neon, автодеплой після зеленого CI, /version віддає sha коміта. документи: spec.md (розділи 1–10), standards/, adr 0001–0011 (наступний 0012), аудит в docs/audits/labN/, DEFENSE в docs/defense/labN/DEFENSE.md (його пишу сама), промпти в ai/labN/prompts.md

умова лаби:
Мета: знайти боттлнеки за даними з реально запущеної системи, а потім винести найвразливіший модуль в окрему бібліотеку з DI.
Що зробити:
• spec.md: сценарії навантаження (типова робота сервісу).
• (Фронт) Lighthouse / PageSpeed / web-vitals: знайти проблеми.
• Профайлер + навантажувальний тест: базова лінія, p50/p95/p99, повтори/розкид, CPU vs очікування, RAM. Аналіз БД: EXPLAIN ANALYZE, індекси, кількість рядків.
• За даними — визначити найвразливіший модуль, винести в окрему бібліотеку: залежності (БД/ресурси) через DI; рефакторинг; типізований публічний контракт (JS → TS).
• Аудит: висновки про боттлнеки проти реальних цифр; базовий модуль не знає про реалізації; топ-3.
• DEFENSE.md + adr/ на межі модуля й дизайн DI; make load / make profile + /version.
Ознаки відмінного виконання: справжні виміри з базовою лінією та перцентилями; боттлнек локалізовано й захищено; модуль винесено з чистим DI й типізованим контрактом; прогін відтворюваний.

міряти думаю локально, а не на staging, бо render free засинає і там один слабкий інстанс. фронту немає, тому lighthouse напевно просто позначу як не застосовується, скажи чи так можна. підозрюю що найслабше місце overview, бо він читає всі рослини і всі події юзера і рахує розклад, але хочу щоб це вийшло з замірів, а не я наперед вирішила.

спочатку дай короткий план: чим навантажувати і профілювати з мінімумом нових залежностей, як нагенерувати даних щоб навантаження було схоже на правду, що саме виносимо і як ts вписати в наш білд, лінт і тести. де є вибір дай варіанти з плюсами і мінусами, вирішу сама. потім веди по одному кроку: що зробити, код, команда, що я маю побачити, і чекай мого ок. код без коментарів, все роблю руками сама

все як радиш. дані і суміш ок, заміри 3 с розігріву + 10 с, 5 повторів. по г1 спершу перевір на маленькому пакеті, що node, тести і білд працюють з ts через workspaces
давай крок 1

все ок

далі

```text
veronikadunaeva@MacBook-Air-Veronika plant-tracker % make load-db
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        2.7s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
NOTICE:  database "plant_tracker_load" does not exist, skipping
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 4.1
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
veronikadunaeva@MacBook-Air-Veronika plant-tracker % docker compose exec -T db psql -U plant -d plant_tracker_load -c 'SELECT count(*) AS events, md5(array_agg(("plantId", type, date) ORDER BY id)::text) AS checksum FROM "CareEvent"'
 events |             checksum
--------+----------------------------------
 617023 | e9b3afb0fc09f12ae0a52bd703c8fac2
(1 row)

veronikadunaeva@MacBook-Air-Veronika plant-tracker % docker compose exec -T db psql -U plant -d plant_tracker_load -c '\di'
docker compose exec -T db psql -U plant -d plant_tracker_load -c 'SELECT p."userId", count(DISTINCT p.id) AS plants, count(e.id) AS events FROM "Plant" p LEFT JOIN "CareEvent" e ON e."plantId" = p.id WHERE p."userId" IN (2010, 2100, 2500) GROUP BY 1'
                               List of relations
 Schema |              Name               | Type  | Owner |       Table
--------+---------------------------------+-------+-------+--------------------
 public | CareEvent_pkey                  | index | plant | CareEvent
 public | CareEvent_plantId_date_id_idx   | index | plant | CareEvent
 public | CareEvent_plantId_type_date_key | index | plant | CareEvent
 public | Plant_pkey                      | index | plant | Plant
 public | Plant_userId_idx                | index | plant | Plant
 public | User_pkey                       | index | plant | User
 public | _data_migrations_pkey           | index | plant | _data_migrations
 public | _prisma_migrations_pkey         | index | plant | _prisma_migrations
(8 rows)

 userId | plants | events
--------+--------+--------
   2010 |     10 |    881
   2100 |    100 |   7988
   2500 |    500 |  43160
(3 rows)

veronikadunaeva@MacBook-Air-Veronika plant-tracker %
```

```text
version 650bc0b
Н2. Типовий день | звичайні | 10 | GET /plants/:plantId/care | p50 4.5 | p95 12.1 (11.7–12.4) | p99 16.6 | 223/с | помилки 0
Н2. Типовий день | звичайні | 10 | POST /plants/:plantId/care | p50 5.4 | p95 15.7 (15.5–16.2) | p99 21.3 | 232.5/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /plants | p50 3.4 | p95 10.8 (9.5–11.7) | p99 15 | 298.7/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /overview/today | p50 6.6 | p95 15.1 (14.2–15.7) | p99 20.3 | 606.2/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /overview/stats | p50 7.7 | p95 17.9 (16.7–18.6) | p99 22.7 | 154.8/с | помилки 0
Н2. Типовий день | звичайні | 10 | усі запити | p50 5.7 | p95 14.6 (14.1–15) | p99 19.6 | 1515.2/с | помилки 0
saved docs/audits/lab5/load/650bc0b-dirty.md
```

```text
veronikadunaeva@MacBook-Air-Veronika plant-tracker % caffeinate -dimsu make load
npm run build

> plant-tracker@1.0.0 build
> esbuild src/server.js --bundle --platform=node --format=esm --outfile=dist/server.js --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"


  dist/server.js  6.5mb ⚠️

⚡ Done in 95ms
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 3.5
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/run.js
version c662720
Н1. Базова лінія | звичайні | 1 | GET /plants | p50 4.2 | p95 7.1 (7–7.3) | p99 10.6 | 218.4/с | помилки 0
Н1. Базова лінія | звичайні | 1 | GET /plants/:plantId/care | p50 5.8 | p95 9.5 (9–10) | p99 11.5 | 162/с | помилки 0
Н1. Базова лінія | звичайні | 1 | GET /overview/today | p50 7.1 | p95 14.9 (14.3–15.2) | p99 23.7 | 124.1/с | помилки 0
Н1. Базова лінія | звичайні | 1 | GET /overview/stats | p50 8.1 | p95 18.3 (17.9–18.7) | p99 29.3 | 106.4/с | помилки 0
Н1. Базова лінія | звичайні | 1 | POST /plants/:plantId/care | p50 5.6 | p95 15.9 (15.3–16) | p99 19.3 | 125.9/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /plants | p50 3.3 | p95 10.8 (9.7–11) | p99 14.8 | 310.3/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /plants/:plantId/care | p50 4.4 | p95 12 (11.2–12.3) | p99 16.2 | 229.4/с | помилки 0
Н2. Типовий день | звичайні | 10 | POST /plants/:plantId/care | p50 5.3 | p95 15.2 (15.2–15.5) | p99 20.5 | 243.9/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /overview/today | p50 6.4 | p95 14.2 (14–14.9) | p99 19.5 | 629.8/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /overview/stats | p50 7.5 | p95 16.2 (16–16.7) | p99 20.9 | 159.5/с | помилки 0
Н2. Типовий день | звичайні | 10 | усі запити | p50 5.5 | p95 14 (13.9–14.3) | p99 18.7 | 1573.5/с | помилки 0
Н3. Обсяг даних | 10 рослин | 1 | GET /plants | p50 4.5 | p95 6 (5.9–6) | p99 6.9 | 215.5/с | помилки 0
Н3. Обсяг даних | 10 рослин | 1 | GET /plants/:plantId/care | p50 5.8 | p95 9.7 (9.6–9.7) | p99 12.5 | 162/с | помилки 0
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/today | p50 7.2 | p95 11.5 (11.4–11.5) | p99 13.7 | 123.7/с | помилки 0
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/stats | p50 8.1 | p95 13.9 (13.7–14) | p99 15.7 | 109.7/с | помилки 0
Н3. Обсяг даних | 100 рослин | 1 | GET /plants | p50 5.3 | p95 7.7 (7.2–8.1) | p99 9.8 | 187.4/с | помилки 0
Н3. Обсяг даних | 100 рослин | 1 | GET /plants/:plantId/care | p50 6.1 | p95 10 (9.8–10.1) | p99 11.8 | 153.8/с | помилки 0
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/today | p50 10.8 | p95 14.4 (13.9–15.7) | p99 17 | 92.5/с | помилки 0
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/stats | p50 14.6 | p95 19 (18.7–19) | p99 21.7 | 69.8/с | помилки 0
Н3. Обсяг даних | 500 рослин | 1 | GET /plants | p50 5.5 | p95 6.7 (6.6–6.9) | p99 7.4 | 181/с | помилки 0
Н3. Обсяг даних | 500 рослин | 1 | GET /plants/:plantId/care | p50 6 | p95 9.9 (9.7–9.9) | p99 11.7 | 156.8/с | помилки 0
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/today | p50 13.8 | p95 16.9 (16.5–17.1) | p99 18.2 | 71.3/с | помилки 0
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/stats | p50 19 | p95 22 (21.3–22.4) | p99 22.8 | 52.7/с | помилки 0
saved docs/audits/lab5/load/c662720.md
veronikadunaeva@MacBook-Air-Veronika plant-tracker %
```

```text
veronikadunaeva@MacBook-Air-Veronika plant-tracker % caffeinate -dimsu make profile SCENARIOS=n3
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 3.6
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/run.js --profile n3
version 51f286a
Н3. Обсяг даних | 10 рослин | 1 | GET /plants | p50 4.2 | p95 6.2 (6.2–6.4) | p99 7.5 | 222.5/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /plants/:plantId/care | p50 5.6 | p95 9 (8.3–9) | p99 10.7 | 172.4/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/today | p50 7 | p95 11.5 (11.3–11.7) | p99 13.4 | 130.2/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/stats | p50 8.3 | p95 13.9 (13.5–14.2) | p99 15.5 | 107.1/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /plants | p50 5.2 | p95 6.8 (6.5–7) | p99 9.3 | 196.7/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /plants/:plantId/care | p50 5.9 | p95 9.5 (9.2–9.6) | p99 11.1 | 162.7/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/today | p50 10.7 | p95 14.4 (14–14.4) | p99 17.5 | 93.2/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/stats | p50 13.5 | p95 18.4 (18–18.8) | p99 20.9 | 74.1/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /plants | p50 5.4 | p95 6.5 (6.4–6.6) | p99 7.3 | 184.7/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /plants/:plantId/care | p50 6 | p95 9.4 (9.1–9.7) | p99 11.2 | 163.4/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/today | p50 13.3 | p95 15.3 (15.1–15.8) | p99 16.4 | 74.6/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/stats | p50 18.4 | p95 21.1 (20.6–21.3) | p99 22.2 | 54.2/с | помилки 0 | повторів 5
# Профіль: 51f286a, Н3. Обсяг даних

## Процес

- Тривалість навантаження: 782.5 с, запитів: 107083.
- CPU: 375.9 с, тобто 48% одного ядра; 3.51 мс CPU на запит.
- Затримка event loop: p50 10.11 мс, p99 12.31 мс, максимум 50.5 мс.
- Пам'ять: rss на старті навантаження 118 МБ, пік 302 МБ; пік heapUsed 116 МБ.

## Де витрачено CPU (за CPU-профілем)

Зайнятий час: 33.9% від усього часу профілю.

| Частина | Частка часу |
| --- | --- |
| (idle) | 66.1% |
| src/generated (Prisma Client) | 12.1% |
| Node.js (вбудоване) | 7.7% |
| fastify | 3.4% |
| src/modules/overview | 2.4% |
| src (інше) | 1.4% |
| pg | 1.4% |
| (garbage collector) | 1.3% |
| (program) | 0.9% |
| pg-protocol | 0.8% |
| src/modules/care | 0.7% |
| @prisma/adapter-pg | 0.5% |
| інше, кожне менше 0.5% | 1.3% |

## Топ 15 функцій за власним часом

| Функція | Частка зайнятого часу |
| --- | --- |
| `serialize node_modules/fastify/lib/reply.js:1086` | 9.3% |
| `vp src/generated/prisma/runtime/client.js:15` | 4.3% |
| `Hn src/generated/prisma/runtime/client.js:15` | 3.9% |
| `writeString :0` | 3.8% |
| `utf8Slice :0` | 3.6% |
| `Oe src/generated/prisma/runtime/client.js:14` | 3.4% |
| `toDateString src/modules/overview/overview.repository.js:7` | 3.1% |
| `addDays src/shared/dates.js:22` | 2.6% |
| `(анонімна) src/generated/prisma/runtime/client.js:15` | 2.3% |
| `toString node:buffer:970` | 2.2% |
| `Zs src/generated/prisma/runtime/client.js:15` | 1.9% |
| `Ae src/generated/prisma/runtime/client.js:15` | 1.8% |
| `toEvent src/modules/care/care.repository.js:7` | 1.8% |
| `writev :0` | 1.8% |
| `Tp src/generated/prisma/runtime/client.js:15` | 1.7% |

## Час запиту: БД і решта (за логами, середні; тривалість запиту до БД у логах округлена до 1 мс)

| Маршрут | Запитів | Відповідь, мс | Запити до БД, мс | Решта, мс |
| --- | --- | --- | --- | --- |
| GET /plants | 39327 | 3.3 | 2.6 | 0.6 |
| GET /plants/:id/care | 32554 | 4.2 | 3.2 | 1 |
| GET /overview/today | 19650 | 8.1 | 5.3 | 2.9 |
| GET /overview/stats | 15550 | 10.7 | 7.2 | 3.5 |

saved docs/audits/lab5/profile/51f286a-n3.md
```

```text
caffeinate -dimsu make profile
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 3.7
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/run.js --profile n2
version 51f286a
Н2. Типовий день | звичайні | 10 | GET /plants/:plantId/care | p50 4.4 | p95 12 (11–12.8) | p99 16.7 | 226.4/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | POST /plants/:plantId/care | p50 5.4 | p95 15.7 (15.4–16.6) | p99 20.2 | 238.4/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /overview/today | p50 6.5 | p95 14.5 (14–15) | p99 19.3 | 617.9/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /plants | p50 3.4 | p95 11 (10–11.1) | p99 15.1 | 304.1/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /overview/stats | p50 7.7 | p95 16.6 (16.4–17.1) | p99 21.3 | 157.3/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | усі запити | p50 5.6 | p95 14.2 (14–14.9) | p99 19 | 1544.7/с | помилки 0 | повторів 5
# Профіль: 51f286a, Н2. Типовий день

## Процес

- Тривалість навантаження: 65.2 с, запитів: 101781.
- CPU: 75.9 с, тобто 117% одного ядра; 0.75 мс CPU на запит.
- Затримка event loop: p50 10.03 мс, p99 11.62 мс, максимум 34.67 мс.
- Пам'ять: rss на старті навантаження 123 МБ, пік 283 МБ; пік heapUsed 122 МБ.

## Де витрачено CPU (за CPU-профілем)

Зайнятий час: 93% від усього часу профілю.

| Частина | Частка часу |
| --- | --- |
| src/generated (Prisma Client) | 34.6% |
| Node.js (вбудоване) | 26.9% |
| (idle) | 7% |
| pg | 4.6% |
| src/modules/overview | 4.1% |
| src (інше) | 4% |
| fastify | 4% |
| (garbage collector) | 3.5% |
| (program) | 2.3% |
| pg-protocol | 2% |
| @prisma/adapter-pg | 1.5% |
| src/modules/care | 1.3% |
| pino | 1.1% |
| pg-types | 0.7% |
| pg-pool | 0.7% |
| інше, кожне менше 0.5% | 1.9% |

## Топ 15 функцій за власним часом

| Функція | Частка зайнятого часу |
| --- | --- |
| `Hn src/generated/prisma/runtime/client.js:15` | 6.1% |
| `writeString :0` | 3.8% |
| `serialize node_modules/fastify/lib/reply.js:1086` | 3.7% |
| `utf8Slice :0` | 3.1% |
| `writev :0` | 2.8% |
| `addDays src/shared/dates.js:22` | 2.6% |
| `vp src/generated/prisma/runtime/client.js:15` | 2.6% |
| `(анонімна) src/generated/prisma/runtime/client.js:15` | 2.5% |
| `toDateString src/modules/overview/overview.repository.js:7` | 2.3% |
| `Oe src/generated/prisma/runtime/client.js:14` | 2.2% |
| `runMicrotasks :0` | 1.9% |
| `cloneQueryConfig node_modules/pg/lib/utils.js:171` | 1.8% |
| `Zs src/generated/prisma/runtime/client.js:15` | 1.8% |
| `toString node:buffer:970` | 1.7% |
| `writeBuffer :0` | 1.6% |

## Час запиту: БД і решта (за логами, середні; тривалість запиту до БД у логах округлена до 1 мс)

| Маршрут | Запитів | Відповідь, мс | Запити до БД, мс | Решта, мс |
| --- | --- | --- | --- | --- |
| GET /overview/today | 40805 | 5.7 | 3.6 | 2.1 |
| POST /plants/:id/care | 15712 | 4.8 | 4.3 | 0.6 |
| GET /plants | 20145 | 2.4 | 2.4 | 0 |
| GET /plants/:id/care | 14857 | 3.5 | 3.4 | 0.1 |
| GET /overview/stats | 10260 | 7 | 4.9 | 2.2 |

saved docs/audits/lab5/profile/51f286a-n2.md
```

```text
make explain
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 3.7
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
mkdir -p docs/audits/lab5/explain
docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql > /dev/null
docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql | sed -E 's/\{[0-9,]{40,}\}/{…}/' | tee docs/audits/lab5/explain/$(git rev-parse --short HEAD).txt
== Кількість рядків
 users | plants | care_events
-------+--------+-------------
   203 |   7218 |      617023

== Пробні користувачі
 userId | plants | care_events
--------+--------+-------------
   2010 |     10 |         881
   2100 |    100 |        7988
   2500 |    500 |       43160

== Індекси
 table_name |           index_name            |  size
------------+---------------------------------+--------
 CareEvent  | CareEvent_pkey                  | 13 MB
 CareEvent  | CareEvent_plantId_date_id_idx   | 19 MB
 CareEvent  | CareEvent_plantId_type_date_key | 19 MB
 Plant      | Plant_pkey                      | 176 kB
 Plant      | Plant_userId_idx                | 72 kB
 User       | User_pkey                       | 16 kB

Output format is unaligned.
== З1. Користувач (2500)
QUERY PLAN
Limit  (cost=0.00..4.54 rows=1 width=14) (actual time=0.009..0.009 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on "User"  (cost=0.00..4.54 rows=1 width=14) (actual time=0.008..0.008 rows=1 loops=1)
        Filter: (id = 2500)
        Rows Removed by Filter: 202
        Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.014 ms
Execution Time: 0.012 ms
== З11. Рослини користувача (2500)
QUERY PLAN
Sort  (cost=45.45..46.70 rows=500 width=76) (actual time=0.061..0.076 rows=500 loops=1)
  Sort Key: id
  Sort Method: quicksort  Memory: 70kB
  Buffers: shared hit=9
  ->  Index Scan using "Plant_userId_idx" on "Plant"  (cost=0.28..23.03 rows=500 width=76) (actual time=0.004..0.036 rows=500 loops=1)
        Index Cond: ("userId" = 2500)
        Buffers: shared hit=9
Planning:
  Buffers: shared hit=18
Planning Time: 0.023 ms
Execution Time: 0.093 ms
== З12. Останні дати, 10 рослин (2010)
QUERY PLAN
GroupAggregate  (cost=0.42..1793.39 rows=1069 width=12) (actual time=0.021..0.143 rows=15 loops=1)
  Group Key: "plantId", type
  Buffers: shared hit=13
  ->  Index Only Scan using "CareEvent_plantId_type_date_key" on "CareEvent"  (cost=0.42..1774.37 rows=1111 width=12) (actual time=0.007..0.092 rows=881 loops=1)
        Index Cond: ("plantId" = ANY ('{…}'::integer[]))
        Heap Fetches: 881
        Buffers: shared hit=13
Planning:
  Buffers: shared hit=17
Planning Time: 0.042 ms
Execution Time: 0.153 ms
== З12. Останні дати, 100 рослин (2100)
QUERY PLAN
HashAggregate  (cost=4627.99..4693.00 rows=6501 width=12) (actual time=1.368..1.399 rows=164 loops=1)
  Group Key: "plantId", type
  Batches: 1  Memory Usage: 225kB
  Buffers: shared hit=85
  ->  Bitmap Heap Scan on "CareEvent"  (cost=502.16..4563.05 rows=8659 width=12) (actual time=0.186..0.620 rows=7988 loops=1)
        Recheck Cond: ("plantId" = ANY ('{…}'::integer[]))
        Heap Blocks: exact=52
        Buffers: shared hit=85
        ->  Bitmap Index Scan on "CareEvent_plantId_date_id_idx"  (cost=0.00..499.75 rows=8659 width=0) (actual time=0.180..0.180 rows=7988 loops=1)
              Index Cond: ("plantId" = ANY ('{…}'::integer[]))
              Buffers: shared hit=33
Planning:
  Buffers: shared hit=2
Planning Time: 0.084 ms
Execution Time: 1.412 ms
== З12. Останні дати, 500 рослин (2500)
QUERY PLAN
HashAggregate  (cost=7255.38..7390.20 rows=13482 width=12) (actual time=7.402..7.499 rows=808 loops=1)
  Group Key: "plantId", type
  Batches: 1  Memory Usage: 465kB
  Buffers: shared hit=445
  ->  Bitmap Heap Scan on "CareEvent"  (cost=2358.98..6933.58 rows=42907 width=12) (actual time=1.011..3.373 rows=43160 loops=1)
        Recheck Cond: ("plantId" = ANY ('{…}'::integer[]))
        Heap Blocks: exact=276
        Buffers: shared hit=445
        ->  Bitmap Index Scan on "CareEvent_plantId_date_id_idx"  (cost=0.00..2347.00 rows=42907 width=0) (actual time=0.989..0.989 rows=43160 loops=1)
              Index Cond: ("plantId" = ANY ('{…}'::integer[]))
              Buffers: shared hit=169
Planning:
  Buffers: shared hit=2
Planning Time: 0.340 ms
Execution Time: 7.536 ms
== З13. Відмітки за 30 днів, 500 рослин (2500)
QUERY PLAN
HashAggregate  (cost=5203.35..5224.47 rows=2112 width=16) (actual time=0.882..0.947 rows=783 loops=1)
  Group Key: "plantId", type
  Batches: 1  Memory Usage: 177kB
  Buffers: shared hit=851
  ->  Index Scan using "CareEvent_plantId_date_id_idx" on "CareEvent"  (cost=0.42..5186.22 rows=2284 width=8) (actual time=0.012..0.628 rows=2319 loops=1)
        Index Cond: (("plantId" = ANY ('{…}'::integer[])) AND (date >= '2026-11-16'::date) AND (date <= '2026-12-15'::date))
        Buffers: shared hit=851
Planning:
  Buffers: shared hit=13
Planning Time: 0.382 ms
Execution Time: 0.977 ms
```

беру в1. правило 19 тоді переформулюй так, що overview читає все одним запитом, а один запит у postgres і так бачить один знімок бази, тому окрема транзакція не потрібна. і глянь, чи є adr про транзакцію overview, його тоді теж треба позначити

і по порядку: якщо спершу виносимо, а потім виправляємо, то щоб «після» показувало саме виправлення, давай після винесення я прожену make load SCENARIOS=n3, а повний make load уже після виправлення. давай крок 8

далі

```text
veronikadunaeva@MacBook-Air-Veronika plant-tracker % make load SCENARIOS=n3
npm run build

> plant-tracker@1.0.0 build
> esbuild src/server.js --bundle --platform=node --format=esm --outfile=dist/server.js --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"

dist/server.js  6.5mb ⚠️

⚡ Done in 118ms
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 4.4
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/run.js n3
version f53078e
Н3. Обсяг даних | 10 рослин | 1 | GET /plants | p50 4.5 | p95 6.5 (6.2–7.1) | p99 8.5 | 210.5/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /plants/:plantId/care | p50 5.8 | p95 9.6 (9.4–10.1) | p99 12.5 | 161.9/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/today | p50 7.3 | p95 11.8 (11.6–12.4) | p99 14.6 | 123.4/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/stats | p50 8.9 | p95 15.1 (14.3–15.2) | p99 17.2 | 103/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /plants | p50 5.4 | p95 8.2 (8–8.2) | p99 11.9 | 182.1/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /plants/:plantId/care | p50 6 | p95 10 (9.7–10.8) | p99 12.3 | 156.9/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/today | p50 10.6 | p95 15.2 (14.7–17.8) | p99 19.7 | 92.9/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/stats | p50 13.6 | p95 18.9 (17.1–21) | p99 21.6 | 73.7/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /plants | p50 5.4 | p95 6.8 (6.7–6.9) | p99 7.9 | 184/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /plants/:plantId/care | p50 6.1 | p95 10.4 (10–11) | p99 13.5 | 153.3/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/today | p50 13.6 | p95 15.9 (15.4–16.9) | p99 17.7 | 72.8/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/stats | p50 18.5 | p95 22.6 (21.5–25.6) | p99 35.1 | 52.4/с | помилки 0 | повторів 5
saved docs/audits/lab5/load/f53078e.md
```

```text
veronikadunaeva@MacBook-Air-Veronika plant-tracker % make load
npm run build

> plant-tracker@1.0.0 build
> esbuild src/server.js --bundle --platform=node --format=esm --outfile=dist/server.js --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"


  dist/server.js  6.5mb ⚠️

⚡ Done in 115ms
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 4
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/run.js
version cb70736
Н1. Базова лінія | звичайні | 1 | GET /plants | p50 4.6 | p95 8.4 (8–9.2) | p99 11.5 | 197.4/с | помилки 0 | повторів 5
Н1. Базова лінія | звичайні | 1 | GET /plants/:plantId/care | p50 6.2 | p95 10.2 (9.7–10.3) | p99 12.6 | 152.2/с | помилки 0 | повторів 5
Н1. Базова лінія | звичайні | 1 | GET /overview/today | p50 5.2 | p95 10.9 (10.3–11.7) | p99 16.5 | 172.5/с | помилки 0 | повторів 5
Н1. Базова лінія | звичайні | 1 | GET /overview/stats | p50 5.5 | p95 11.4 (11–12.6) | p99 19.3 | 158.6/с | помилки 0 | повторів 5
Н1. Базова лінія | звичайні | 1 | POST /plants/:plantId/care | p50 6.3 | p95 17.2 (16.8–19.1) | p99 23.4 | 116.7/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /overview/stats | p50 4 | p95 12.4 (11.8–13.3) | p99 16.7 | 200.2/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /overview/today | p50 3.7 | p95 11.7 (11.4–13.2) | p99 15.8 | 794.1/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /plants | p50 3.4 | p95 11.2 (10.9–11.9) | p99 15.4 | 393.9/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | POST /plants/:plantId/care | p50 5.5 | p95 15.3 (15–19.6) | p99 20.7 | 305.4/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /plants/:plantId/care | p50 4.5 | p95 12.5 (11.8–13.7) | p99 16.1 | 293.2/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | усі запити | p50 4.1 | p95 12.6 (12.4–14.4) | p99 16.9 | 1986.8/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /plants | p50 4.7 | p95 7 (6.9–8.9) | p99 10.6 | 207.1/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /plants/:plantId/care | p50 6.1 | p95 10.9 (9.7–11.1) | p99 13.6 | 156.7/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/today | p50 5.1 | p95 8.4 (7–9.4) | p99 12.2 | 187.8/с | помилки 0 | повторів 5
Н3. Обсяг даних | 10 рослин | 1 | GET /overview/stats | p50 6.2 | p95 9.3 (7.7–9.8) | p99 11.2 | 162.8/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /plants | p50 5.5 | p95 8.9 (8.2–9.7) | p99 12.3 | 171.6/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /plants/:plantId/care | p50 6.2 | p95 11.2 (10.3–11.6) | p99 14.5 | 148.5/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/today | p50 7 | p95 9.9 (9.2–10.3) | p99 11.8 | 143.4/с | помилки 0 | повторів 5
Н3. Обсяг даних | 100 рослин | 1 | GET /overview/stats | p50 7.1 | p95 10 (9.2–10.1) | p99 11.6 | 138.3/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /plants | p50 5.4 | p95 7 (6.9–7.3) | p99 10.7 | 181.7/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /plants/:plantId/care | p50 6.3 | p95 10.2 (9.9–11.2) | p99 13 | 150.8/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/today | p50 7.9 | p95 8.4 (8.3–14) | p99 9.3 | 127.7/с | помилки 0 | повторів 5
Н3. Обсяг даних | 500 рослин | 1 | GET /overview/stats | p50 9.5 | p95 10.5 (10.4–11) | p99 11.8 | 103.8/с | помилки 0 | повторів 5
saved docs/audits/lab5/load/cb70736.md
```

```text
veronikadunaeva@MacBook-Air-Veronika plant-tracker % make profile
docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 3.8
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/run.js --profile n2
version cb70736
Н2. Типовий день | звичайні | 10 | GET /overview/today | p50 3.6 | p95 11.3 (11.3–11.4) | p99 15 | 819.3/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /plants | p50 3.3 | p95 10.9 (10.8–11.1) | p99 14.5 | 408.2/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /overview/stats | p50 3.9 | p95 11.7 (11.4–12) | p99 15.5 | 204.9/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | POST /plants/:plantId/care | p50 5.4 | p95 15.2 (14.9–15.3) | p99 19.6 | 316.7/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | GET /plants/:plantId/care | p50 4.3 | p95 11.9 (11.2–13) | p99 15.7 | 303.7/с | помилки 0 | повторів 5
Н2. Типовий день | звичайні | 10 | усі запити | p50 3.9 | p95 12.4 (12.3–12.5) | p99 16.2 | 2052.8/с | помилки 0 | повторів 5
# Профіль: cb70736, Н2. Типовий день

## Процес

- Тривалість навантаження: 65.2 с, запитів: 136737.
- CPU: 76.6 с, тобто 118% одного ядра; 0.56 мс CPU на запит.
- Затримка event loop: p50 10.03 мс, p99 11.98 мс, максимум 41.75 мс.
- Пам'ять: rss на старті навантаження 144 МБ, пік 274 МБ; пік heapUsed 114 МБ.

## Де витрачено CPU (за CPU-профілем)

Зайнятий час: 91.6% від усього часу профілю.

| Частина | Частка часу |
| --- | --- |
| src/generated (Prisma Client) | 28.1% |
| Node.js (вбудоване) | 27.9% |
| (idle) | 8.4% |
| src (інше) | 7.2% |
| fastify | 5.4% |
| pg | 4.2% |
| src/modules/overview | 3.5% |
| (garbage collector) | 3.1% |
| (program) | 2.3% |
| pg-protocol | 1.9% |
| @prisma/adapter-pg | 1.6% |
| src/modules/care | 1.5% |
| pino | 1.2% |
| pg-pool | 0.9% |
| pg-types | 0.7% |
| @prisma/client-runtime-utils | 0.6% |
| інше, кожне менше 0.5% | 1.6% |

## Топ 15 функцій за власним часом

| Функція | Частка зайнятого часу |
| --- | --- |
| `Hn src/generated/prisma/runtime/client.js:15` | 7.2% |
| `serialize node_modules/fastify/lib/reply.js:1086` | 5% |
| `writeString :0` | 4.4% |
| `addDays src/dates.ts:9` | 3.3% |
| `writev :0` | 3.1% |
| `toDateString src/modules/overview/overview.repository.js:6` | 3.1% |
| `utf8Slice :0` | 2.9% |
| `st src/generated/prisma/runtime/client.js:69` | 1.9% |
| `(анонімна) src/generated/prisma/runtime/client.js:15` | 1.9% |
| `toString node:buffer:970` | 1.7% |
| `runMicrotasks :0` | 1.6% |
| `vp src/generated/prisma/runtime/client.js:15` | 1.6% |
| `writeUtf8String :0` | 1.6% |
| `toEvent src/modules/care/care.repository.js:7` | 1.4% |
| `cloneQueryConfig node_modules/pg/lib/utils.js:171` | 1.4% |

## Час запиту: БД і решта (за логами, середні; тривалість запиту до БД у логах округлена до 1 мс)

| Маршрут | Запитів | Відповідь, мс | Запити до БД, мс | Решта, мс |
| --- | --- | --- | --- | --- |
| GET /overview/today | 54813 | 2.8 | 2.7 | 0.1 |
| POST /plants/:id/care | 20998 | 4.8 | 4.2 | 0.7 |
| GET /plants | 27125 | 2.5 | 2.4 | 0.1 |
| GET /plants/:id/care | 20221 | 3.5 | 3.3 | 0.1 |
| GET /overview/stats | 13578 | 3.2 | 3 | 0.2 |

saved docs/audits/lab5/profile/cb70736-n2.md
```

```text
veronikadunaeva@MacBook-Air-Veronika plant-tracker % make explain

docker compose up -d --wait
[+] Running 1/1
 ✔ Container plant-tracker-db-1  Healthy                                                                                        0.5s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
docker compose exec -T db createdb -U plant plant_tracker_load
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load npx prisma migrate deploy
Loaded Prisma config from prisma.config.js.

Prisma schema loaded from prisma/schema.prisma.
Datasource "db": PostgreSQL database "plant_tracker_load", schema "public" at "localhost:55432"

2 migrations found in prisma/migrations

Applying migration `20261207170305_init`
Applying migration `20261210232515_add_data_migrations`

The following migration(s) have been applied:

migrations/
  └─ 20261207170305_init/
    └─ migration.sql
  └─ 20261210232515_add_data_migrations/
    └─ migration.sql

All migrations have been successfully applied.
DATABASE_URL=postgresql://plant:plant@localhost:55432/plant_tracker_load node scripts/load/seed.js
{
  "today": "2026-12-15",
  "seed": 20261215,
  "users": 203,
  "plants": 7218,
  "careEvents": 617023,
  "probeUsers": [
    "2010: 10",
    "2100: 100",
    "2500: 500"
  ],
  "seconds": 3.9
}
cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
mkdir -p docs/audits/lab5/explain
docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql > /dev/null
docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql | sed -E 's/\{[0-9,]{40,}\}/{…}/' | tee docs/audits/lab5/explain/$(git rev-parse --short HEAD).txt
== Кількість рядків
 users | plants | care_events
-------+--------+-------------
   203 |   7218 |      617023

== Пробні користувачі
 userId | plants | care_events
--------+--------+-------------
   2010 |     10 |         881
   2100 |    100 |        7988
   2500 |    500 |       43160

== Індекси
 table_name |           index_name            |  size
------------+---------------------------------+--------
 CareEvent  | CareEvent_pkey                  | 13 MB
 CareEvent  | CareEvent_plantId_date_id_idx   | 19 MB
 CareEvent  | CareEvent_plantId_type_date_key | 19 MB
 Plant      | Plant_pkey                      | 176 kB
 Plant      | Plant_userId_idx                | 72 kB
 User       | User_pkey                       | 16 kB

Output format is unaligned.
== З1. Користувач (2500)
QUERY PLAN
Limit  (cost=0.00..4.54 rows=1 width=14) (actual time=0.011..0.011 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on "User"  (cost=0.00..4.54 rows=1 width=14) (actual time=0.011..0.011 rows=1 loops=1)
        Filter: (id = 2500)
        Rows Removed by Filter: 202
        Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.015 ms
Execution Time: 0.016 ms
== Було: рослини користувача (2500)
QUERY PLAN
Sort  (cost=45.45..46.70 rows=500 width=76) (actual time=0.075..0.093 rows=500 loops=1)
  Sort Key: id
  Sort Method: quicksort  Memory: 70kB
  Buffers: shared hit=9
  ->  Index Scan using "Plant_userId_idx" on "Plant"  (cost=0.28..23.03 rows=500 width=76) (actual time=0.006..0.039 rows=500 loops=1)
        Index Cond: ("userId" = 2500)
        Buffers: shared hit=9
Planning:
  Buffers: shared hit=18
Planning Time: 0.029 ms
Execution Time: 0.110 ms
== Було: останні дати, 10 рослин (2010)
QUERY PLAN
GroupAggregate  (cost=0.42..1408.50 rows=817 width=12) (actual time=0.022..0.140 rows=15 loops=1)
  Group Key: "plantId", type
  Buffers: shared hit=13
  ->  Index Only Scan using "CareEvent_plantId_type_date_key" on "CareEvent"  (cost=0.42..1394.02 rows=841 width=12) (actual time=0.009..0.090 rows=881 loops=1)
        Index Cond: ("plantId" = ANY ('{…}'::integer[]))
        Heap Fetches: 881
        Buffers: shared hit=13
Planning:
  Buffers: shared hit=17
Planning Time: 0.056 ms
Execution Time: 0.157 ms
== Було: останні дати, 100 рослин (2100)
QUERY PLAN
HashAggregate  (cost=4620.15..4683.89 rows=6374 width=12) (actual time=1.332..1.362 rows=164 loops=1)
  Group Key: "plantId", type
  Batches: 1  Memory Usage: 225kB
  Buffers: shared hit=85
  ->  Bitmap Heap Scan on "CareEvent"  (cost=499.85..4557.05 rows=8413 width=12) (actual time=0.170..0.595 rows=7988 loops=1)
        Recheck Cond: ("plantId" = ANY ('{…}'::integer[]))
        Heap Blocks: exact=52
        Buffers: shared hit=85
        ->  Bitmap Index Scan on "CareEvent_plantId_date_id_idx"  (cost=0.00..497.50 rows=8413 width=0) (actual time=0.164..0.164 rows=7988 loops=1)
              Index Cond: ("plantId" = ANY ('{…}'::integer[]))
              Buffers: shared hit=33
Planning:
  Buffers: shared hit=2
Planning Time: 0.098 ms
Execution Time: 1.375 ms
== Було: останні дати, 500 рослин (2500)
QUERY PLAN
HashAggregate  (cost=7261.25..7396.78 rows=13553 width=12) (actual time=7.770..7.871 rows=808 loops=1)
  Group Key: "plantId", type
  Batches: 1  Memory Usage: 465kB
  Buffers: shared hit=445
  ->  Bitmap Heap Scan on "CareEvent"  (cost=2359.04..6937.52 rows=43165 width=12) (actual time=1.005..3.518 rows=43160 loops=1)
        Recheck Cond: ("plantId" = ANY ('{…}'::integer[]))
        Heap Blocks: exact=276
        Buffers: shared hit=445
        ->  Bitmap Index Scan on "CareEvent_plantId_date_id_idx"  (cost=0.00..2347.00 rows=43165 width=0) (actual time=0.983..0.983 rows=43160 loops=1)
              Index Cond: ("plantId" = ANY ('{…}'::integer[]))
              Buffers: shared hit=169
Planning:
  Buffers: shared hit=2
Planning Time: 0.326 ms
Execution Time: 7.905 ms
== Було: відмітки за 30 днів, 500 рослин (2500)
QUERY PLAN
HashAggregate  (cost=5210.45..5231.63 rows=2118 width=16) (actual time=0.917..0.987 rows=783 loops=1)
  Group Key: "plantId", type
  Batches: 1  Memory Usage: 177kB
  Buffers: shared hit=851
  ->  Index Scan using "CareEvent_plantId_date_id_idx" on "CareEvent"  (cost=0.42..5193.27 rows=2290 width=8) (actual time=0.010..0.651 rows=2319 loops=1)
        Index Cond: (("plantId" = ANY ('{…}'::integer[])) AND (date >= '2026-11-16'::date) AND (date <= '2026-12-15'::date))
        Buffers: shared hit=851
Planning:
  Buffers: shared hit=13
Planning Time: 0.391 ms
Execution Time: 1.017 ms
== З11. Огляд одним запитом, 10 рослин (2010)
QUERY PLAN
Sort  (cost=43.10..43.12 rows=7 width=46) (actual time=0.060..0.061 rows=10 loops=1)
  Sort Key: p.id
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=78
  ->  Index Scan using "Plant_userId_idx" on "Plant" p  (cost=0.28..43.00 rows=7 width=46) (actual time=0.015..0.056 rows=10 loops=1)
        Index Cond: ("userId" = 2010)
        Buffers: shared hit=78
        SubPlan 2
          ->  Result  (cost=2.28..2.29 rows=1 width=4) (actual time=0.003..0.003 rows=1 loops=10)
                Buffers: shared hit=40
                InitPlan 1
                  ->  Limit  (cost=0.42..2.28 rows=1 width=4) (actual time=0.003..0.003 rows=1 loops=10)
                        Buffers: shared hit=40
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e  (cost=0.42..135.88 rows=73 width=4) (actual time=0.003..0.003 rows=1 loops=10)
                              Index Cond: (("plantId" = p.id) AND (type = 'water'::"CareType"))
                              Heap Fetches: 10
                              Buffers: shared hit=40
        SubPlan 4
          ->  Result  (cost=2.64..2.65 rows=1 width=4) (actual time=0.002..0.002 rows=1 loops=10)
                Buffers: shared hit=35
                InitPlan 3
                  ->  Limit  (cost=0.42..2.64 rows=1 width=4) (actual time=0.001..0.001 rows=0 loops=10)
                        Buffers: shared hit=35
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e_1  (cost=0.42..31.46 rows=14 width=4) (actual time=0.001..0.001 rows=0 loops=10)
                              Index Cond: (("plantId" = p.id) AND (type = 'fertilize'::"CareType"))
                              Heap Fetches: 5
                              Buffers: shared hit=35
Planning:
  Buffers: shared hit=5
Planning Time: 0.079 ms
Execution Time: 0.071 ms
== З11. Огляд одним запитом, 100 рослин (2100)
QUERY PLAN
Sort  (cost=508.56..508.81 rows=100 width=46) (actual time=0.485..0.489 rows=100 loops=1)
  Sort Key: p.id
  Sort Method: quicksort  Memory: 31kB
  Buffers: shared hit=769
  ->  Index Scan using "Plant_userId_idx" on "Plant" p  (cost=0.28..505.24 rows=100 width=46) (actual time=0.009..0.471 rows=100 loops=1)
        Index Cond: ("userId" = 2100)
        Buffers: shared hit=769
        SubPlan 2
          ->  Result  (cost=2.28..2.29 rows=1 width=4) (actual time=0.003..0.003 rows=1 loops=100)
                Buffers: shared hit=400
                InitPlan 1
                  ->  Limit  (cost=0.42..2.28 rows=1 width=4) (actual time=0.003..0.003 rows=1 loops=100)
                        Buffers: shared hit=400
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e  (cost=0.42..135.88 rows=73 width=4) (actual time=0.002..0.002 rows=1 loops=100)
                              Index Cond: (("plantId" = p.id) AND (type = 'water'::"CareType"))
                              Heap Fetches: 100
                              Buffers: shared hit=400
        SubPlan 4
          ->  Result  (cost=2.64..2.65 rows=1 width=4) (actual time=0.001..0.001 rows=1 loops=100)
                Buffers: shared hit=364
                InitPlan 3
                  ->  Limit  (cost=0.42..2.64 rows=1 width=4) (actual time=0.001..0.001 rows=1 loops=100)
                        Buffers: shared hit=364
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e_1  (cost=0.42..31.46 rows=14 width=4) (actual time=0.001..0.001 rows=1 loops=100)
                              Index Cond: (("plantId" = p.id) AND (type = 'fertilize'::"CareType"))
                              Heap Fetches: 64
                              Buffers: shared hit=364
Planning Time: 0.050 ms
Execution Time: 0.499 ms
== З11. Огляд одним запитом, 500 рослин (2500)
QUERY PLAN
Sort  (cost=2516.47..2517.72 rows=500 width=46) (actual time=2.281..2.297 rows=500 loops=1)
  Sort Key: p.id
  Sort Method: quicksort  Memory: 56kB
  Buffers: shared hit=3817
  ->  Index Scan using "Plant_userId_idx" on "Plant" p  (cost=0.28..2494.06 rows=500 width=46) (actual time=0.014..2.220 rows=500 loops=1)
        Index Cond: ("userId" = 2500)
        Buffers: shared hit=3817
        SubPlan 2
          ->  Result  (cost=2.28..2.29 rows=1 width=4) (actual time=0.003..0.003 rows=1 loops=500)
                Buffers: shared hit=2000
                InitPlan 1
                  ->  Limit  (cost=0.42..2.28 rows=1 width=4) (actual time=0.002..0.002 rows=1 loops=500)
                        Buffers: shared hit=2000
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e  (cost=0.42..135.88 rows=73 width=4) (actual time=0.002..0.002 rows=1 loops=500)
                              Index Cond: (("plantId" = p.id) AND (type = 'water'::"CareType"))
                              Heap Fetches: 500
                              Buffers: shared hit=2000
        SubPlan 4
          ->  Result  (cost=2.64..2.65 rows=1 width=4) (actual time=0.001..0.001 rows=1 loops=500)
                Buffers: shared hit=1808
                InitPlan 3
                  ->  Limit  (cost=0.42..2.64 rows=1 width=4) (actual time=0.001..0.001 rows=1 loops=500)
                        Buffers: shared hit=1808
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e_1  (cost=0.42..31.46 rows=14 width=4) (actual time=0.001..0.001 rows=1 loops=500)
                              Index Cond: (("plantId" = p.id) AND (type = 'fertilize'::"CareType"))
                              Heap Fetches: 308
                              Buffers: shared hit=1808
Planning Time: 0.065 ms
Execution Time: 2.321 ms
== З12. Статистика одним запитом, 500 рослин (2500)
QUERY PLAN
Sort  (cost=13647.72..13648.97 rows=500 width=54) (actual time=3.589..3.605 rows=500 loops=1)
  Sort Key: p.id
  Sort Method: quicksort  Memory: 61kB
  Buffers: shared hit=7607
  ->  Index Scan using "Plant_userId_idx" on "Plant" p  (cost=0.28..13625.31 rows=500 width=54) (actual time=0.019..3.524 rows=500 loops=1)
        Index Cond: ("userId" = 2500)
        Buffers: shared hit=7607
        SubPlan 2
          ->  Result  (cost=2.28..2.29 rows=1 width=4) (actual time=0.002..0.002 rows=1 loops=500)
                Buffers: shared hit=2000
                InitPlan 1
                  ->  Limit  (cost=0.42..2.28 rows=1 width=4) (actual time=0.002..0.002 rows=1 loops=500)
                        Buffers: shared hit=2000
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e  (cost=0.42..135.88 rows=73 width=4) (actual time=0.002..0.002 rows=1 loops=500)
                              Index Cond: (("plantId" = p.id) AND (type = 'water'::"CareType"))
                              Heap Fetches: 500
                              Buffers: shared hit=2000
        SubPlan 4
          ->  Result  (cost=2.64..2.65 rows=1 width=4) (actual time=0.001..0.001 rows=1 loops=500)
                Buffers: shared hit=1808
                InitPlan 3
                  ->  Limit  (cost=0.42..2.64 rows=1 width=4) (actual time=0.001..0.001 rows=1 loops=500)
                        Buffers: shared hit=1808
                        ->  Index Only Scan Backward using "CareEvent_plantId_type_date_key" on "CareEvent" e_1  (cost=0.42..31.46 rows=14 width=4) (actual time=0.001..0.001 rows=1 loops=500)
                              Index Cond: (("plantId" = p.id) AND (type = 'fertilize'::"CareType"))
                              Heap Fetches: 308
                              Buffers: shared hit=1808
        SubPlan 5
          ->  Aggregate  (cost=13.78..13.80 rows=1 width=4) (actual time=0.002..0.002 rows=1 loops=500)
                Buffers: shared hit=2006
                ->  Index Only Scan using "CareEvent_plantId_type_date_key" on "CareEvent" e_2  (cost=0.42..13.77 rows=4 width=0) (actual time=0.001..0.001 rows=4 loops=500)
                      Index Cond: (("plantId" = p.id) AND (type = 'water'::"CareType") AND (date >= '2026-11-16'::date) AND (date <= '2026-12-15'::date))
                      Heap Fetches: 1936
                      Buffers: shared hit=2006
        SubPlan 6
          ->  Aggregate  (cost=8.45..8.46 rows=1 width=4) (actual time=0.001..0.001 rows=1 loops=500)
                Buffers: shared hit=1784
                ->  Index Only Scan using "CareEvent_plantId_type_date_key" on "CareEvent" e_3  (cost=0.42..8.45 rows=1 width=0) (actual time=0.001..0.001 rows=1 loops=500)
                      Index Cond: (("plantId" = p.id) AND (type = 'fertilize'::"CareType") AND (date >= '2026-11-16'::date) AND (date <= '2026-12-15'::date))
                      Heap Fetches: 383
                      Buffers: shared hit=1784
Planning Time: 0.094 ms
Execution Time: 3.636 ms
```

```text
over budget: Н3. Обсяг даних | 100 рослин | GET /overview/today p95 15.1 > 12
over budget: Н3. Обсяг даних | 100 рослин | GET /overview/stats p95 19.2 > 13
over budget: Н3. Обсяг даних | 500 рослин | GET /overview/today p95 15.7 > 12
over budget: Н3. Обсяг даних | 500 рослин | GET /overview/stats p95 21.4 > 14
make: *** [load] Error 1
```

прибираємо окремим комітом
і глянь, чи в spec не лишилось згадок про транзакцію, наприклад рядок у таблиці помилок про таймаут транзакції overview, його тоді теж прибрати

```text

 Test Files  12 passed (12)
      Tests  108 passed (108)
   Start at  11:49:11
   Duration  8.95s (tests 90%, import 8%, worker 1%, transform 1%)

 % Coverage report from v8
-------------------------|---------|----------|---------|---------|-------------------
File                     | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-------------------------|---------|----------|---------|---------|-------------------
All files                |   83.19 |    85.71 |   90.22 |   83.52 |
 packages/overview/src   |     100 |    91.66 |     100 |     100 |
  calendar.ts            |     100 |      100 |     100 |     100 |
  dates.ts               |     100 |      100 |     100 |     100 |
  index.ts               |       0 |        0 |       0 |       0 |
  overview.ts            |     100 |       75 |     100 |     100 | 36
  schedule.ts            |     100 |      100 |     100 |     100 |
  types.ts               |       0 |        0 |       0 |       0 |
 src                     |   55.55 |       72 |   58.33 |   57.37 |
  app.js                 |     100 |       50 |     100 |     100 | 24
  config.js              |   83.33 |    85.71 |     100 |   83.33 | 12
  error-handler.js       |     100 |      100 |     100 |     100 |
  server.js              |       0 |        0 |       0 |       0 | 8-56
 src/db                  |   71.05 |    88.23 |   83.33 |   72.97 |
  database.js            |   71.05 |    88.23 |   83.33 |   72.97 | 92-106
 src/modules/care        |     100 |      100 |     100 |     100 |
  care.repository.js     |     100 |      100 |     100 |     100 |
  care.routes.js         |     100 |      100 |     100 |     100 |
  care.service.js        |     100 |      100 |     100 |     100 |
 src/modules/overview    |     100 |      100 |     100 |     100 |
  overview.repository.js |     100 |      100 |     100 |     100 |
  overview.routes.js     |     100 |      100 |     100 |     100 |
  overview.service.js    |     100 |      100 |     100 |     100 |
 src/modules/plants      |   97.91 |    94.44 |     100 |   97.91 |
  plants.repository.js   |    92.3 |       50 |     100 |    92.3 | 8
  plants.routes.js       |     100 |      100 |     100 |     100 |
  plants.service.js      |     100 |      100 |     100 |     100 |
 src/modules/system      |     100 |      100 |     100 |     100 |
  system.routes.js       |     100 |      100 |     100 |     100 |
 src/modules/users       |     100 |      100 |     100 |     100 |
  users.hook.js          |     100 |      100 |     100 |     100 |
  users.repository.js    |     100 |      100 |     100 |     100 |
  users.service.js       |     100 |      100 |     100 |     100 |
 src/shared              |    87.5 |      100 |      80 |    87.5 |
  context.js             |   83.33 |      100 |      80 |   83.33 | 10
  dates.js               |     100 |      100 |     100 |     100 |
  errors.js              |     100 |      100 |     100 |     100 |
  logger.js              |   66.66 |      100 |   33.33 |   66.66 | 5-6
 src/startup             |   65.95 |    66.66 |   63.63 |   65.21 |
  commands.js            |       0 |        0 |       0 |       0 | 5-12
  data-migrations.js     |     100 |      100 |     100 |     100 |
  indexes.js             |     100 |      100 |     100 |     100 |
  steps.js               |       0 |        0 |       0 |       0 | 7-33
-------------------------|---------|----------|---------|---------|-------------------
```

є

далі
