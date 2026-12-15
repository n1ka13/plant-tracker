# 2. Дані

```mermaid
erDiagram
  User ||--o{ Plant : "має"
  Plant ||--o{ CareEvent : "має"
  User {
    int id PK
    varchar name
  }
  Plant {
    int id PK
    int userId FK
    varchar name
    varchar species
    varchar location
    int wateringIntervalDays
    int fertilizingIntervalDays
    timestamptz createdAt
  }
  CareEvent {
    int id PK
    int plantId FK
    CareType type
    date date
    timestamptz createdAt
  }
```

Таблиці називаються так само, як моделі Prisma: `User`, `Plant`, `CareEvent`.

## User

| Поле   | Тип у БД     | Обов'язкове | Обмеження                            |
| ------ | ------------ | ----------- | ------------------------------------ |
| `id`   | integer, PK  | так         | задається в seed, без автоінкременту |
| `name` | varchar(100) | так         | 1–100 символів                       |

Користувачі створюються seed-скриптом (повторний запуск не створює дублів) і через API не змінюються:

| id  | name |
| --- | ---- |
| 1   | Nika |
| 2   | Test |

## Plant

| Поле                      | Тип у БД                | Обов'язкове | Обмеження                                                |
| ------------------------- | ----------------------- | ----------- | -------------------------------------------------------- |
| `id`                      | serial, PK              | так         | автоінкремент                                            |
| `userId`                  | integer, FK → `User.id` | так         | власник, береться з контексту запиту; ON DELETE RESTRICT |
| `name`                    | varchar(100)            | так         | 1–100 символів                                           |
| `species`                 | varchar(100)            | ні          | до 100 символів                                          |
| `location`                | varchar(100)            | ні          | до 100 символів                                          |
| `wateringIntervalDays`    | integer                 | так         | 1–365                                                    |
| `fertilizingIntervalDays` | integer                 | ні          | 1–365; `null` означає «не підживлюємо»                   |
| `createdAt`               | timestamptz             | так         | DEFAULT now()                                            |

Індекс: `Plant(userId)`.

## CareEvent

| Поле        | Тип у БД                 | Обов'язкове | Обмеження                           |
| ----------- | ------------------------ | ----------- | ----------------------------------- |
| `id`        | serial, PK               | так         | автоінкремент                       |
| `plantId`   | integer, FK → `Plant.id` | так         | ON DELETE CASCADE                   |
| `type`      | enum `CareType`          | так         | `water` або `fertilize`             |
| `date`      | date                     | так         | дата за Києвом, не пізніше сьогодні |
| `createdAt` | timestamptz              | так         | DEFAULT now()                       |

Унікальний індекс: `CareEvent(plantId, type, date)`. Він гарантує одну відмітку на рослину, тип і дату навіть при одночасних запитах. Оскільки `plantId` у ньому перша колонка, той самий індекс використовується для пошуку відміток рослини, і окремий індекс за `plantId` не потрібен.

## Де що перевіряється

| Рівень      | Що перевіряє                                                  |
| ----------- | ------------------------------------------------------------- |
| API (схеми) | типи, довжини, діапазони 1–365, формат дати, `type`           |
| Сервіси     | доступ (власник рослини), дата не пізніше сьогодні            |
| БД          | NOT NULL, зовнішні ключі, enum, унікальність відмітки, каскад |

Діапазон 1–365 у БД не перевіряється: Prisma не описує CHECK-обмеження в схемі, а всі записи йдуть через API.

## Розміщення моделей

- Усі моделі описані в одному файлі `prisma/schema.prisma`.
- Клієнт Prisma (генератор `prisma-client-js`) генерується в `src/generated/prisma` командою `npx prisma generate` і в git не потрапляє.
- Репозиторії повертають звичайні об'єкти: `date` — рядок `YYYY-MM-DD`, `createdAt` — `Date`. Сервіси про Prisma не знають.
