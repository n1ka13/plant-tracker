# 7. Запити до БД

| №   | Метод                             | Prisma                                                                                    | SQL (спрощено)                                                                                                                                                | Індекс                                                   | Транзакція |
| --- | --------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------- |
| З0  | `db` (старт)                      | `$queryRaw` з tagged template                                                             | `SELECT now()`                                                                                                                                                | —                                                        | —          |
| З1  | `users.repository.findById`       | `user.findUnique({ where: { id } })`                                                      | `SELECT … FROM "User" WHERE id = $1`                                                                                                                          | PK                                                       | —          |
| З2  | `plants.repository.create`        | `plant.create({ data })`                                                                  | `INSERT INTO "Plant" … RETURNING *`                                                                                                                           | —                                                        | —          |
| З3  | `plants.repository.findByUser`    | `plant.findMany({ where: { userId }, orderBy: { id: "asc" } })`                           | `SELECT … FROM "Plant" WHERE "userId" = $1 ORDER BY id`                                                                                                       | `Plant(userId)`                                          | —          |
| З4  | `plants.repository.findById`      | `plant.findUnique({ where: { id } })`                                                     | `SELECT … FROM "Plant" WHERE id = $1`                                                                                                                         | PK                                                       | —          |
| З5  | `plants.repository.update`        | `plant.update({ where: { id }, data })`                                                   | `UPDATE "Plant" SET … WHERE id = $1 RETURNING *`                                                                                                              | PK                                                       | —          |
| З6  | `plants.repository.delete`        | `plant.delete({ where: { id } })`                                                         | `DELETE FROM "Plant" WHERE id = $1` (каскадно видаляє рядки `CareEvent`)                                                                                      | PK, `CareEvent(plantId, date DESC, id DESC)` (розділ 10) | —          |
| З7  | `care.repository.create`          | `careEvent.create({ data })`                                                              | `INSERT INTO "CareEvent" … RETURNING *`                                                                                                                       | унікальний `CareEvent`                                   | —          |
| З8  | `care.repository.create` (дубль)  | `careEvent.findUnique({ where: { plantId_type_date } })`                                  | `SELECT … FROM "CareEvent" WHERE "plantId" = $1 AND type = $2 AND date = $3`                                                                                  | унікальний `CareEvent`                                   | —          |
| З9  | `care.repository.findByPlant`     | `careEvent.findMany({ where: { plantId }, orderBy: [{ date: "desc" }, { id: "desc" }] })` | `SELECT … FROM "CareEvent" WHERE "plantId" = $1 ORDER BY date DESC, id DESC`                                                                                  | унікальний `CareEvent`                                   | —          |
| З10 | `care.repository.deleteFromPlant` | `careEvent.deleteMany({ where: { id, plantId } })`                                        | `DELETE FROM "CareEvent" WHERE id = $1 AND "plantId" = $2`                                                                                                    | PK                                                       | —          |
| З11 | `overview.repository.loadDue`     | `$queryRaw` з tagged template                                                             | `SELECT p.…, (SELECT max(date) FROM "CareEvent" WHERE "plantId" = p.id AND type = 'water'), (… 'fertilize') FROM "Plant" p WHERE "userId" = $1 ORDER BY p.id` | `Plant(userId)`, унікальний `CareEvent`                  | —          |
| З12 | `overview.repository.loadStats`   | `$queryRaw` з tagged template                                                             | як З11, і для кожного типу `(SELECT count(*) … WHERE "plantId" = p.id AND type = … AND date BETWEEN $2 AND $3)`                                               | `Plant(userId)`, унікальний `CareEvent`                  | —          |

З11 і З12 — кожен один запит, тому окрема транзакція не потрібна (правило 19). Для кожної рослини PostgreSQL бере з унікального індексу `CareEvent(plantId, type, date)` тільки найсвіжіший рядок (`Index Only Scan Backward`, `Limit 1`), а не всю історію відміток (ADR 0013, `docs/audits/lab5/explain/`).

## Скільки запитів робить кожен ендпоінт

| Ендпоінт                                | Запити                        | Кількість |
| --------------------------------------- | ----------------------------- | --------- |
| `GET /health`, `GET /version`           | —                             | 0         |
| `POST /plants`                          | З1, З2                        | 2         |
| `GET /plants`                           | З1, З3                        | 2         |
| `GET /plants/:plantId`                  | З1, З4                        | 2         |
| `PATCH /plants/:plantId`                | З1, З4, З5                    | 3         |
| `DELETE /plants/:plantId`               | З1, З4, З6                    | 3         |
| `POST /plants/:plantId/care`            | З1, З4, З7 (+ З8, якщо дубль) | 3 або 4   |
| `GET /plants/:plantId/care`             | З1, З4, З9                    | 3         |
| `DELETE /plants/:plantId/care/:eventId` | З1, З4, З10                   | 3         |
| `GET /overview/today`                   | З1, З11                       | 2         |
| `GET /overview/stats`                   | З1, З12                       | 2         |

Кількість запитів жодного ендпоінта не залежить від кількості рослин чи відміток, тобто N+1 немає.
