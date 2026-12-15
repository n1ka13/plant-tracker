# Навантаження та профілювання plant-tracker

**Created:** 12/15/2026 0:00:13  
**Updated:** 12/15/2026 18:04:11  
**Exported:** 12/15/2026 18:15:47  
**Link:** [https://claude.ai/chat/50b7e284-35bf-43cc-83cc-a9c17cdf1b76](https://claude.ai/chat/50b7e284-35bf-43cc-83cc-a9c17cdf1b76)

## User:

> 12/15/2026 0:00:14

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

## Assistant:

> 12/15/2026 0:03:02

> - Looking for the info needed to build the plan.
> - Память прочитана
> - Tool: Projects
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Checking how logging will affect load test performance.
> - Команда выполнена
> - Tool: Projects
> - Складаємо план замірів і вибір варіантів для людини.
> - Команда выполнена
> - Узгодження списку рішень і порядку роботи.
> - Tool: Projects
> - **Done**

Я переглянула гілку `features` (`0a82f60`): Makefile, схему Prisma, overview, логер, Dockerfile і правила dependency-cruiser. Нижче план, вибір за тобою.

## Про локальні заміри і Lighthouse

**Міряти локально:** так, це правильно, і причини ти назвала вірно. Render free засинає, ділить слабкий процесор з іншими, і там ще додається мережа до Neon. Такі цифри скачуть від запуску до запуску, а нам потрібен відтворюваний прогін. В аудиті запишемо, на чому міряли: Mac, процесор, Docker. Кожен прогін спершу питає `/version` і записує sha в результат, так цифри прив'язані до коміту.

**Lighthouse:** можна, але не одним словом «н/з». У spec і в аудиті треба одне речення з обґрунтуванням: фронту немає, клієнт отримує тільки JSON, тому замість web-vitals міряємо затримку API з боку клієнта (p50/p95/p99), а це робить навантажувальний тест.

## План

**1. Дані для навантаження**

Генератор із фіксованим seed, щоб при кожному запуску виходили ті самі дані. Розклад умовно реалістичний:

- 200 юзерів: 70% мають 3–15 рослин, 25% — 20–60, 5% «колекціонерів» — 150–400;
- історія за 2 роки: полив за інтервалом рослини ±1 день, приблизно 10% поливів пропущено;
- добрива є приблизно у 60% рослин;
- історія закінчується вчора;
- окремо три «пробні» юзери з 10, 100 і 500 рослинами. За ними будуємо криву «як росте час від обсягу даних». Найвразливіший модуль — той, у кого p95 росте найшвидше, і він сам себе покаже.

Разом вийде приблизно 6 тис. рослин і 600–800 тис. відміток. Індекси накочуємо як на staging (`prisma/indexes`). Локально на 55432 зараз немає `CareEvent_plantId_date_id_idx`.

Під час навантаження сервіс записує відмітки на сьогодні. Тому `make load-reset` видаляє відмітки з датою ≥ сьогодні, і база повертається до стану після генерації.

_Вибір А — де лежать дані:_

- **А1. Окрема БД `plant_tracker_load` у тому ж контейнері на 55432.** Плюси: dev-база чиста, БД можна перестворити однією командою. Мінуси: ще одна ціль у Makefile.
- **А2. Та сама dev-БД, юзери з id ≥ 1000.** Плюси: нічого не створювати. Мінуси: засмічує базу, з якою ти працюєш, а скидати стан важче.
- Раджу **А1**.

**2. Навантажувальний тест** (`make load`)

Три сценарії:

- базова лінія — кожен ендпоінт окремо в 1 потік;
- типовий день — суміш запитів у 10 потоків: today 40%, plants 20%, список відміток 15%, POST відмітки 15%, stats 10%;
- крива за обсягом даних — 10/100/500 рослин.

Кожен сценарій проганяємо 5 разів: 5 с розігріву і 20 с заміру. Звіт: медіана і розкид (мін–макс) для p50/p95/p99, кількість запитів за секунду і помилки. Результат іде в JSON у `docs/audits/lab5/`.

Захист від регресії: у spec записуємо бюджет p95 (після базової лінії), і скрипт падає з кодом 1, якщо бюджет перевищено.

_Вибір Б — чим навантажувати:_

- **Б1. Свій скрипт на вбудованому `fetch` + `perf_hooks.createHistogram()`.** Плюси: 0 нових залежностей, точний p95, повтори і розкид робимо як треба. Мінуси: близько 80 рядків свого коду.
- **Б2. autocannon** (+1 devDep). Плюси: перевірений інструмент, швидко підключити. Мінуси: стандартно показує p90 і p97.5, а p95 немає, хоча в умові він прямо потрібен.
- **Б3. k6 через Docker.** Плюси: 0 npm-залежностей, p95 з коробки. Мінуси: на Mac запити йдуть через мережу Docker Desktop, а це додає затримку і шум; ще й окремий інструмент зі своїм діалектом JS.
- Раджу **Б1**.

**3. Профіль** (`make profile`)

Запускаємо зібраний `dist/server.js`, як у продакшені, логи пишемо у файл. Додаємо невеликий модуль, який підключається при старті через `--import`, а `src` не чіпає. Раз на секунду він записує:

- скільки процесорного часу витратив процес;
- RAM: rss і heap;
- затримку event loop.

Звідси видно, чи сервіс зайнятий обчисленнями, чи чекає. Окремо час кожного запиту ділимо на «чекав БД» і «рахував JS». Для цього вже є логи `db query` з `durationMs` і `bpId`, нового коду майже не треба.

_Вибір В — профайлер:_

- **В1. Вбудований `node --cpu-prof`.** Плюси: 0 залежностей. Мінуси: файл `.cpuprofile` треба відкривати в Chrome DevTools або VS Code.
- **В2. 0x** (+1 dep). Плюси: одразу готовий HTML з flamegraph. Мінуси: ще одна залежність.
- Раджу **В1**.

**4. БД**

Через `docker compose exec db psql` дивимось:

- `EXPLAIN (ANALYZE, BUFFERS)` для запитів підозрюваних ендпоінтів;
- список індексів;
- кількість рядків у таблицях.

Нових залежностей тут немає.

**5. Висновок і виправлення**

Модуль обираємо за трьома даними: крива p95, частка часу в профілі і EXPLAIN. Виправляємо боттлнек і міряємо знову, в аудиті буде таблиця «до/після».

**6. Винесення в бібліотеку**

_Вибір Г — форма бібліотеки:_

- **Г1. npm workspaces: `packages/<назва>/` зі своїм `package.json` і `exports`.** Застосунок імпортує її за назвою пакета. Плюси: справжня межа, публічний вхід один. Мінуси: у Dockerfile треба `COPY packages` перед `npm ci`, інакше білд на Render впаде.
- **Г2. Папка `lib/<назва>` з відносними імпортами.** Плюси: найпростіше. Мінуси: це не окрема бібліотека, а просто папка, і рецензент може це помітити.
- **Г3. Окремий репозиторій або публікація в npm.** Мінуси: забагато роботи для лаби.
- Раджу **Г1**.

Як виглядатиме DI, якщо заміри покажуть на overview:

- бібліотека експортує `createOverview({ store, clock })` і типи;
- `store` — це порт (інтерфейс) з методами `loadDue` і `loadStats`;
- у бібліотеці немає Prisma, Fastify і контексту запиту, `userId` передається явно;
- реалізація порту на Prisma лишається в застосунку.

Так виконується пункт «базовий модуль не знає про реалізації». Dependency-cruiser це перевіряє: бібліотека не імпортує `src/`, `@prisma`, `pg` і `fastify`, а застосунок бере з неї тільки публічний вхід.

TypeScript у наших інструментах. Код бібліотеки на TS запускається без компіляції:

- Node 26 сам прибирає типи, тож `make run` працює як раніше;
- esbuild сам збирає `.ts` у `dist/server.js`;
- Vitest сам запускає тести на `.ts`;
- Prettier форматує TS без налаштувань.

Перевірку типів робить `tsc --noEmit` у strict-режимі, і вона додається в `make check`. Це +1 devDep `typescript`. Ще треба поміняти шляхи для coverage і Stryker.

_Вибір Д — лінт для TS:_

- **Д1. ESLint лишається для JS, а для TS — `tsc` у strict-режимі.** Плюси: жодної залежності, крім typescript. Мінуси: лінт-правил на самих `.ts` немає.
- **Д2. typescript-eslint** (+1 dep). Плюси: повноцінний лінт TS. Мінуси: більше налаштувань.
- Раджу **Д1**.

**7. Документи**

- spec: розділ 11 «Навантаження» — сценарії, обсяг даних, бюджети. Ти описуєш намір, я оформлюю.
- ADR 0012 — межа модуля і дизайн DI.
- Аудит `docs/audits/lab5/`: висновки проти цифр і топ-3 проблеми.
- Нові цілі Makefile: `load-db`, `load-reset`, `load`, `profile`.
- DEFENSE пишеш ти, все йде в PR #12.

Технічна частина займе приблизно 3–4 години.

---

Напиши вибір по А, Б, В, Г, Д (можна просто «все як радиш»). Скажи також, чи підходять обсяг даних і суміш запитів для «типового дня». Після цього дам крок 1: розділ 11 у spec зі сценаріями (бюджети допишемо після базової лінії).

## User:

> 12/15/2026 0:08:46

все як радиш. дані і суміш ок, заміри 3 с розігріву + 10 с, 5 повторів. по г1 спершу перевір на маленькому пакеті, що node, тести і білд працюють з ts через workspaces
давай крок 1

## Assistant:

> 12/15/2026 0:10:27

> - Перевіряю, чи працює збірка на маленькому пакеті.
> - Tool: Projects
> - Ошибка выполнения команды
> - Testing whether a newer Node release can be installed.
> - Команда выполнена
> - Choosing a throwaway package for the check.
> - Команда выполнена
> - Checking which compiler options the native TypeScript build supports.
> - Команда выполнена
> - Checking that the type checker and dependency audit still pass.
> - Команда выполнена
> - Вибір файлів і команд для кроку.
> - Tool: Projects
> - **Done**

Я перевірила TS через workspaces на копії репо. Пакет на TS підключається через `node_modules/@plant-tracker/...`, і з ним працюють Node, Vitest, esbuild і `tsc`. `tsc` знаходить помилки типів і забороняє синтаксис, який Node не вміє прибирати (наприклад, `enum`). Prettier, ESLint, depcheck і dependency-cruiser нічого не ламають. Але в мене Node 22, а в тебе 26, тому крок 1 — повторити те саме у тебе. Пакет пробний, нічого не комітимо, в кінці все відкочуємо.

## Крок 1. Перевірка TS через workspaces на твоєму Node 26

**1. Створи файли.**

`packages/ts-probe/package.json`

```json
{
  "name": "@plant-tracker/ts-probe",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts"
  }
}
```

`packages/ts-probe/src/format.ts`

```ts
export function shout(text: string): string {
  return `${text.toUpperCase()}!`;
}
```

`packages/ts-probe/src/index.ts`

```ts
import { shout } from "./format.ts";

export type Greeting = {
  text: string;
  length: number;
};

export function greet(name: string): Greeting {
  const text = shout(`hi ${name}`);
  return { text, length: text.length };
}
```

`tsconfig.json` (у корені)

```json
{
  "compilerOptions": {
    "target": "es2024",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true
  },
  "include": ["packages/*/src/**/*.ts"]
}
```

`probe.js` (у корені)

```js
import { greet } from "@plant-tracker/ts-probe";

console.log(greet("Nika"));
```

`tests/unit/ts-probe.test.js`

```js
import { describe, expect, it } from "vitest";
import { greet } from "@plant-tracker/ts-probe";

describe("ts-probe", () => {
  it("greets", () => {
    expect(greet("Nika")).toEqual({ text: "HI NIKA!", length: 8 });
  });
});
```

**2. Підключи workspace і TypeScript:**

```
npm pkg set 'workspaces[0]=packages/*'
npm install --save-dev typescript
npm install @plant-tracker/ts-probe
```

**3. Перевір:**

```
node -v
ls -l node_modules/@plant-tracker
node probe.js
npx tsc -p . && echo tsc ok
npx vitest run --project unit
npx esbuild probe.js --bundle --platform=node --format=esm --outfile=dist/probe.js && node dist/probe.js
```

**Що маєш побачити:**

- `v26.…`;
- посилання `ts-probe -> ../../packages/ts-probe`;
- `{ text: 'HI NIKA!', length: 8 }`;
- `tsc ok`;
- у Vitest `Test Files 3 passed`, `Tests 24 passed`;
- після esbuild `Done` і знову `{ text: 'HI NIKA!', length: 8 }`.

**4. Відкоти все:**

```
git restore package.json package-lock.json
rm -rf packages tsconfig.json probe.js tests/unit/ts-probe.test.js dist/probe.js node_modules/@plant-tracker
npm install
git status
```

Наприкінці `git status` має показати `nothing to commit, working tree clean`.

Скинь вивід кроку 3. Якщо `node probe.js` впаде з `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`, теж скинь, тоді бібліотеку підключимо інакше. Якщо все ок, крок 2 — розділ 11 у spec.

## User:

> 12/15/2026 0:17:26

все ок

## Assistant:

> 12/15/2026 0:19:06

> - Команда выполнена
> - Уточнюю сценарії і правила запуску навантаження.
> - Tool: Projects
> - Команда выполнена
> - Файл прочитан
> - **Done**

## Крок 2. Розділ 11 у spec.md: сценарії навантаження

**1. Дізнайся параметри своєї машини.** Вони підуть у рядок «Машина»:

```
sysctl -n machdep.cpu.brand_string
sysctl -n hw.ncpu
echo $(( $(sysctl -n hw.memsize) / 1073741824 ))
sw_vers -productVersion
docker info --format '{{.NCPU}} CPU, {{.MemTotal}}'
```

По черзі побачиш: назву процесора, кількість ядер, гігабайти RAM, версію macOS, і в останньому рядку CPU та пам'ять Docker Desktop. Пам'ять Docker буде в байтах, поділи її на 1073741824, щоб отримати ГБ.

**2. Додай текст у кінець `spec.md`.** Після розділу 10 залиш один порожній рядок і встав. У рядку «Машина» заміни `…` на свої значення.

```markdown
## 11. Навантаження і продуктивність

### Де міряємо

- Локально, а не на staging: Render Free засинає, ділить процесор з іншими сервісами, а запити йдуть мережею до Neon, тому цифри там нестабільні.
- Машина: … (процесор), … ядер, … ГБ RAM, macOS …; Docker Desktop: … CPU, … ГБ.
- Сервер: зібраний `dist/server.js`, один процес на порту 3100, логи пишуться у файл. БД: PostgreSQL 17 у Docker на 55432, окрема база `plant_tracker_load`.
- Кожен прогін спершу читає `GET /version` і записує sha в результат.
- Lighthouse, PageSpeed і web-vitals не застосовуються: фронтенду немає (розділ 1), клієнт отримує тільки JSON. Їхній аналог для API — час відповіді з боку клієнта, який міряє навантажувальний тест.

### Дані

- `make load-db` створює базу `plant_tracker_load`, застосовує міграції (`prisma migrate deploy`) та індекси з `prisma/indexes`, як на staging, і генерує дані.
- Генератор використовує фіксований seed, тому кожен запуск дає ті самі рослини й відмітки. Дати рахуються від сьогодні, тому розклад «сьогодні / прострочено» схожий у будь-який день.
- Звичайні користувачі: 200 (id 1001–1200). 70% мають 3–15 рослин, 25% — 20–60, 5% — 150–400.
- Пробні користувачі для залежності від обсягу: id 2010 — 10 рослин, 2100 — 100, 2500 — 500.
- Рослина створена від 1 до 2 років тому. Інтервал поливу — 3–14 днів. У 60% рослин є підживлення з інтервалом 14–30 днів.
- Відмітки йдуть від дати створення до вчора: наступна = попередня + інтервал ± 1 день, приблизно 10% доглядів пропущено. Відміток на сьогодні немає.
- Точна кількість рослин і відміток записується в аудит після генерації.

### Сценарії

| Сценарій         | Запити                                                                                                                                            | Потоки | Користувачі             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------- |
| Н1. Базова лінія | кожен ендпоінт окремо: `GET /plants`, `GET /plants/:plantId/care`, `GET /overview/today`, `GET /overview/stats`, `POST /plants/:plantId/care`     | 1      | звичайні, випадково     |
| Н2. Типовий день | суміш: `GET /overview/today` 40%, `GET /plants` 20%, `GET /plants/:plantId/care` 15%, `POST /plants/:plantId/care` 15%, `GET /overview/stats` 10% | 10     | звичайні, випадково     |
| Н3. Обсяг даних  | `GET /plants`, `GET /plants/:plantId/care`, `GET /overview/today`, `GET /overview/stats` окремо                                                   | 1      | пробні 2010, 2100, 2500 |

- Кожен потік надсилає наступний запит, щойно отримав відповідь на попередній.
- Для запитів з `:plantId` скрипт бере випадкову рослину цього користувача. `POST` відмічає полив на сьогодні: перша відмітка створюється (201), повторна повертає наявну (200, правило 7).
- Кожен сценарій: 3 с розігріву, які не рахуються, і 10 с заміру, 5 повторів.
- Перед кожним повтором скрипт видаляє відмітки з датою від сьогодні, тому всі повтори починаються з однакових даних.

### Що міряємо

- Клієнт (`make load`): для кожного ендпоінта і разом — p50, p95, p99, запитів за секунду, кількість відповідей не 2xx. З 5 повторів береться медіана, розкид — мінімум і максимум.
- Сервер (`make profile`, під Н2): CPU-профіль (`node --cpu-prof`); частка часу, коли процес зайнятий процесором (CPU-час процесу / час заміру); затримка event loop; пам'ять (rss і heap, пік).
- БД: `EXPLAIN (ANALYZE, BUFFERS)` запитів З11–З13 (розділ 7) для пробних користувачів, список індексів, кількість рядків у таблицях.
- Результати лежать у `docs/audits/lab5/`.

### Бюджети

Бюджети p95 задаються після базової лінії. `make load` завершується з кодом 1, якщо p95 якогось ендпоінта вищий за бюджет.

### Команди

| Команда        | Що робить                                                                                                                     | Потрібен Docker |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `make load-db` | створює і заповнює базу `plant_tracker_load`                                                                                  | так             |
| `make load`    | збирає `dist/server.js`, запускає сервер на базі `plant_tracker_load`, проганяє Н1–Н3, зберігає результати, перевіряє бюджети | так             |
| `make profile` | те саме для Н2, але сервер працює з `--cpu-prof` і записує CPU, пам'ять і затримку event loop                                 | так             |
```

Інтервали поливу, частку рослин з підживленням і id користувачів я вибрала сама, у плані їх не було. Якщо в тебе інша картина «типової» рослини, поправ числа зараз, бо за ними піде генератор.

**3. Збережи файл, потім перевір формат і закоміть:**

```
npx prettier --check spec.md
git add spec.md
git commit -m "docs: add load scenarios to spec"
```

**Що маєш побачити:**

- Prettier пише `All matched files use Prettier code style!`;
- хук проганяє `make check` (формат, лінт, тести, білд) без помилок;
- з'являється коміт `docs: add load scenarios to spec`.

Якщо Prettier скаржиться, запусти `npx prettier --write spec.md` (файл перед цим має бути збережений) і закоміть ще раз.

Скинь «ок» або вивід, і перейдемо до кроку 3: генератор даних і `make load-db`.

## User:

> 12/15/2026 0:23:58

далі

## Assistant:

> 12/15/2026 0:27:59

> - Генерація даних для навантаження та перевірка розподілу.
> - Tool: Projects
> - Команда выполнена
> - Команда выполнена
> - Ошибка выполнения команды
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Checking which PostgreSQL install to use.
> - Ошибка выполнения команды
> - Команда выполнена
> - Команда выполнена
> - Setting up a local database for testing.
> - Файл создан
> - Checking the linter's loop rules and lint exceptions.
> - Команда выполнена
> - Ошибка выполнения команды
> - Checking a daily checksum's dependence on the date.
> - Команда выполнена
> - Файл прочитан
> - Checking the load target's commands and migration overrides.
> - Команда выполнена
> - Tool: Projects
> - **Done**

## Крок 3. Генератор даних і `make load-db`

Я прогнала цей скрипт на PostgreSQL 17 у себе. Виходить 7218 рослин і 617 тис. відміток, генерація займає близько 5 секунд. Повторний запуск дає ті самі дані: контрольна сума збігається.

**1. Створи `scripts/load/seed.js`:**

```js
import pg from "pg";
import { addDays, todayInKyiv } from "../../src/shared/dates.js";

const loadDatabaseName = "plant_tracker_load";
const randomSeed = 20261215;
const batchSize = 20000;

const regularUsers = { firstId: 1001, count: 200 };
const probeUsers = [
  { id: 2010, plants: 10 },
  { id: 2100, plants: 100 },
  { id: 2500, plants: 500 },
];

const species = [
  "Monstera deliciosa",
  "Ficus elastica",
  "Epipremnum aureum",
  "Calathea orbifolia",
  "Sansevieria trifasciata",
  "Spathiphyllum wallisii",
  "Zamioculcas zamiifolia",
  "Chlorophytum comosum",
];
const locations = ["вітальня", "спальня", "кухня", "балкон", "кабінет", null];

function createRandom(seed) {
  let state = seed;

  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createRandom(randomSeed);

function randomInt(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function pick(items) {
  return items[randomInt(0, items.length - 1)];
}

function regularPlantCount() {
  const share = random();

  if (share < 0.7) {
    return randomInt(3, 15);
  }

  if (share < 0.95) {
    return randomInt(20, 60);
  }

  return randomInt(150, 400);
}

function checkDatabaseUrl(databaseUrl) {
  const url = new URL(databaseUrl);

  if (url.pathname !== `/${loadDatabaseName}`) {
    throw new Error(
      `Load seed must use ${loadDatabaseName}, got ${url.pathname}`,
    );
  }
}

function careDates(createdDay, interval, yesterday) {
  const dates = [];
  let day = createdDay;

  while (true) {
    day = addDays(day, interval + randomInt(-1, 1));

    if (day > yesterday) {
      return dates;
    }

    if (random() >= 0.1) {
      dates.push(day);
    }
  }
}

function generate(today) {
  const yesterday = addDays(today, -1);
  const users = [];
  const plants = [];
  const events = { plantId: [], type: [], date: [] };

  function addUser(id, plantCount) {
    users.push({ id, name: `Load ${id}` });

    for (let number = 1; number <= plantCount; number++) {
      const plantId = plants.length + 1;
      const createdDay = addDays(today, -randomInt(365, 730));
      const watering = randomInt(3, 14);
      const fertilizing = random() < 0.6 ? randomInt(14, 30) : null;

      plants.push({
        id: plantId,
        userId: id,
        name: `Рослина ${number}`,
        species: pick(species),
        location: pick(locations),
        wateringIntervalDays: watering,
        fertilizingIntervalDays: fertilizing,
        createdAt: `${createdDay}T09:00:00Z`,
      });

      for (const date of careDates(createdDay, watering, yesterday)) {
        events.plantId.push(plantId);
        events.type.push("water");
        events.date.push(date);
      }

      if (fertilizing !== null) {
        for (const date of careDates(createdDay, fertilizing, yesterday)) {
          events.plantId.push(plantId);
          events.type.push("fertilize");
          events.date.push(date);
        }
      }
    }
  }

  for (let index = 0; index < regularUsers.count; index++) {
    addUser(regularUsers.firstId + index, regularPlantCount());
  }

  for (const probe of probeUsers) {
    addUser(probe.id, probe.plants);
  }

  return { users, plants, events };
}

function column(rows, field) {
  return rows.map((row) => row[field]);
}

async function insertData(client, { users, plants, events }) {
  await client.query(
    'INSERT INTO "User" (id, name) SELECT * FROM unnest($1::int[], $2::varchar[])',
    [column(users, "id"), column(users, "name")],
  );

  await client.query(
    `INSERT INTO "Plant" (id, "userId", name, species, location, "wateringIntervalDays", "fertilizingIntervalDays", "createdAt")
     SELECT * FROM unnest($1::int[], $2::int[], $3::varchar[], $4::varchar[], $5::varchar[], $6::int[], $7::int[], $8::timestamptz[])`,
    [
      column(plants, "id"),
      column(plants, "userId"),
      column(plants, "name"),
      column(plants, "species"),
      column(plants, "location"),
      column(plants, "wateringIntervalDays"),
      column(plants, "fertilizingIntervalDays"),
      column(plants, "createdAt"),
    ],
  );

  await client.query(
    `SELECT setval(pg_get_serial_sequence('"Plant"', 'id'), $1)`,
    [plants.length],
  );

  for (let start = 0; start < events.plantId.length; start += batchSize) {
    const end = start + batchSize;
    await client.query(
      `INSERT INTO "CareEvent" ("plantId", type, date)
       SELECT * FROM unnest($1::int[], $2::"CareType"[], $3::date[])`,
      [
        events.plantId.slice(start, end),
        events.type.slice(start, end),
        events.date.slice(start, end),
      ],
    );
  }
}

const databaseUrl = process.env.DATABASE_URL;
checkDatabaseUrl(databaseUrl);

const startedAt = performance.now();
const today = todayInKyiv();
const data = generate(today);
const client = new pg.Client({ connectionString: databaseUrl });

await client.connect();

try {
  await client.query("BEGIN");
  await client.query(
    'TRUNCATE "CareEvent", "Plant", "User" RESTART IDENTITY CASCADE',
  );
  await insertData(client, data);
  await client.query("COMMIT");
  await client.query('ANALYZE "User", "Plant", "CareEvent"');
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}

const summary = {
  today,
  seed: randomSeed,
  users: data.users.length,
  plants: data.plants.length,
  careEvents: data.events.plantId.length,
  probeUsers: probeUsers.map((probe) => `${probe.id}: ${probe.plants}`),
  seconds: Math.round((performance.now() - startedAt) / 100) / 10,
};

process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
```

Як працює скрипт:

- `checkDatabaseUrl` не дає запустити його на будь-якій базі, крім `plant_tracker_load`. Інакше `TRUNCATE` стер би твою робочу базу.
- `ANALYZE` в кінці оновлює статистику PostgreSQL, щоб `EXPLAIN` потім показував чесні плани.

**2. Зміни в `Makefile`.**

Під рядком `export TEST_DATABASE_URL` додай:

```make
LOAD_DATABASE_URL ?= postgresql://plant:plant@localhost:55432/plant_tracker_load
```

У `.PHONY` допиши в кінець `load-db`:

```make
.PHONY: check run build audit db-up migrate seed test test-db mutation load-db
```

У кінець файлу додай ціль. Рядки команд мають починатися з табуляції, а не з пробілів:

```make
load-db: db-up
	docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
	docker compose exec -T db createdb -U plant plant_tracker_load
	DATABASE_URL=$(LOAD_DATABASE_URL) npx prisma migrate deploy
	DATABASE_URL=$(LOAD_DATABASE_URL) node scripts/load/seed.js
	cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
```

Ціль щоразу перестворює базу з нуля, тому результат завжди однаковий. Індекси додаються після даних, так швидше.

**3. Запусти:**

```
make load-db
```

**Що маєш побачити:**

- `Applying migration` для двох міграцій;
- JSON від генератора: `"users": 203`, `"plants": 7218`, `"careEvents": 617023`, `seconds` кілька секунд;
- у кінці `CREATE INDEX`.

Ці числа правильні для 15 грудня. Дати в даних рахуються від сьогодні, тож іншого дня відміток буде трохи інакше.

**4. Перевір, що дані відтворюються.** Прогін 4a, потім ще раз `make load-db` і знову 4a:

```
docker compose exec -T db psql -U plant -d plant_tracker_load -c 'SELECT count(*) AS events, md5(array_agg(("plantId", type, date) ORDER BY id)::text) AS checksum FROM "CareEvent"'
```

Обидва рази має вийти `617023 | e9b3afb0fc09f12ae0a52bd703c8fac2` (як у мене).

Потім перевір індекси і пробних користувачів:

```
docker compose exec -T db psql -U plant -d plant_tracker_load -c '\di'
docker compose exec -T db psql -U plant -d plant_tracker_load -c 'SELECT p."userId", count(DISTINCT p.id) AS plants, count(e.id) AS events FROM "Plant" p LEFT JOIN "CareEvent" e ON e."plantId" = p.id WHERE p."userId" IN (2010, 2100, 2500) GROUP BY 1'
```

- у `\di` серед індексів має бути `CareEvent_plantId_date_id_idx`;
- пробні: `2010 | 10 | 881`, `2100 | 100 | 7988`, `2500 | 500 | 43160`.

**5. Закоміть:**

```
git add scripts/load/seed.js Makefile
git commit -m "chore: add load data generator and make load-db"
```

Хук має пройти зелений.

Скинь вивід кроку 3 і числа з кроку 4, я збережу їх для аудиту. Наступний крок — навантажувальний скрипт і `make load`.

## User:

> 12/15/2026 0:32:35

veronikadunaeva@MacBook-Air-Veronika plant-tracker % make load-db
docker compose up -d --wait
[+] Running 1/1
✔ Container plant-tracker-db-1 Healthy 2.7s
docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
NOTICE: database "plant_tracker_load" does not exist, skipping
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
cat prisma/indexes/_.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
CREATE INDEX
veronikadunaeva@MacBook-Air-Veronika plant-tracker % docker compose exec -T db psql -U plant -d plant_tracker_load -c 'SELECT count(_) AS events, md5(array_agg(("plantId", type, date) ORDER BY id)::text) AS checksum FROM "CareEvent"'
events | checksum  
--------+----------------------------------
617023 | e9b3afb0fc09f12ae0a52bd703c8fac2
(1 row)

veronikadunaeva@MacBook-Air-Veronika plant-tracker % docker compose exec -T db psql -U plant -d plant_tracker_load -c '\di'
docker compose exec -T db psql -U plant -d plant_tracker_load -c 'SELECT p."userId", count(DISTINCT p.id) AS plants, count(e.id) AS events FROM "Plant" p LEFT JOIN "CareEvent" e ON e."plantId" = p.id WHERE p."userId" IN (2010, 2100, 2500) GROUP BY 1'
List of relations
Schema | Name | Type | Owner | Table  
--------+---------------------------------+-------+-------+--------------------
public | CareEvent_pkey | index | plant | CareEvent
public | CareEvent_plantId_date_id_idx | index | plant | CareEvent
public | CareEvent_plantId_type_date_key | index | plant | CareEvent
public | Plant_pkey | index | plant | Plant
public | Plant_userId_idx | index | plant | Plant
public | User_pkey | index | plant | User
public | _data_migrations_pkey | index | plant | _data_migrations
public | _prisma_migrations_pkey | index | plant | _prisma_migrations
(8 rows)

userId | plants | events
--------+--------+--------
2010 | 10 | 881
2100 | 100 | 7988
2500 | 500 | 43160
(3 rows)

veronikadunaeva@MacBook-Air-Veronika plant-tracker %

## Assistant:

> 12/15/2026 0:39:15

> - Planning the database load script and test run.
> - Команда выполнена
> - Searching for a wasm or npm-packaged schema engine option.
> - Команда выполнена
> - Команда выполнена
> - Ошибка выполнения команды
> - Команда выполнена
> - Команда выполнена
> - Settling on scenario IDs and the CLI layout.
> - Команда выполнена
> - Planning how results get written and checked.
> - Команда выполнена
> - Checking how the worker loop handles server failures.
> - Файл создан
> - Оновлення seed.js під random.js і database.js.
> - Команда выполнена
> - Comparing her committed seed file with the local copy.
> - Команда выполнена
> - Aligning the local repo with the remote branch.
> - Команда выполнена
> - Testing run.js with shortened timings.
> - Команда выполнена
> - Налаштування запуску навантажувального тесту.
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Правка рядка машини в run.js.
> - Команда выполнена
> - Подготовка файлов и запуск быстрой проверки нагрузки.
> - Tool: Projects
> - Tool: Projects
> - Tool: Projects
> - **Done**

Дані збіглися один в один: та сама контрольна сума на іншій машині. Отже, генератор детермінований, це піде в аудит. Я зберегла вивід у логи лаби.

## Крок 4. Навантажувальний скрипт і `make load`

Скрипт розбитий на кілька маленьких файлів у `scripts/load/`:

- `random.js` — генератор випадкових чисел із seed; тепер його використовують і генератор даних, і тест;
- `database.js` — захист від запуску не на тій базі і видалення відміток «на сьогодні» перед кожним повтором;
- `server.js` — запускає `dist/server.js` на порту 3100 і чекає `/health`;
- `scenarios.js` — сценарії Н1–Н3 так, як вони описані в spec;
- `measure.js` — один замір: потоки, гістограма, p50/p95/p99;
- `run.js` — повтори, медіана і розкид, збереження результатів, перевірка бюджетів.

Я прогнала все в себе на тій самій базі. Помилок немає, після прогону знову 617 023 відмітки. Мої цифри з іншої машини, тому для аудиту вони не підходять.

**1. Нові файли в `scripts/load/`:**

`random.js`

```js
export function createRandom(seed) {
  let state = seed;

  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(random, items) {
  return items[Math.floor(random() * items.length)];
}
```

`database.js`

```js
import pg from "pg";

const loadDatabaseName = "plant_tracker_load";

export function loadDatabaseUrl() {
  const databaseUrl = process.env.DATABASE_URL;
  const url = new URL(databaseUrl);

  if (url.pathname !== `/${loadDatabaseName}`) {
    throw new Error(
      `Load scripts must use ${loadDatabaseName}, got ${url.pathname}`,
    );
  }

  return databaseUrl;
}

export async function openLoadDatabase(databaseUrl) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();

  return {
    async users() {
      const { rows } = await client.query(
        'SELECT "userId" AS "userId", array_agg(id ORDER BY id) AS "plantIds" FROM "Plant" GROUP BY "userId" ORDER BY "userId"',
      );
      return rows.map((row) => ({ id: row.userId, plantIds: row.plantIds }));
    },

    async removeCareFrom(date) {
      const { rowCount } = await client.query(
        'DELETE FROM "CareEvent" WHERE date >= $1::date',
        [date],
      );
      return rowCount;
    },

    async close() {
      await client.end();
    },
  };
}
```

`server.js`

```js
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const readyTimeoutMs = 30000;

async function isHealthy(url) {
  return fetch(`${url}/health`).then(
    (response) => response.ok,
    () => false,
  );
}

export async function startServer({
  databaseUrl,
  port,
  logFile,
  nodeArgs = [],
}) {
  const url = `http://127.0.0.1:${port}`;

  if (await isHealthy(url)) {
    throw new Error(`Port ${port} is already in use`);
  }

  mkdirSync(dirname(logFile), { recursive: true });
  const log = openSync(logFile, "w");
  const child = spawn(process.execPath, [...nodeArgs, "dist/server.js"], {
    env: { ...process.env, DATABASE_URL: databaseUrl, PORT: String(port) },
    stdio: ["ignore", log, log],
  });
  const exited = once(child, "exit").then(([code]) => code);
  const deadline = Date.now() + readyTimeoutMs;

  while (!(await isHealthy(url))) {
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill("SIGTERM");
      throw new Error(`Server did not start, see ${logFile}`);
    }

    await sleep(200);
  }

  return {
    url,
    async stop() {
      child.kill("SIGTERM");
      return exited;
    },
  };
}
```

`scenarios.js`

```js
export const endpoints = {
  plants: {
    name: "GET /plants",
    request: () => ({ method: "GET", path: "/plants" }),
  },
  careList: {
    name: "GET /plants/:plantId/care",
    request: (plantId) => ({ method: "GET", path: `/plants/${plantId}/care` }),
  },
  today: {
    name: "GET /overview/today",
    request: () => ({ method: "GET", path: "/overview/today" }),
  },
  stats: {
    name: "GET /overview/stats",
    request: () => ({ method: "GET", path: "/overview/stats" }),
  },
  careAdd: {
    name: "POST /plants/:plantId/care",
    request: (plantId) => ({
      method: "POST",
      path: `/plants/${plantId}/care`,
      body: { type: "water" },
    }),
  },
};

const regularUsers = { from: 1001, to: 1200 };
const probeUsers = [
  { id: 2010, label: "10 рослин" },
  { id: 2100, label: "100 рослин" },
  { id: 2500, label: "500 рослин" },
];
const readEndpoints = ["plants", "careList", "today", "stats"];

function isRegular(user) {
  return user.id >= regularUsers.from && user.id <= regularUsers.to;
}

export const scenarios = [
  {
    id: "n1",
    title: "Н1. Базова лінія",
    runs: [...readEndpoints, "careAdd"].map((endpoint) => ({
      label: "звичайні",
      users: isRegular,
      concurrency: 1,
      mix: [{ endpoint, weight: 1 }],
    })),
  },
  {
    id: "n2",
    title: "Н2. Типовий день",
    runs: [
      {
        label: "звичайні",
        users: isRegular,
        concurrency: 10,
        mix: [
          { endpoint: "today", weight: 40 },
          { endpoint: "plants", weight: 20 },
          { endpoint: "careList", weight: 15 },
          { endpoint: "careAdd", weight: 15 },
          { endpoint: "stats", weight: 10 },
        ],
      },
    ],
  },
  {
    id: "n3",
    title: "Н3. Обсяг даних",
    runs: probeUsers.flatMap((probe) =>
      readEndpoints.map((endpoint) => ({
        label: probe.label,
        users: (user) => user.id === probe.id,
        concurrency: 1,
        mix: [{ endpoint, weight: 1 }],
      })),
    ),
  },
];
```

`measure.js`

```js
import { createHistogram } from "node:perf_hooks";
import { endpoints } from "./scenarios.js";
import { createRandom, pick } from "./random.js";

const totalName = "усі запити";

function pickWeighted(random, mix) {
  const total = mix.reduce((sum, entry) => sum + entry.weight, 0);
  let point = random() * total;

  for (const entry of mix) {
    point -= entry.weight;

    if (point < 0) {
      return entry.endpoint;
    }
  }

  return mix.at(-1).endpoint;
}

async function send(url, userId, { method, path, body }) {
  const headers = { "x-user-id": String(userId) };

  if (body) {
    headers["content-type"] = "application/json";
  }

  try {
    const response = await fetch(`${url}${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
    await response.arrayBuffer();
    return response.ok;
  } catch {
    return false;
  }
}

function toMs(nanoseconds) {
  return Math.round(nanoseconds / 1e5) / 10;
}

function summarize(stats, durationMs) {
  const totalLast = ([a], [b]) => (a === totalName) - (b === totalName);

  return [...stats].sort(totalLast).map(([name, { histogram, errors }]) => ({
    endpoint: name,
    requests: histogram.count,
    rps: Math.round((histogram.count / durationMs) * 10000) / 10,
    p50: toMs(histogram.percentile(50)),
    p95: toMs(histogram.percentile(95)),
    p99: toMs(histogram.percentile(99)),
    max: toMs(histogram.max),
    errors,
  }));
}

export async function runLoad({ url, users, run, warmupMs, durationMs, seed }) {
  const stats = new Map();
  const measureFrom = performance.now() + warmupMs;
  const endAt = measureFrom + durationMs;

  function record(name, nanoseconds, ok) {
    if (!stats.has(name)) {
      stats.set(name, { histogram: createHistogram(), errors: 0 });
    }

    const entry = stats.get(name);
    entry.histogram.record(Math.max(1, nanoseconds));

    if (!ok) {
      entry.errors += 1;
    }
  }

  async function worker(index) {
    const random = createRandom(seed + index);

    while (performance.now() < endAt) {
      const endpoint = endpoints[pickWeighted(random, run.mix)];
      const user = pick(random, users);
      const request = endpoint.request(pick(random, user.plantIds));
      const sentAt = performance.now();
      const ok = await send(url, user.id, request);
      const nanoseconds = Math.round((performance.now() - sentAt) * 1e6);

      if (sentAt >= measureFrom) {
        record(endpoint.name, nanoseconds, ok);

        if (run.mix.length > 1) {
          record(totalName, nanoseconds, ok);
        }
      }
    }
  }

  await Promise.all(
    Array.from({ length: run.concurrency }, (_, index) => worker(index)),
  );

  return summarize(stats, durationMs);
}
```

`run.js`

```js
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { todayInKyiv } from "../../src/shared/dates.js";
import { loadDatabaseUrl, openLoadDatabase } from "./database.js";
import { runLoad } from "./measure.js";
import { scenarios } from "./scenarios.js";
import { startServer } from "./server.js";

const port = 3100;
const warmupMs = 3000;
const durationMs = 10000;
const repetitions = 5;
const workerSeed = 1000;
const metrics = ["p50", "p95", "p99", "rps"];
const resultsDirectory = "docs/audits/lab5/load";
const serverLogFile = "reports/load/server.log";
const budgets = JSON.parse(
  readFileSync(new URL("./budgets.json", import.meta.url), "utf8"),
);

function selectedScenarios() {
  const ids = process.argv.slice(2);

  if (ids.length === 0) {
    return scenarios;
  }

  const unknown = ids.filter((id) => !scenarios.some((s) => s.id === id));

  if (unknown.length > 0) {
    throw new Error(`Unknown scenarios: ${unknown.join(", ")}`);
  }

  return scenarios.filter((scenario) => ids.includes(scenario.id));
}

function isDirty() {
  return (
    execSync("git status --porcelain --untracked-files=no").toString() !== ""
  );
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function aggregate(repeats) {
  return repeats[0].map(({ endpoint }) => {
    const samples = repeats.map((repeat) =>
      repeat.find((row) => row.endpoint === endpoint),
    );
    const row = { endpoint };

    for (const metric of metrics) {
      const values = samples.map((sample) => sample[metric]);
      row[metric] = median(values);
      row[`${metric}Min`] = Math.min(...values);
      row[`${metric}Max`] = Math.max(...values);
    }

    row.errors = samples.reduce((sum, sample) => sum + sample.errors, 0);
    row.requests = samples.reduce((sum, sample) => sum + sample.requests, 0);
    return row;
  });
}

function budgetKey(row) {
  return `${row.scenario} | ${row.users} | ${row.endpoint}`;
}

function toMarkdown(result) {
  const lines = [
    `# Навантаження: ${result.version}`,
    "",
    `${result.date}, ${result.machine}, Node ${result.node}. Розігрів ${warmupMs / 1000} с, замір ${durationMs / 1000} с, повторів ${repetitions}. Значення — медіана повторів, у дужках мінімум–максимум.`,
    "",
    "| Сценарій | Користувачі | Потоки | Ендпоінт | p50, мс | p95, мс | p99, мс | Запитів/с | Помилки |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];

  for (const row of result.rows) {
    lines.push(
      `| ${row.scenario} | ${row.users} | ${row.concurrency} | ${row.endpoint} | ${row.p50} | ${row.p95} (${row.p95Min}–${row.p95Max}) | ${row.p99} | ${row.rps} (${row.rpsMin}–${row.rpsMax}) | ${row.errors} |`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function print(text) {
  process.stdout.write(`${text}\n`);
}

const databaseUrl = loadDatabaseUrl();
const db = await openLoadDatabase(databaseUrl);
const users = await db.users();
const server = await startServer({ databaseUrl, port, logFile: serverLogFile });
const rows = [];
let version;

try {
  version = (await (await fetch(`${server.url}/version`)).json()).version;
  print(`version ${version}`);

  for (const scenario of selectedScenarios()) {
    for (const run of scenario.runs) {
      const runUsers = users.filter(run.users);
      const repeats = [];

      for (let repeat = 0; repeat < repetitions; repeat++) {
        await db.removeCareFrom(todayInKyiv());
        repeats.push(
          await runLoad({
            url: server.url,
            users: runUsers,
            run,
            warmupMs,
            durationMs,
            seed: workerSeed,
          }),
        );
      }

      for (const row of aggregate(repeats)) {
        const result = {
          scenario: scenario.title,
          users: run.label,
          concurrency: run.concurrency,
          ...row,
        };
        rows.push(result);
        print(
          `${result.scenario} | ${result.users} | ${result.concurrency} | ${result.endpoint} | p50 ${result.p50} | p95 ${result.p95} (${result.p95Min}–${result.p95Max}) | p99 ${result.p99} | ${result.rps}/с | помилки ${result.errors}`,
        );
      }
    }
  }
} finally {
  await db.removeCareFrom(todayInKyiv());
  await db.close();
  await server.stop();
}

const name = isDirty() ? `${version}-dirty` : version;
const result = {
  version: name,
  date: new Date().toISOString(),
  machine: `${cpus()[0].model}, ${cpus().length} CPU, ${Math.round(totalmem() / 2 ** 30)} ГБ`,
  node: process.version,
  settings: { warmupMs, durationMs, repetitions, port },
  rows,
};

mkdirSync(resultsDirectory, { recursive: true });
writeFileSync(
  `${resultsDirectory}/${name}.json`,
  `${JSON.stringify(result, null, 2)}\n`,
);
writeFileSync(`${resultsDirectory}/${name}.md`, toMarkdown(result));
print(`saved ${resultsDirectory}/${name}.md`);

const overBudget = rows.filter(
  (row) =>
    budgets[budgetKey(row)] !== undefined && row.p95 > budgets[budgetKey(row)],
);

for (const row of overBudget) {
  print(
    `over budget: ${budgetKey(row)} p95 ${row.p95} > ${budgets[budgetKey(row)]}`,
  );
}

process.exitCode = overBudget.length > 0 ? 1 : 0;
```

`budgets.json` поки порожній, бюджети з'являться після базової лінії:

```json
{}
```

**2. Зміни в `scripts/load/seed.js`.** Перевірка бази і генератор випадкових чисел тепер беруться зі спільних файлів. Дані від цього не змінюються, я перевірила: контрольна сума та сама.

- Перші рядки файлу (імпорти і `const loadDatabaseName`) заміни на:
  ```js
  import pg from "pg";
  import { addDays, todayInKyiv } from "../../src/shared/dates.js";
  import { loadDatabaseUrl } from "./database.js";
  import { createRandom } from "./random.js";
  ```
- Видали цілком функцію `function createRandom(seed) { ... }`. Рядок `const random = createRandom(randomSeed);` під нею залиш.
- Видали цілком функцію `function checkDatabaseUrl(databaseUrl) { ... }`.
- Внизу два рядки
  ```js
  const databaseUrl = process.env.DATABASE_URL;
  checkDatabaseUrl(databaseUrl);
  ```
  заміни одним:
  ```js
  const databaseUrl = loadDatabaseUrl();
  ```

**3. Зміни в `Makefile`.**

У `.PHONY` допиши в кінець `load`:

```make
.PHONY: check run build audit db-up migrate seed test test-db mutation load-db load
```

Після останнього рядка цілі `load-db` (того, що з `ON_ERROR_STOP=1`) натисни Enter і додай ціль. Команда починається з табуляції:

```make
load: build load-db
	DATABASE_URL=$(LOAD_DATABASE_URL) node scripts/load/run.js $(SCENARIOS)
```

Enter важливий: у тебе файл закінчується без переходу на новий рядок, і без нього `load:` приклеїться до попереднього рядка.

**4. `.prettierignore`.** Додай рядок в кінець, теж з нового рядка:

```
docs/audits/lab5/load/
```

Ця папка для результатів, які генерує скрипт. Без цього рядка `make check` у хуку скаржився б на їхнє форматування.

**5. Пробний запуск тільки Н2** (займе приблизно хвилину):

```
make load SCENARIOS=n2
```

**Що маєш побачити:**

- збірку, потім ті самі рядки `make load-db`, що й минулого разу;
- `version 650bc0b`;
- приблизно через 65 с шість рядків `Н2. Типовий день | звичайні | 10 | …`: п'ять ендпоінтів і `усі запити`, всюди `помилки 0`;
- `saved docs/audits/lab5/load/650bc0b-dirty.md`.

`-dirty` у назві тому, що зміни ще не закомічені. Так і має бути: скрипт сам помічає, що міряли код, якого немає в жодному коміті.

**6. Прибери пробні результати і закоміть:**

```
rm docs/audits/lab5/load/650bc0b-dirty.*
npx prettier --check scripts .prettierignore
git add scripts/load Makefile .prettierignore
git commit -m "chore: add load test and make load"
```

Хук має пройти зелений.

Скинь вивід кроку 5, тут потрібні тільки шість рядків Н2. Наступний крок — повний прогін базової лінії на чистому коміті, він триватиме приблизно 20 хвилин.

## User:

> 12/15/2026 0:46:53

version 650bc0b
Н2. Типовий день | звичайні | 10 | GET /plants/:plantId/care | p50 4.5 | p95 12.1 (11.7–12.4) | p99 16.6 | 223/с | помилки 0
Н2. Типовий день | звичайні | 10 | POST /plants/:plantId/care | p50 5.4 | p95 15.7 (15.5–16.2) | p99 21.3 | 232.5/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /plants | p50 3.4 | p95 10.8 (9.5–11.7) | p99 15 | 298.7/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /overview/today | p50 6.6 | p95 15.1 (14.2–15.7) | p99 20.3 | 606.2/с | помилки 0
Н2. Типовий день | звичайні | 10 | GET /overview/stats | p50 7.7 | p95 17.9 (16.7–18.6) | p99 22.7 | 154.8/с | помилки 0
Н2. Типовий день | звичайні | 10 | усі запити | p50 5.7 | p95 14.6 (14.1–15) | p99 19.6 | 1515.2/с | помилки 0
saved docs/audits/lab5/load/650bc0b-dirty.md

## Assistant:

> 12/15/2026 0:47:10

> Planning the full baseline run and its commit.
>
> - Planning the full baseline run and its commit.
> - Tool: Projects
> - **Done**

Скрипт працює: помилок 0, і повтори між собою майже не відрізняються (p95 гуляє в межах 5–8%). Отже, вимірам можна довіряти. Висновки поки не робимо: це тільки один сценарій, і код ще не закомічений.

## Крок 5. Повний прогін базової лінії

**1. Перевір, що код закомічений (крок 6 з минулого разу):**

```
git status --short
git log --oneline -1
```

`git status` має бути порожній, принаймні без літери `M` перед файлами. Останній коміт: `chore: add load test and make load`. Якщо ти ще не комітила, спершу зроби крок 6, інакше результат знову буде з `-dirty`.

**2. Підготуй Mac, щоб цифри не стрибали:**

- підключи зарядку;
- закрий браузер, Telegram і все важке, що не потрібне;
- VS Code і Docker Desktop лишай;
- поки триває прогін, нічого на Mac не роби, кришку не закривай.

Прогін займе приблизно 20 хвилин: 18 замірів × 5 повторів × 13 с, плюс підготовка бази. Скрипт друкує рядок після кожного заміру, тож буде видно, що він не завис.

**3. Запусти:**

```
make load
```

**Що маєш побачити:**

- спершу збірку і `make load-db`, як раніше;
- `version` і sha твого останнього коміту, без `-dirty`;
- 5 рядків `Н1. Базова лінія | звичайні | 1 | …`;
- 6 рядків `Н2. Типовий день | …`;
- 12 рядків `Н3. Обсяг даних | 10 рослин / 100 рослин / 500 рослин | 1 | …`;
- у кінці `saved docs/audits/lab5/load/<sha>.md`, всюди `помилки 0`.

**4. Закоміть результати:**

```
git add docs/audits/lab5/load
git commit -m "docs: add lab 5 baseline load results"
```

Скинь весь вивід від рядка `version` до `saved`. По ньому дивимося, де час росте найшвидше разом з обсягом даних. Далі за цими даними профілюємо і робимо EXPLAIN.

## User:

> 12/15/2026 1:24:31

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

## Assistant:

> 12/15/2026 1:32:40

> Syncing local repo with the step 4 version.
>
> - Profiling the overview's fixed and growing costs.
> - Команда выполнена
> - Writing the probe's exit summary and profile analysis.
> - Команда выполнена
> - Команда выполнена
> - Syncing local repo with the step 4 version.
> - Команда выполнена
> - **Done**

Now the probe and profile summary.

> Listing the files for the remaining changes.
>
> - Команда выполнена
> - Команда выполнена
> - Порівнюємо витрати часу на логування й обробку overview.
> - Команда выполнена
> - Rewriting the file's tail into two functions.
> - Команда выполнена
> - Deciding whether to keep the logged timing resolution or split the data by route.
> - Команда выполнена
> - Switching the profiling summaries from medians to means.
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Comparing timings across the test endpoints and their growth.
> - Tool: Projects
> - Merging endpoint lists so repeats with no requests are skipped.
> - Команда выполнена
> - Команда выполнена
> - Tool: Projects
> - Listing the files for the remaining changes.
> - **Done**

## Що показала базова лінія (`c662720`)

Помилок 0, розкид між повторами вузький, тож цифрам можна вірити. Головне видно в Н3: як змінюється p50, коли в користувача 10, 100 і 500 рослин.

| Ендпоінт               | 10 рослин | 100  | 500  | Зростання |
| ---------------------- | --------- | ---- | ---- | --------- |
| `GET /plants`          | 4.5       | 5.3  | 5.5  | ×1.2      |
| `GET /plants/:id/care` | 5.8       | 6.1  | 6.0  | не росте  |
| `GET /overview/today`  | 7.2       | 10.8 | 13.8 | ×1.9      |
| `GET /overview/stats`  | 8.1       | 14.6 | 19.0 | ×2.3      |

Що з цього випливає:

- **Тільки overview помітно сповільнюється, коли даних більше**, і stats гірше за today. Твоя здогадка підтвердилась, але тепер вона спирається на виміри.
- Overview повільніший навіть при 10 рослинах: на 3–4 мс більше, ніж `/plants`. Отже, у нього є і постійна частина часу, і частина, що росте з даними.
- У Н2 при 10 потоках затримки майже такі самі, як в Н1, хоча запитів у 10 разів більше (1573/с). Схоже, сервер ще не впирається в процесор, а більше чекає. Перевірити це має профіль.

Чого цифри не кажуть: на що саме overview витрачає час. Це може бути БД, Prisma або наш JS. Для цього крок 6.

## Крок 6. `make profile`: CPU, пам'ять, event loop і розклад «БД чи решта»

`make profile` запускає сервер з `src/server.js` з CPU-профайлером. Саме з `src`, а не зібраний `dist`, щоб у профілі було видно, з якого файлу кожна функція. Ще він підключає маленький модуль `probe.js`, який рахує процесор, пам'ять і затримку event loop. Код застосунку не змінюється.

Після прогону скрипт сам збирає звіт: де витрачено CPU (наші модулі, Prisma, бібліотеки, GC), топ-15 функцій і для кожного маршруту, скільки часу пішло на запити до БД, а скільки на все інше.

Заодно я виправила те, на чому впав твій перший прогін. Коли Mac засинав і в повторі не було жодного запиту, скрипт падав. Тепер такий повтор просто не враховується, а в нову колонку «Повтори» пишеться, скільки повторів зараховано.

**1. Нові файли в `scripts/load/`:**

`probe.js`

```js
import { subscribe } from "node:diagnostics_channel";
import { writeFileSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";

const sampleIntervalMs = 1000;
const delay = monitorEventLoopDelay({ resolution: 10 });
let start;
let requests = 0;
let peakRss = 0;
let peakHeapUsed = 0;

function sampleMemory() {
  const { rss, heapUsed } = process.memoryUsage();
  peakRss = Math.max(peakRss, rss);
  peakHeapUsed = Math.max(peakHeapUsed, heapUsed);
}

function toMb(bytes) {
  return Math.round(bytes / 2 ** 20);
}

function toMs(nanoseconds) {
  return Math.round(nanoseconds / 1e4) / 100;
}

subscribe("http.server.request.start", () => {
  requests += 1;

  if (start) {
    return;
  }

  start = {
    time: performance.now(),
    cpu: process.cpuUsage(),
    rss: process.memoryUsage().rss,
  };
  delay.enable();
  setInterval(sampleMemory, sampleIntervalMs).unref();
});

process.on("exit", () => {
  if (!start || !process.env.PROBE_FILE) {
    return;
  }

  sampleMemory();
  const seconds = (performance.now() - start.time) / 1000;
  const cpu = process.cpuUsage(start.cpu);
  const cpuSeconds = (cpu.user + cpu.system) / 1e6;

  writeFileSync(
    process.env.PROBE_FILE,
    JSON.stringify({
      seconds: Math.round(seconds * 10) / 10,
      requests,
      cpuSeconds: Math.round(cpuSeconds * 10) / 10,
      cpuPercent: Math.round((cpuSeconds / seconds) * 100),
      cpuMsPerRequest: Math.round((cpuSeconds / requests) * 1e5) / 100,
      rssStartMb: toMb(start.rss),
      rssPeakMb: toMb(peakRss),
      heapUsedPeakMb: toMb(peakHeapUsed),
      eventLoopDelayMs: {
        p50: toMs(delay.percentile(50)),
        p99: toMs(delay.percentile(99)),
        max: toMs(delay.max),
      },
    }),
  );
});
```

`profile.js`

```js
import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const topCount = 15;
const minorShare = 0.005;
const hiddenRoutes = new Set(["GET /health", "GET /version"]);
const specialFrames = new Set(["(idle)", "(program)", "(garbage collector)"]);

function category({ functionName, url }) {
  if (specialFrames.has(functionName)) {
    return functionName;
  }

  const module = url.match(/\/src\/modules\/([^/]+)\//);

  if (module) {
    return `src/modules/${module[1]}`;
  }

  if (url.includes("/src/generated/")) {
    return "src/generated (Prisma Client)";
  }

  if (url.includes("/src/")) {
    return "src (інше)";
  }

  const library = url.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);

  if (library) {
    return library[1];
  }

  return "Node.js (вбудоване)";
}

function frameName({ functionName, url, lineNumber }) {
  const file = url.replace(/^.*?\/(src|node_modules)\//, "$1/");
  return `${functionName || "(анонімна)"} ${file}:${lineNumber + 1}`;
}

function share(part, total) {
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function readCpuProfile(directory) {
  const file = readdirSync(directory).find((name) =>
    name.endsWith(".cpuprofile"),
  );
  return JSON.parse(readFileSync(join(directory, file), "utf8"));
}

function summarizeCpu(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const categories = new Map();
  const frames = new Map();
  let total = 0;

  profile.samples.forEach((nodeId, index) => {
    const { callFrame } = nodes.get(nodeId);
    const time = profile.timeDeltas[index];
    const group = category(callFrame);
    total += time;
    categories.set(group, (categories.get(group) ?? 0) + time);

    if (!specialFrames.has(callFrame.functionName)) {
      const name = frameName(callFrame);
      frames.set(name, (frames.get(name) ?? 0) + time);
    }
  });

  const busy = total - (categories.get("(idle)") ?? 0);
  const major = [...categories]
    .filter(([, time]) => time >= total * minorShare)
    .sort((a, b) => b[1] - a[1]);
  const minor = total - major.reduce((sum, [, time]) => sum + time, 0);

  return {
    busy,
    total,
    categories: [...major, ["інше, кожне менше 0.5%", minor]],
    frames: [...frames].sort((a, b) => b[1] - a[1]).slice(0, topCount),
  };
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function routeOf(method, url) {
  return `${method} ${url.split("?")[0].replace(/\/\d+/g, "/:id")}`;
}

async function splitDatabaseTime(logFile) {
  const open = new Map();
  const routes = new Map();
  const lines = createInterface({ input: createReadStream(logFile) });

  for await (const line of lines) {
    if (!line.startsWith("{")) {
      continue;
    }

    const entry = JSON.parse(line);

    if (entry.msg === "incoming request") {
      open.set(entry.bpId, {
        route: routeOf(entry.req.method, entry.req.url),
        database: 0,
      });
    } else if (entry.msg === "db query" && open.has(entry.bpId)) {
      open.get(entry.bpId).database += entry.durationMs;
    } else if (entry.msg === "request completed" && open.has(entry.bpId)) {
      const { route, database } = open.get(entry.bpId);
      open.delete(entry.bpId);

      if (!routes.has(route)) {
        routes.set(route, { response: [], database: [] });
      }

      routes.get(route).response.push(entry.responseTime);
      routes.get(route).database.push(database);
    }
  }

  return [...routes]
    .filter(([route]) => !hiddenRoutes.has(route))
    .map(([route, { response, database }]) => ({
      route,
      requests: response.length,
      response: mean(response),
      database: mean(database),
    }));
}

function round(value) {
  return Math.round(value * 10) / 10;
}

export async function profileReport({ directory, probeFile, logFile, title }) {
  const probe = JSON.parse(readFileSync(probeFile, "utf8"));
  const cpu = summarizeCpu(readCpuProfile(directory));
  const routes = await splitDatabaseTime(logFile);
  const lines = [
    `# Профіль: ${title}`,
    "",
    "## Процес",
    "",
    `- Тривалість навантаження: ${probe.seconds} с, запитів: ${probe.requests}.`,
    `- CPU: ${probe.cpuSeconds} с, тобто ${probe.cpuPercent}% одного ядра; ${probe.cpuMsPerRequest} мс CPU на запит.`,
    `- Затримка event loop: p50 ${probe.eventLoopDelayMs.p50} мс, p99 ${probe.eventLoopDelayMs.p99} мс, максимум ${probe.eventLoopDelayMs.max} мс.`,
    `- Пам'ять: rss на старті навантаження ${probe.rssStartMb} МБ, пік ${probe.rssPeakMb} МБ; пік heapUsed ${probe.heapUsedPeakMb} МБ.`,
    "",
    "## Де витрачено CPU (за CPU-профілем)",
    "",
    `Зайнятий час: ${share(cpu.busy, cpu.total)} від усього часу профілю.`,
    "",
    "| Частина | Частка часу |",
    "| --- | --- |",
    ...cpu.categories.map(
      ([name, time]) => `| ${name} | ${share(time, cpu.total)} |`,
    ),
    "",
    `## Топ ${topCount} функцій за власним часом`,
    "",
    "| Функція | Частка зайнятого часу |",
    "| --- | --- |",
    ...cpu.frames.map(
      ([name, time]) => `| \`${name}\` | ${share(time, cpu.busy)} |`,
    ),
    "",
    "## Час запиту: БД і решта (за логами, середні; тривалість запиту до БД у логах округлена до 1 мс)",
    "",
    "| Маршрут | Запитів | Відповідь, мс | Запити до БД, мс | Решта, мс |",
    "| --- | --- | --- | --- | --- |",
    ...routes.map(
      (row) =>
        `| ${row.route} | ${row.requests} | ${round(row.response)} | ${round(row.database)} | ${round(row.response - row.database)} |`,
    ),
  ];

  return `${lines.join("\n")}\n`;
}
```

**2. `scripts/load/server.js`: дві правки.**

Параметри функції `startServer`:

```js
export async function startServer({
  databaseUrl,
  port,
  logFile,
  entry = "dist/server.js",
  nodeArgs = [],
  env = {},
}) {
```

Рядки з `spawn` і `env` заміни на:

```js
const child = spawn(process.execPath, [...nodeArgs, entry], {
  env: {
    ...process.env,
    ...env,
    DATABASE_URL: databaseUrl,
    PORT: String(port),
  },
  stdio: ["ignore", log, log],
});
```

**3. `scripts/load/run.js`: заміни файл цілком.** Змін багато, тому простіше вставити весь файл:

```js
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { todayInKyiv } from "../../src/shared/dates.js";
import { loadDatabaseUrl, openLoadDatabase } from "./database.js";
import { runLoad } from "./measure.js";
import { profileReport } from "./profile.js";
import { scenarios } from "./scenarios.js";
import { startServer } from "./server.js";

const port = 3100;
const warmupMs = 3000;
const durationMs = 10000;
const repetitions = 5;
const workerSeed = 1000;
const metrics = ["p50", "p95", "p99", "rps"];
const resultsDirectory = "docs/audits/lab5/load";
const serverLogFile = "reports/load/server.log";
const profileDirectory = "reports/profile";
const profileResultsDirectory = "docs/audits/lab5/profile";
const probeFile = `${profileDirectory}/probe.json`;
const budgets = JSON.parse(
  readFileSync(new URL("./budgets.json", import.meta.url), "utf8"),
);

const args = process.argv.slice(2);
const profiling = args.includes("--profile");

function selectedScenarios() {
  const ids = args.filter((arg) => arg !== "--profile");

  if (ids.length === 0) {
    return scenarios;
  }

  const unknown = ids.filter((id) => !scenarios.some((s) => s.id === id));

  if (unknown.length > 0) {
    throw new Error(`Unknown scenarios: ${unknown.join(", ")}`);
  }

  return scenarios.filter((scenario) => ids.includes(scenario.id));
}

function isDirty() {
  return (
    execSync("git status --porcelain --untracked-files=no").toString() !== ""
  );
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function aggregate(repeats) {
  const names = [...new Set(repeats.flat().map((row) => row.endpoint))];

  return names.map((endpoint) => {
    const samples = repeats.flatMap((repeat) =>
      repeat.filter((row) => row.endpoint === endpoint),
    );
    const row = { endpoint, repeats: samples.length };

    for (const metric of metrics) {
      const values = samples.map((sample) => sample[metric]);
      row[metric] = median(values);
      row[`${metric}Min`] = Math.min(...values);
      row[`${metric}Max`] = Math.max(...values);
    }

    row.errors = samples.reduce((sum, sample) => sum + sample.errors, 0);
    row.requests = samples.reduce((sum, sample) => sum + sample.requests, 0);
    return row;
  });
}

function budgetKey(row) {
  return `${row.scenario} | ${row.users} | ${row.endpoint}`;
}

function toMarkdown(result) {
  const lines = [
    `# Навантаження: ${result.version}`,
    "",
    `${result.date}, ${result.machine}, Node ${result.node}. Розігрів ${warmupMs / 1000} с, замір ${durationMs / 1000} с, повторів ${repetitions}. Значення — медіана повторів, у дужках мінімум–максимум.`,
    "",
    "| Сценарій | Користувачі | Потоки | Ендпоінт | p50, мс | p95, мс | p99, мс | Запитів/с | Помилки | Повтори |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];

  for (const row of result.rows) {
    lines.push(
      `| ${row.scenario} | ${row.users} | ${row.concurrency} | ${row.endpoint} | ${row.p50} | ${row.p95} (${row.p95Min}–${row.p95Max}) | ${row.p99} | ${row.rps} (${row.rpsMin}–${row.rpsMax}) | ${row.errors} | ${row.repeats} |`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function print(text) {
  process.stdout.write(`${text}\n`);
}

const databaseUrl = loadDatabaseUrl();
const db = await openLoadDatabase(databaseUrl);
const users = await db.users();
const profileOptions = {
  entry: "src/server.js",
  nodeArgs: [
    "--cpu-prof",
    `--cpu-prof-dir=${profileDirectory}`,
    `--import=${new URL("./probe.js", import.meta.url).href}`,
  ],
  env: { PROBE_FILE: probeFile },
};

if (profiling) {
  rmSync(profileDirectory, { recursive: true, force: true });
  mkdirSync(profileDirectory, { recursive: true });
}

const server = await startServer({
  databaseUrl,
  port,
  logFile: serverLogFile,
  ...(profiling ? profileOptions : {}),
});
const rows = [];
let version;

try {
  version = (await (await fetch(`${server.url}/version`)).json()).version;
  print(`version ${version}`);

  for (const scenario of selectedScenarios()) {
    for (const run of scenario.runs) {
      const runUsers = users.filter(run.users);
      const repeats = [];

      for (let repeat = 0; repeat < repetitions; repeat++) {
        await db.removeCareFrom(todayInKyiv());
        repeats.push(
          await runLoad({
            url: server.url,
            users: runUsers,
            run,
            warmupMs,
            durationMs,
            seed: workerSeed,
          }),
        );
      }

      for (const row of aggregate(repeats)) {
        const result = {
          scenario: scenario.title,
          users: run.label,
          concurrency: run.concurrency,
          ...row,
        };
        rows.push(result);
        print(
          `${result.scenario} | ${result.users} | ${result.concurrency} | ${result.endpoint} | p50 ${result.p50} | p95 ${result.p95} (${result.p95Min}–${result.p95Max}) | p99 ${result.p99} | ${result.rps}/с | помилки ${result.errors} | повторів ${result.repeats}`,
        );
      }
    }
  }
} finally {
  await db.removeCareFrom(todayInKyiv());
  await db.close();
  await server.stop();
}

async function saveProfile(name) {
  const scenarioList = selectedScenarios();
  const report = await profileReport({
    directory: profileDirectory,
    probeFile,
    logFile: serverLogFile,
    title: `${name}, ${scenarioList.map((scenario) => scenario.title).join(", ")}`,
  });
  const file = `${profileResultsDirectory}/${name}-${scenarioList.map((scenario) => scenario.id).join("-")}.md`;

  mkdirSync(profileResultsDirectory, { recursive: true });
  writeFileSync(file, report);
  print(report);
  print(`saved ${file}`);
  return 0;
}

function saveLoadResults(name) {
  const result = {
    version: name,
    date: new Date().toISOString(),
    machine: `${cpus()[0].model}, ${cpus().length} CPU, ${Math.round(totalmem() / 2 ** 30)} ГБ`,
    node: process.version,
    settings: { warmupMs, durationMs, repetitions, port },
    rows,
  };

  mkdirSync(resultsDirectory, { recursive: true });
  writeFileSync(
    `${resultsDirectory}/${name}.json`,
    `${JSON.stringify(result, null, 2)}\n`,
  );
  writeFileSync(`${resultsDirectory}/${name}.md`, toMarkdown(result));
  print(`saved ${resultsDirectory}/${name}.md`);

  const overBudget = rows.filter(
    (row) =>
      budgets[budgetKey(row)] !== undefined &&
      row.p95 > budgets[budgetKey(row)],
  );

  for (const row of overBudget) {
    print(
      `over budget: ${budgetKey(row)} p95 ${row.p95} > ${budgets[budgetKey(row)]}`,
    );
  }

  return overBudget.length > 0 ? 1 : 0;
}

const name = isDirty() ? `${version}-dirty` : version;
process.exitCode = profiling ? await saveProfile(name) : saveLoadResults(name);
```

**4. `Makefile`.**

У `.PHONY` допиши в кінець `profile`:

```make
.PHONY: check run build audit db-up migrate seed test test-db mutation load-db load profile
```

У кінець файлу додай ціль. Як і минулого разу: з нового рядка, команда з табуляції.

```make
profile: load-db
	DATABASE_URL=$(LOAD_DATABASE_URL) node scripts/load/run.js --profile $(or $(SCENARIOS),n2)
```

Без параметра запуститься Н2, як записано в spec.

**5. `.prettierignore`.** Додай в кінець, з нового рядка:

```
docs/audits/lab5/profile/
```

**6. Закоміть код до прогону** (щоб звіт мав чистий sha):

```
git status --short
npx prettier --check scripts .prettierignore
git add scripts/load Makefile .prettierignore
git commit -m "chore: add make profile"
```

Якщо в `git status` видно результати базової лінії (`docs/audits/lab5/load/c662720.*`), закоміть їх перед цим окремим комітом `docs: add lab 5 baseline load results`.

**7. Запусти профіль Н2** (приблизно півтори хвилини):

```
caffeinate -dimsu make profile
```

**Що маєш побачити:**

- `make load-db`;
- `version <sha>` і шість рядків Н2, у кожному `повторів 5`;
- звіт з чотирма розділами: «Процес», «Де витрачено CPU», «Топ 15 функцій», «Час запиту: БД і решта»;
- `saved docs/audits/lab5/profile/<sha>-n2.md`.

Затримки тут вищі, ніж у базовій лінії: профайлер сам навантажує процес. З базовою лінією ці цифри не порівнюємо, дивимося тільки на частки.

**8. Профіль Н3** (приблизно 13 хвилин): раджу запустити, бо саме в Н3 overview росте з даними.

```
caffeinate -dimsu make profile SCENARIOS=n3
```

**9. Закоміть звіти:**

```
git add docs/audits/lab5/profile
git commit -m "docs: add lab 5 profiles"
```

Скинь обидва звіти, від `# Профіль` до кінця. Сам `.cpuprofile` лежить у `reports/profile/`, у git він не йде. Якщо захочеш побачити графік, його можна відкрити в Chrome DevTools (вкладка Performance → Load profile), але для аудиту вистачить таблиць зі звіту. Наступний крок — EXPLAIN ANALYZE запитів overview для користувача з 500 рослинами.

## User:

> 12/15/2026 1:58:32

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

## Assistant:

> 12/15/2026 2:01:12

> - Tool: Projects
> - Choosing the psql approach for the plan check.
> - Команда выполнена
> - Команда выполнена
> - Choosing a query form for the output.
> - Команда выполнена
> - Planning an SQL script to profile the slow queries.
> - Команда выполнена
> - Choosing psql output formats for the explain section.
> - Команда выполнена
> - Аналізую профіль навантаження та очікування.
> - Tool: Projects
> - Команда выполнена
> - **Done**

## Що показав профіль Н3 (`51f286a`)

Затримки під профайлером вийшли такі самі, як у базовій лінії, тож прогін чесний. Головне по розділах звіту:

- **Процес більше чекає, ніж рахує.** CPU зайнятий на 48% одного ядра, і 66% часу профілю процес простоює. Отже, вузьке місце не в процесорі Node.
- **Event loop не блокується.** У звіті p50 10.1 мс і p99 12.3 мс, але `probe.js` міряє з кроком 10 мс, і цей крок входить у кожне значення. Справжня затримка приблизно 0.1 мс (p50) і 2.3 мс (p99). Так це й запишемо в аудит, з поясненням.
- **Пам'ять:** `heapUsed` тримається біля 116 МБ, витоку не видно. rss виріс до 302 МБ, але велика частина цього — дані самого профайлера за 13 хвилин запису.
- **На що йде CPU:**
  - Prisma Client — приблизно третина зайнятого часу;
  - серіалізація JSON у Fastify — 9%;
  - власний код overview — лише близько 7% (`toDateString` 3.1% і `addDays` 2.6%). Розклад у JS не винен.
- **Розклад часу запиту:**

  | Маршрут           | Відповідь, мс | Операції з БД, мс | Решта, мс |
  | ----------------- | ------------- | ----------------- | --------- |
  | `/plants`         | 3.3           | 2.6               | 0.6       |
  | `/overview/today` | 8.1           | 5.3               | 2.9       |
  | `/overview/stats` | 10.7          | 7.2               | 3.5       |

  В overview приблизно дві третини часу йде на операції з БД через Prisma. Решта — це BEGIN і COMMIT транзакції (вони не логуються) плюс JS. Обидві частини більші, ніж в інших маршрутах.

Тут важлива одна застережка: колонка «Операції з БД» — це сума часу Prisma, мережі і самої БД. Скільки з цього займає сама PostgreSQL, покаже тільки EXPLAIN.

Ти надіслала лише звіт Н3. Якщо профіль Н2 теж робила, скинь потім його розділи «Процес» і «Час запиту». Він потрібен для пункту «CPU проти очікування» під типовим навантаженням.

## Крок 7. EXPLAIN ANALYZE: `make explain`

Запити такі самі, як ті, що надсилає Prisma: зі списком id рослин у `IN (...)`. Скрипт проганяє все двічі. Перший прохід лише прогріває кеш, результат другого зберігається у файл.

**1. Створи `scripts/load/explain.sql`:**

```sql
\pset footer off
\echo '== Кількість рядків'
SELECT
  (SELECT count(*) FROM "User") AS users,
  (SELECT count(*) FROM "Plant") AS plants,
  (SELECT count(*) FROM "CareEvent") AS care_events;

\echo '== Пробні користувачі'
SELECT p."userId", count(DISTINCT p.id) AS plants, count(e.id) AS care_events
FROM "Plant" p
LEFT JOIN "CareEvent" e ON e."plantId" = p.id
WHERE p."userId" IN (2010, 2100, 2500)
GROUP BY p."userId"
ORDER BY p."userId";

\echo '== Індекси'
SELECT relname AS table_name, indexrelname AS index_name,
  pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes
WHERE relname IN ('User', 'Plant', 'CareEvent')
ORDER BY relname, indexrelname;

\pset format unaligned
SELECT string_agg(id::text, ',' ORDER BY id) AS ids10 FROM "Plant" WHERE "userId" = 2010 \gset
SELECT string_agg(id::text, ',' ORDER BY id) AS ids100 FROM "Plant" WHERE "userId" = 2100 \gset
SELECT string_agg(id::text, ',' ORDER BY id) AS ids500 FROM "Plant" WHERE "userId" = 2500 \gset

\echo '== З1. Користувач (2500)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, name FROM "User" WHERE id = 2500 LIMIT 1;

\echo '== З11. Рослини користувача (2500)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM "Plant" WHERE "userId" = 2500 ORDER BY id;

\echo '== З12. Останні дати, 10 рослин (2010)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT "plantId", type, max(date) FROM "CareEvent"
WHERE "plantId" IN (:ids10) GROUP BY "plantId", type;

\echo '== З12. Останні дати, 100 рослин (2100)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT "plantId", type, max(date) FROM "CareEvent"
WHERE "plantId" IN (:ids100) GROUP BY "plantId", type;

\echo '== З12. Останні дати, 500 рослин (2500)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT "plantId", type, max(date) FROM "CareEvent"
WHERE "plantId" IN (:ids500) GROUP BY "plantId", type;

\echo '== З13. Відмітки за 30 днів, 500 рослин (2500)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT "plantId", type, count(*) FROM "CareEvent"
WHERE "plantId" IN (:ids500)
  AND date BETWEEN DATE :'today' - 29 AND DATE :'today'
GROUP BY "plantId", type;
```

Номери З1, З11, З12, З13 відповідають таблиці з розділу 7 spec.

**2. `Makefile`.**

У `.PHONY` допиши в кінець `explain`:

```make
.PHONY: check run build audit db-up migrate seed test test-db mutation load-db load profile explain
```

У кінець файлу додай ціль, з нового рядка, кожна команда з табуляції:

```make
explain: load-db
	mkdir -p docs/audits/lab5/explain
	docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql > /dev/null
	docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql | sed -E 's/\{[0-9,]{40,}\}/{…}/' | tee docs/audits/lab5/explain/$$(git rev-parse --short HEAD).txt
```

`sed` замінює список із 500 id на `{…}`, щоб план можна було прочитати.

**3. Закоміть і запусти:**

```
git add scripts/load/explain.sql Makefile
git commit -m "chore: add make explain"
make explain
```

**Що маєш побачити:**

- після `make load-db`: `203 | 7218 | 617023`;
- пробні: `2010 | 10 | 881`, `2100 | 100 | 7988`, `2500 | 500 | 43160`;
- таблицю з 6 індексами і їхніми розмірами;
- шість планів, кожен закінчується рядком `Execution Time`.

У трьох планах З12 звертай увагу на рядок `Index Only Scan ... rows=`. Він показує, скільки рядків PostgreSQL прочитав, щоб знайти останню дату догляду.

**4. Закоміть результат:**

```
git add docs/audits/lab5/explain
git commit -m "docs: add lab 5 explain analyze"
```

Скинь вивід `make explain` від `== Кількість рядків` до кінця. За ним визначимо, що саме в overview є боттлнеком і що виправляємо. Після цього виносимо модуль у бібліотеку.

## User:

> 12/15/2026 2:02:11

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

## Assistant:

> 12/15/2026 2:02:40

> Measuring how busy the main thread is under load.
>
> - Measuring how busy the main thread is under load.
> - Tool: Projects
> - **Done**

Дякую, профіль Н2 зберегла. Він доповнює Н3 саме в частині «CPU проти очікування», і вийшло два різні режими.

- **Під Н2 сервер упирається в процесор.** Головний потік зайнятий 93% часу, вільного лише 7%. Це близько до межі: якщо навантаження ще зросте, запити почнуть стояти в черзі. У Н3 з 1 потоком було навпаки, процес здебільшого чекав.
- «117% одного ядра» в рядку CPU — не помилка. `process.cpuUsage` рахує всі потоки процесу, тобто ще збирач сміття і фонові потоки Node, тому виходить більше 100%. Насиченість головного потоку краще видно з профілю: 93%.
- **Найбільший споживач CPU — Prisma Client**, приблизно 37% зайнятого часу. Власний код overview займає 4.1%, плюс `addDays` 2.6% і `toDateString` 2.3%.
- **Event loop:** якщо відняти крок вимірювання 10 мс, p99 приблизно 1.6 мс, максимум приблизно 25 мс. Тобто довгих блокувань немає.
- **Пам'ять:** `heapUsed` тримається біля 122 МБ, як і в Н3.

Для аудиту я ще порахувала, скільки часу сервера в Н2 йде на кожен маршрут: кількість запитів × середній час відповіді з таблиці «Час запиту».

- overview today: 40 805 × 5.7 ≈ 233 с;
- overview stats: 10 260 × 7 ≈ 72 с;
- усі маршрути разом: ≈ 480 с.

**Overview — це половина запитів, але приблизно 63% усього часу обробки в типовому дні.** І тільки в overview помітна «решта» поза операціями з БД: 2.1–2.2 мс проти 0–0.6 мс в інших маршрутах. Це схоже на BEGIN і COMMIT інтерактивної транзакції, але логи їх не бачать, тож перевірити поки не можемо.

Отже, overview найвразливіший за двома вимірами одразу: найдорожчий у типовому дні і найшвидше сповільнюється з даними. Лишилось з'ясувати, яка саме частина його роботи в БД дорожча.

Наступна дія та сама, крок 7: створи `scripts/load/explain.sql`, додай ціль у Makefile, закоміть і запусти `make explain`. Скинь вивід від `== Кількість рядків` до кінця.

## User:

> 12/15/2026 2:05:00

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

## Assistant:

> 12/15/2026 2:06:09

> Weighing the remaining fix options and recommending one.
>
> - Weighing a single raw query against the transaction and the groupBy.
> - Команда выполнена
> - Weighing the remaining fix options and recommending one.
> - Tool: Projects
> - **Done**

Тепер ми точно знаємо, де саме overview втрачає час.

## Що показав EXPLAIN

| Запит                   | 10 рослин                | 100                 | 500                      |
| ----------------------- | ------------------------ | ------------------- | ------------------------ |
| З1 користувач           | —                        | —                   | 0.01 мс                  |
| З11 рослини             | —                        | —                   | 0.09 мс                  |
| **З12 останні дати**    | 881 → 15 рядків, 0.15 мс | 7 988 → 164, 1.4 мс | **43 160 → 808, 7.5 мс** |
| З13 відмітки за 30 днів | —                        | —                   | 2 319 → 783, 1.0 мс      |

(«881 → 15» означає: прочитано 881 рядок, щоб видати 15.)

**Боттлнек — запит З12 в overview.** Щоб знайти останній полив кожної рослини, PostgreSQL читає всю історію відміток цих рослин. Для 500 рослин це 43 тисячі рядків заради 808 результатів, приблизно 53 зайвих рядки на кожен потрібний. Звідси дві речі:

- час росте з кількістю відміток, а не рослин. Тобто З12 сповільнюватиметься з кожним днем, навіть якщо рослин не додається;
- при 500 рослинах саме З12 дає приблизно половину часу overview/today (7.5 мс з 13.8 мс p50).

Інші запити дешеві й не ростуть. Індекси є і використовуються, і жодного «відсутнього індексу» тут немає.

Одна дрібниця для аудиту: база щойно створена, VACUUM на ній ще не проходив. Тому в плані на 10 рослин видно `Heap Fetches: 881`, а для 100 і 500 рослин PostgreSQL обрав bitmap scan. На висновок це не впливає: прочитаних рядків стільки ж.

## Кандидати в топ-3 для аудиту

1. **З12 читає всю історію відміток.** Доказ: EXPLAIN і крива Н3 (stats ×2.3, today ×1.9).
2. **Інтерактивна транзакція в overview.** У кожному overview-запиті є приблизно 2 мс «решти» поза операціями з БД, в інших маршрутах до 0.6 мс. Overview — 63% часу сервера в типовому дні, тому ця постійна ціна важить.
3. **Prisma Client навантажує процесор.** Під Н2 головний потік зайнятий на 93%, з них приблизно 37% — Prisma. При більшому навантаженні сервер першим упреться в CPU.

## Що виправляємо: тут потрібне твоє рішення

**В1. Один SQL-запит замість транзакції з трьох запитів.** Раджу саме його. Рослини разом з останньою датою, а для stats ще й з кількістю за 30 днів, читаються одним запитом. Для кожної рослини PostgreSQL бере з індексу тільки один найсвіжіший рядок, а не всю історію.

- Плюси:
  - виправляє одразу №1 і №2: один запит — це один знімок бази, тому окрема транзакція не потрібна, і зникають BEGIN і COMMIT;
  - час залежить від кількості рослин, а не від довжини історії;
  - Prisma менше обробляє.
- Я перевірила в себе: для stats при 500 рослинах виходить 5.6 мс за все замість приблизно 8.5 мс на три запити, плюс зникають три зайві обміни з БД.
- Мінуси:
  - у репозиторії з'являється SQL, написаний руками (`$queryRaw`);
  - треба оновити правило 19 і розділ 7 у spec;
  - інтеграційні тести overview мають це покрити.

**В2. Переписати тільки З12, транзакцію лишити.**

- Плюси: менша зміна, правило 19 не чіпаємо.
- Мінуси: виправляє тільки №1, а 2 мс транзакції лишаються на кожному overview-запиті.

**В3. Зберігати дату останнього догляду в самій рослині** (колонки на кшталт `lastWateredOn`).

- Плюси: overview читає одну таблицю, це найшвидше.
- Мінуси:
  - потрібні міграція і зміни в модулі care;
  - при видаленні відмітки дату треба перераховувати;
  - зміна зачіпає інший модуль, тож ризик найбільший. Для лаби це забагато.

## Що далі (після твого вибору)

1. **Винесення overview у бібліотеку `packages/overview` на TS.**
   - Бібліотека визначає інтерфейс сховища (`OverviewStore`) і годинник (`Clock`).
   - Логіку розкладу і сервіс приймає через DI.
   - Prisma, Fastify і контексту запиту в бібліотеці немає.
   - Реалізація сховища на Prisma лишається в застосунку.
   - Це чистий рефакторинг: поведінка та сама, тести зелені.
2. **Виправлення окремим комітом,** у реалізації сховища в застосунку.
3. **Повторний `make load`,** таблиця «до/після» і бюджети p95 у `budgets.json`.

Виправлення ставимо після винесення, щоб заміри «після» показували ефект саме виправлення, а не рефакторингу.

Напиши, що обираєш: В1, В2 чи В3. Після цього дам крок 8, створення пакета.

## User:

> 12/15/2026 2:10:00

беру в1. правило 19 тоді переформулюй так, що overview читає все одним запитом, а один запит у postgres і так бачить один знімок бази, тому окрема транзакція не потрібна. і глянь, чи є adr про транзакцію overview, його тоді теж треба позначити

і по порядку: якщо спершу виносимо, а потім виправляємо, то щоб «після» показувало саме виправлення, давай після винесення я прожену make load SCENARIOS=n3, а повний make load уже після виправлення. давай крок 8

## Assistant:

> 12/15/2026 2:13:53

> - Planning dependency rules and test layout for the package.
> - Команда выполнена
> - Перевірка статусу ADR 0007 після нових даних.
> - Команда выполнена
> - Checking how dueItems takes its date function.
> - Команда выполнена
> - Reviewing the overview module's typed API.
> - Команда выполнена
> - Porting the schedule tests and adding overview tests.
> - Команда выполнена
> - Checking the test results and package.json changes.
> - Команда выполнена
> - Writing the commit message and checking the npm install.
> - Команда выполнена
> - Команда выполнена
> - Tool: Projects
> - **Done**

**ADR є, це 0007.** Рішення там звучить так: власний репозиторій overview, який читає дані «в одній транзакції REPEATABLE READ». В1 замінює саме цю частину, а власний репозиторій тільки для читання лишається. Тому 0007 отримає статус «Частково замінено ADR-0013», так само як 0003 колись отримав «Частково замінено ADR-0007».

Ще одна деталь для аудиту: серед наслідків у 0007 написано, що читаються «тільки останні дати». EXPLAIN показав, що це не так: `groupBy` з `MAX` читає всю історію відміток. Отже, ADR 0013 виправляє і хибне припущення, а не тільки транзакцію.

ADR 0005 теж згадує REPEATABLE READ як аргумент за PostgreSQL. Але саме рішення 0005 (PostgreSQL + Prisma) лишається чинним, тож статус там не міняємо. Нумерація така: **0012** — межа модуля і дизайн DI, **0013** — один запит замість транзакції.

**Правило 19** застосуємо в кроці з виправленням, разом з кодом. Чернетка за твоїм наміром:

> 19. **Узгоджене читання.** `GET /overview/today` і `GET /overview/stats` читають рослини разом з останніми датами догляду, а для статистики ще й з кількістю відміток за період, одним SQL-запитом. Один запит у PostgreSQL бачить один знімок бази, тому окрема транзакція не потрібна. Решта сценаріїв змінює дані одним запитом, а цілісність тримають обмеження БД.

**Порядок** погоджую. Після винесення `make load SCENARIOS=n3` покаже, що рефакторинг швидкість не змінив, а повний `make load` після виправлення — ефект саме виправлення.

## Крок 8. Бібліотека `packages/overview` на TS (застосунок поки не чіпаємо)

Що буде в бібліотеці:

- `types.ts` — публічний контракт. Головне тут два порти, через які бібліотека отримує все ззовні:
  - `OverviewStore` — звідки брати дані;
  - `Calendar` — яка сьогодні дата і як перетворити момент часу на дату.
- `schedule.ts` — логіка розкладу, перенесена з `overview.schedule.js`. Різниця одна: дату створення рослини вона рахує через `calendar.dateOf`, а не через жорстко вшитий Київ.
- `overview.ts` — `createOverview({ store, calendar })`. `userId` передається явним параметром, контексту запиту бібліотека не знає.
- `calendar.ts` — готова реалізація календаря для будь-якого часового поясу.
- Prisma, Fastify і `src/` бібліотека не імпортує взагалі.

У цьому кроці бібліотека з'являється поруч зі старим кодом, і застосунок її ще не використовує. Підключимо в кроці 9.

**1. Файли пакета.**

`packages/overview/package.json`

```json
{
  "name": "@plant-tracker/overview",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts"
  }
}
```

`packages/overview/src/types.ts`

```ts
export type CareType = "water" | "fertilize";

export type IsoDate = string;

export interface OverviewPlant {
  id: number;
  name: string;
  wateringIntervalDays: number;
  fertilizingIntervalDays: number | null;
  createdAt: Date;
}

export interface LastCare {
  plantId: number;
  type: CareType;
  date: IsoDate;
}

export interface CareCount {
  plantId: number;
  type: CareType;
  count: number;
}

export interface DueData {
  plants: OverviewPlant[];
  lastDates: LastCare[];
}

export interface StatsData extends DueData {
  counts: CareCount[];
}

export interface OverviewStore {
  loadDue(userId: number): Promise<DueData>;
  loadStats(userId: number, from: IsoDate, to: IsoDate): Promise<StatsData>;
}

export interface Calendar {
  today(): IsoDate;
  dateOf(moment: Date): IsoDate;
}

export interface DueItem {
  plantId: number;
  plantName: string;
  type: CareType;
  dueDate: IsoDate;
}

export interface OverdueItem extends DueItem {
  daysOverdue: number;
}

export interface TodayOverview {
  date: IsoDate;
  today: DueItem[];
  overdue: OverdueItem[];
}

export interface PlantStats {
  plantId: number;
  plantName: string;
  water: number;
  fertilize: number;
}

export interface StatsOverview {
  from: IsoDate;
  to: IsoDate;
  totals: { water: number; fertilize: number };
  plants: PlantStats[];
  overdueCount: number;
}

export interface Overview {
  today(userId: number): Promise<TodayOverview>;
  stats(userId: number): Promise<StatsOverview>;
}

export interface OverviewDependencies {
  store: OverviewStore;
  calendar: Calendar;
}
```

`packages/overview/src/dates.ts`

```ts
import type { IsoDate } from "./types.ts";

const dayInMs = 24 * 60 * 60 * 1000;

function parseDate(date: IsoDate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(parseDate(date) + days * dayInMs).toISOString().slice(0, 10);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseDate(to) - parseDate(from)) / dayInMs);
}
```

`packages/overview/src/calendar.ts`

```ts
import type { Calendar } from "./types.ts";

export function createZonedCalendar(timeZone: string): Calendar {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return {
    today: () => format.format(new Date()),
    dateOf: (moment) => format.format(moment),
  };
}
```

`packages/overview/src/schedule.ts`

```ts
import { addDays, daysBetween } from "./dates.ts";
import type {
  Calendar,
  CareType,
  DueItem,
  IsoDate,
  LastCare,
  OverdueItem,
  OverviewPlant,
} from "./types.ts";

const careTypes: {
  type: CareType;
  interval: (plant: OverviewPlant) => number | null;
}[] = [
  { type: "water", interval: (plant) => plant.wateringIntervalDays },
  { type: "fertilize", interval: (plant) => plant.fertilizingIntervalDays },
];

function byDueDate(a: DueItem, b: DueItem): number {
  return a.dueDate.localeCompare(b.dueDate) || a.plantId - b.plantId;
}

export function findFor<T extends { plantId: number; type: CareType }>(
  items: T[],
  plantId: number,
  type: CareType,
): T | undefined {
  return items.find((item) => item.plantId === plantId && item.type === type);
}

export function dueItems(
  plants: OverviewPlant[],
  lastDates: LastCare[],
  calendar: Calendar,
): DueItem[] {
  const items: DueItem[] = [];

  for (const plant of plants) {
    for (const { type, interval } of careTypes) {
      const days = interval(plant);

      if (days === null) {
        continue;
      }

      const lastDate = findFor(lastDates, plant.id, type)?.date;
      const dueDate = lastDate
        ? addDays(lastDate, days)
        : calendar.dateOf(plant.createdAt);

      items.push({ plantId: plant.id, plantName: plant.name, type, dueDate });
    }
  }

  return items;
}

export function todayItems(items: DueItem[], today: IsoDate): DueItem[] {
  return items.filter((item) => item.dueDate === today).sort(byDueDate);
}

export function overdueItems(items: DueItem[], today: IsoDate): OverdueItem[] {
  return items
    .filter((item) => item.dueDate < today)
    .sort(byDueDate)
    .map((item) => ({
      ...item,
      daysOverdue: daysBetween(item.dueDate, today),
    }));
}
```

`packages/overview/src/overview.ts`

```ts
import { addDays } from "./dates.ts";
import { dueItems, findFor, overdueItems, todayItems } from "./schedule.ts";
import type { Overview, OverviewDependencies } from "./types.ts";

const statsPeriodDays = 30;

export function createOverview({
  store,
  calendar,
}: OverviewDependencies): Overview {
  return {
    async today(userId) {
      const today = calendar.today();
      const { plants, lastDates } = await store.loadDue(userId);
      const items = dueItems(plants, lastDates, calendar);

      return {
        date: today,
        today: todayItems(items, today),
        overdue: overdueItems(items, today),
      };
    },

    async stats(userId) {
      const today = calendar.today();
      const from = addDays(today, -(statsPeriodDays - 1));
      const { plants, lastDates, counts } = await store.loadStats(
        userId,
        from,
        today,
      );

      const perPlant = plants.map((plant) => ({
        plantId: plant.id,
        plantName: plant.name,
        water: findFor(counts, plant.id, "water")?.count ?? 0,
        fertilize: findFor(counts, plant.id, "fertilize")?.count ?? 0,
      }));

      const overduePlantIds = new Set(
        overdueItems(dueItems(plants, lastDates, calendar), today).map(
          (item) => item.plantId,
        ),
      );

      return {
        from,
        to: today,
        totals: {
          water: perPlant.reduce((sum, plant) => sum + plant.water, 0),
          fertilize: perPlant.reduce((sum, plant) => sum + plant.fertilize, 0),
        },
        plants: perPlant,
        overdueCount: overduePlantIds.size,
      };
    },
  };
}
```

`packages/overview/src/index.ts`

```ts
export { createOverview } from "./overview.ts";
export { createZonedCalendar } from "./calendar.ts";
export type {
  Calendar,
  CareCount,
  CareType,
  DueData,
  DueItem,
  IsoDate,
  LastCare,
  OverdueItem,
  Overview,
  OverviewDependencies,
  OverviewPlant,
  OverviewStore,
  PlantStats,
  StatsData,
  StatsOverview,
  TodayOverview,
} from "./types.ts";
```

**2. Тести пакета.**

`packages/overview/tests/schedule.test.ts`: це ті самі тести, що в `tests/unit/overview.schedule.test.js`, тільки з типами, і `dueItems` тепер отримує київський календар. Старий файл видалимо в кроці 9.

```ts
import { describe, expect, it } from "vitest";
import { createZonedCalendar } from "../src/calendar.ts";
import {
  dueItems,
  findFor,
  overdueItems,
  todayItems,
} from "../src/schedule.ts";
import type {
  CareType,
  DueItem,
  LastCare,
  OverviewPlant,
} from "../src/types.ts";

const kyiv = createZonedCalendar("Europe/Kyiv");

function plant(overrides: Partial<OverviewPlant> = {}): OverviewPlant {
  return {
    id: 1,
    name: "Монстера",
    wateringIntervalDays: 7,
    fertilizingIntervalDays: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

function item(plantId: number, type: CareType, dueDate: string): DueItem {
  return { plantId, plantName: `plant ${plantId}`, type, dueDate };
}

describe("findFor", () => {
  const items: { plantId: number; type: CareType; count: number }[] = [
    { plantId: 1, type: "water", count: 3 },
    { plantId: 1, type: "fertilize", count: 1 },
    { plantId: 2, type: "water", count: 5 },
  ];

  it("finds the item with the same plant and type", () => {
    expect(findFor(items, 1, "fertilize")).toEqual(items[1]);
    expect(findFor(items, 2, "water")).toEqual(items[2]);
  });

  it("returns undefined when only the plant or only the type matches", () => {
    expect(findFor(items, 2, "fertilize")).toBeUndefined();
    expect(findFor(items, 3, "water")).toBeUndefined();
  });
});

describe("dueItems", () => {
  it("returns nothing when there are no plants", () => {
    expect(dueItems([], [], kyiv)).toEqual([]);
  });

  it("skips fertilizing when the interval is null", () => {
    expect(
      dueItems([plant({ fertilizingIntervalDays: null })], [], kyiv),
    ).toEqual([
      {
        plantId: 1,
        plantName: "Монстера",
        type: "water",
        dueDate: "2026-12-01",
      },
    ]);
  });

  it("uses the creation date for every type without care events", () => {
    expect(
      dueItems([plant({ fertilizingIntervalDays: 30 })], [], kyiv),
    ).toEqual([
      {
        plantId: 1,
        plantName: "Монстера",
        type: "water",
        dueDate: "2026-12-01",
      },
      {
        plantId: 1,
        plantName: "Монстера",
        type: "fertilize",
        dueDate: "2026-12-01",
      },
    ]);
  });

  it.each([
    { createdAt: "2026-12-04T22:30:00Z", dueDate: "2026-12-05" },
    { createdAt: "2026-06-30T21:30:00Z", dueDate: "2026-07-01" },
    { createdAt: "2026-06-30T20:30:00Z", dueDate: "2026-06-30" },
  ])(
    "takes the creation date in Kyiv: $createdAt → $dueDate",
    ({ createdAt, dueDate }) => {
      const [water] = dueItems(
        [plant({ createdAt: new Date(createdAt) })],
        [],
        kyiv,
      );

      expect(water.dueDate).toBe(dueDate);
    },
  );

  it.each([
    { last: "2026-12-01", interval: 7, dueDate: "2026-12-08" },
    { last: "2026-12-28", interval: 7, dueDate: "2027-01-04" },
    { last: "2027-02-25", interval: 5, dueDate: "2027-03-02" },
    { last: "2028-02-27", interval: 2, dueDate: "2028-02-29" },
    { last: "2026-10-20", interval: 10, dueDate: "2026-10-30" },
  ])(
    "adds the interval to the last date: $last + $interval → $dueDate",
    ({ last, interval, dueDate }) => {
      const [water] = dueItems(
        [plant({ wateringIntervalDays: interval })],
        [{ plantId: 1, type: "water", date: last }],
        kyiv,
      );

      expect(water.dueDate).toBe(dueDate);
    },
  );

  it("uses only the last date of the same plant and type", () => {
    const plants = [
      plant({ id: 1, fertilizingIntervalDays: 30 }),
      plant({ id: 2, name: "Фікус", wateringIntervalDays: 3 }),
    ];
    const lastDates: LastCare[] = [
      { plantId: 1, type: "water", date: "2026-12-03" },
      { plantId: 2, type: "fertilize", date: "2026-12-02" },
    ];

    expect(dueItems(plants, lastDates, kyiv)).toEqual([
      {
        plantId: 1,
        plantName: "Монстера",
        type: "water",
        dueDate: "2026-12-10",
      },
      {
        plantId: 1,
        plantName: "Монстера",
        type: "fertilize",
        dueDate: "2026-12-01",
      },
      { plantId: 2, plantName: "Фікус", type: "water", dueDate: "2026-12-01" },
    ]);
  });
});

describe("todayItems", () => {
  const today = "2026-12-05";

  it("keeps only items due today", () => {
    const items = [
      item(1, "water", "2026-12-04"),
      item(2, "water", today),
      item(3, "water", "2026-12-06"),
    ];

    expect(todayItems(items, today)).toEqual([item(2, "water", today)]);
  });

  it("sorts items by plant id", () => {
    const items = [
      item(3, "water", today),
      item(1, "water", today),
      item(1, "fertilize", today),
      item(2, "water", today),
    ];

    expect(todayItems(items, today)).toEqual([
      item(1, "water", today),
      item(1, "fertilize", today),
      item(2, "water", today),
      item(3, "water", today),
    ]);
  });

  it("returns nothing when no item is due today", () => {
    expect(todayItems([item(1, "water", "2026-12-04")], today)).toEqual([]);
  });
});

describe("overdueItems", () => {
  const today = "2026-12-05";

  it("keeps only items due before today and counts overdue days", () => {
    const items = [
      item(1, "water", "2026-12-04"),
      item(2, "water", today),
      item(3, "water", "2026-12-06"),
    ];

    expect(overdueItems(items, today)).toEqual([
      { ...item(1, "water", "2026-12-04"), daysOverdue: 1 },
    ]);
  });

  it("counts overdue days across months and years", () => {
    const items = [
      item(1, "water", "2026-11-28"),
      item(2, "water", "2025-12-05"),
    ];

    expect(
      overdueItems(items, today).map((overdue) => overdue.daysOverdue),
    ).toEqual([365, 7]);
  });

  it("sorts by due date first, then by plant id", () => {
    const items = [
      item(1, "water", "2026-12-03"),
      item(3, "water", "2026-12-01"),
      item(2, "fertilize", "2026-12-01"),
      item(2, "water", "2026-12-03"),
    ];

    expect(
      overdueItems(items, today).map(({ plantId, type }) => [plantId, type]),
    ).toEqual([
      [2, "fertilize"],
      [3, "water"],
      [1, "water"],
      [2, "water"],
    ]);
  });

  it("returns nothing when no item is overdue", () => {
    expect(overdueItems([item(1, "water", today)], today)).toEqual([]);
  });
});
```

`packages/overview/tests/overview.test.ts`: новий тест, на якому видно користь DI. Замість бази тут фейкове сховище, замість справжнього часу — календар з фіксованою датою. Тест перевіряє, що саме бібліотека попросила в сховища.

```ts
import { describe, expect, it } from "vitest";
import { createZonedCalendar } from "../src/calendar.ts";
import { createOverview } from "../src/overview.ts";
import type {
  Calendar,
  DueData,
  IsoDate,
  OverviewStore,
  StatsData,
} from "../src/types.ts";

const today = "2026-12-05";
const calendar: Calendar = {
  today: () => today,
  dateOf: createZonedCalendar("Europe/Kyiv").dateOf,
};

const due: DueData = {
  plants: [
    {
      id: 1,
      name: "Монстера",
      wateringIntervalDays: 7,
      fertilizingIntervalDays: 30,
      createdAt: new Date("2026-10-01T10:00:00Z"),
    },
    {
      id: 2,
      name: "Фікус",
      wateringIntervalDays: 3,
      fertilizingIntervalDays: null,
      createdAt: new Date("2026-10-01T10:00:00Z"),
    },
  ],
  lastDates: [
    { plantId: 1, type: "water", date: "2026-11-28" },
    { plantId: 1, type: "fertilize", date: "2026-11-30" },
    { plantId: 2, type: "water", date: "2026-11-30" },
  ],
};

function fakeStore(stats: StatsData) {
  const calls: unknown[][] = [];
  const store: OverviewStore = {
    async loadDue(userId: number) {
      calls.push(["loadDue", userId]);
      return due;
    },
    async loadStats(userId: number, from: IsoDate, to: IsoDate) {
      calls.push(["loadStats", userId, from, to]);
      return stats;
    },
  };

  return { store, calls };
}

describe("createOverview", () => {
  it("builds today and overdue lists from the store data", async () => {
    const { store, calls } = fakeStore({ ...due, counts: [] });
    const overview = createOverview({ store, calendar });

    expect(await overview.today(42)).toEqual({
      date: today,
      today: [
        { plantId: 1, plantName: "Монстера", type: "water", dueDate: today },
      ],
      overdue: [
        {
          plantId: 2,
          plantName: "Фікус",
          type: "water",
          dueDate: "2026-12-03",
          daysOverdue: 2,
        },
      ],
    });
    expect(calls).toEqual([["loadDue", 42]]);
  });

  it("asks the store for 30 days of stats and sums them", async () => {
    const { store, calls } = fakeStore({
      ...due,
      counts: [
        { plantId: 1, type: "water", count: 4 },
        { plantId: 1, type: "fertilize", count: 1 },
        { plantId: 2, type: "water", count: 9 },
      ],
    });
    const overview = createOverview({ store, calendar });

    expect(await overview.stats(42)).toEqual({
      from: "2026-11-06",
      to: today,
      totals: { water: 13, fertilize: 1 },
      plants: [
        { plantId: 1, plantName: "Монстера", water: 4, fertilize: 1 },
        { plantId: 2, plantName: "Фікус", water: 9, fertilize: 0 },
      ],
      overdueCount: 1,
    });
    expect(calls).toEqual([["loadStats", 42, "2026-11-06", today]]);
  });
});
```

**3. `tsconfig.json` у корені** (той самий, що в пробі з кроку 1, плюс тести):

```json
{
  "compilerOptions": {
    "target": "es2024",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "strict": true,
    "noEmit": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true
  },
  "include": ["packages/*/src/**/*.ts", "packages/*/tests/**/*.ts"]
}
```

**4. Workspace, TypeScript і скрипт перевірки типів:**

```
npm pkg set 'workspaces[0]=packages/*'
npm pkg set scripts.typecheck="tsc -p ."
npm install --save-dev typescript
```

Пакет `@plant-tracker/overview` поки не додаємо в залежності застосунку. Інакше `make audit` поскаржиться, що залежність не використовується. Це буде в кроці 9.

**5. `vitest.config.js`.** У проєкті `unit` заміни рядок `include`:

```js
          include: ["tests/unit/**/*.test.js", "packages/*/tests/**/*.test.ts"],
```

**6. `Makefile`.** У ціль `check` після `npm run lint` додай рядок, з табуляції:

```make
	npm run typecheck
```

**7. Перевір:**

```
ls -l node_modules/@plant-tracker
npx prettier --write packages tsconfig.json vitest.config.js package.json
make check
```

**Що маєш побачити:**

- `overview -> ../../packages/overview`;
- у `make check` по черзі:
  - Prettier: все відформатовано;
  - ESLint без помилок;
  - `> tsc -p .` без жодного рядка помилок;
  - Vitest: `Test Files 4 passed`, `Tests 46 passed`. Це старі тести розкладу плюс їхня копія в пакеті плюс 2 нові;
  - `Done` від esbuild.

**8. Закоміть:**

```
git add packages tsconfig.json package.json package-lock.json vitest.config.js Makefile
git commit -m "feat(overview): add overview library in typescript"
```

Скинь вивід `make check` (можна тільки кінцеві рядки tsc і Vitest). Далі крок 9: застосунок переходить на бібліотеку, старі файли overview видаляються, і dependency-cruiser отримує правила, які перевіряють, що бібліотека не знає про застосунок.

## User:

> 12/15/2026 11:39:09

далі

## Assistant:

> 12/15/2026 11:43:40

> Wrapping up the commit and the final steps.
>
> - Tool: Projects
> - Команда выполнена
> - Checking a recent commit's documentation and build target.
> - Команда выполнена
> - Adding the overview package as a dependency.
> - Команда выполнена
> - Updating the dependency rules and the Docker build for the new package.
> - Команда выполнена
> - Testing whether the dependency checker catches deliberate rule violations.
> - Команда выполнена
> - Checking how the import rule resolves package paths.
> - Команда выполнена
> - Weighing TypeScript version pins against the tool's supported range.
> - Команда выполнена
> - Comparing two TypeScript upgrade options.
> - Команда выполнена
> - Команда выполнена
> - Testing the exports and resolver settings behind the import miss.
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Checking test runs and their output.
> - Команда выполнена
> - Starting a second database instance for tests.
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Checking whether a date helper is still used anywhere.
> - Команда выполнена
> - Settling the commit message and docs scope.
> - Команда выполнена
> - Wrapping up the commit and the final steps.
> - Команда выполнена
> - Tool: Projects
> - **Done**

У тебе ще не закомічені звіти: `docs/audits/lab5/explain/6b45cbf.txt` і два профілі в `docs/audits/lab5/profile/`. Закоміть їх перед кроком окремим комітом:

```
git add docs/audits/lab5/explain docs/audits/lab5/profile
git commit -m "docs: add lab 5 profiles and explain output"
```

## Крок 9. Застосунок переходить на бібліотеку

Що змінюється:

- застосунок створює бібліотеку в `app.js` і передає їй сховище та календар;
- старий розклад і його тести видаляються, бо вони вже в пакеті;
- dependency-cruiser отримує три правила, які перевіряють межу бібліотеки.

Поки я це перевіряла, знайшлася важлива річ для аудиту. **dependency-cruiser не вміє працювати з TypeScript 7.0.** Він підтримує версії до 7.0 і від 7.1. З нашою 7.0.2 він мовчки пропускав усі `.ts` файли і писав «no violations», хоча бібліотеку взагалі не перевіряв. Тому ставимо TypeScript 6. Перевірка типів з ним працює так само.

**1. Залежності:**

```
npm install --save-dev typescript@^6.0.3
npm install @plant-tracker/overview
```

**2. `src/app.js`.**

Після рядка `import Fastify, { LogController } from "fastify";` додай:

```js
import { createOverview, createZonedCalendar } from "@plant-tracker/overview";
```

Створення `overviewService` заміни на:

```js
const overviewService = createOverviewService({
  overview: createOverview({
    store: createOverviewRepository({ db }),
    calendar: createZonedCalendar("Europe/Kyiv"),
  }),
});
```

Отже, `app.js` — єдине місце, де вирішується, з якої бази бібліотека бере дані і в якому часовому поясі вона живе.

**3. `src/modules/overview/overview.service.js`: заміни файл цілком.**

Сервіс застосунку тепер лише бере користувача з контексту і передає його id у бібліотеку:

```js
import { getUser } from "../../shared/context.js";

export function createOverviewService({ overview }) {
  return {
    today() {
      return overview.today(getUser().id);
    },

    stats() {
      return overview.stats(getUser().id);
    },
  };
}
```

`overview.repository.js` не чіпаємо. Він уже повертає дані в тій формі, яку чекає порт `OverviewStore`.

**4. Видали старий розклад і його тести:**

```
git rm src/modules/overview/overview.schedule.js tests/unit/overview.schedule.test.js
```

**5. `src/shared/dates.js`: видали функцію `daysBetween` цілком.** Нею користувався тільки старий розклад, тепер це мертвий код.

**6. `.dependency-cruiser.cjs`.**

Перед закриваючим `],` масиву `forbidden` (одразу після правила `only-server-imports-db`) додай:

```js
    {
      name: "library-is-independent",
      severity: "error",
      from: { path: "^packages/overview/src/" },
      to: { pathNot: "^packages/overview/src/" },
    },
    {
      name: "only-app-imports-library",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/app\\.js$" },
      to: { path: "^packages/" },
    },
    {
      name: "library-only-through-entry",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^packages/", pathNot: "^packages/overview/src/index\\.ts$" },
    },
```

Що ці правила перевіряють:

- `library-is-independent` — код бібліотеки імпортує тільки власні файли: ні `src/`, ні Prisma, ні будь-яких пакетів. Це і є «базовий модуль не знає про реалізації»;
- `only-app-imports-library` — бібліотеку підключає тільки `app.js`;
- `library-only-through-entry` — застосунок бере з бібліотеки тільки `index.ts`, а не її внутрішні файли.

У `options` після `moduleSystems: ["es6"],` додай:

```js
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "default"],
    },
```

Без цього dependency-cruiser не знаходить файл за назвою `@plant-tracker/overview` і просто його пропускає.

**7. `package.json`.** У скрипті `audit:modules` додай папку `packages`:

```json
    "audit:modules": "depcruise src packages --config .dependency-cruiser.cjs",
```

**8. `vitest.config.js`.** У блоці `coverage` заміни два рядки:

```js
      include: ["src/**/*.js", "packages/*/src/**/*.ts"],
```

```js
        "packages/overview/src/schedule.ts": { branches: 100 },
```

**9. `stryker.config.json`.** У `mutate` перший рядок заміни на:

```json
    "packages/overview/src/schedule.ts",
```

**10. `Dockerfile`.** В обох етапах після рядка `COPY prisma ./prisma` (перед `RUN ... npm ci`) додай:

```dockerfile
COPY packages ./packages
```

Без цього `npm ci` на Render не знайде пакет, і деплой впаде.

**11. Перевір:**

```
npx prettier --write src .dependency-cruiser.cjs vitest.config.js stryker.config.json package.json
make check
make audit
make test
docker build -t plant-tracker-check .
```

**Що маєш побачити:**

- `make check`:
  - `tsc` без помилок;
  - Vitest: `Test Files 3 passed`, `Tests 25 passed`;
- `make audit`:
  - `No depcheck issue`;
  - `✔ no dependency violations found (48 modules, …)`. Раніше модулів було менше: тепер перевіряються ще й файли бібліотеки;
- `make test`:
  - усі тести зелені, включно з інтеграційними overview. Вони ходять через API, тож доводять, що поведінка не змінилась;
  - у таблиці покриття рядки `calendar.ts`, `dates.ts`, `overview.ts`, `schedule.ts` по 100%;
- `docker build`: обидва етапи проходять без помилок.

Якщо хочеш переконатися, що правила справді ловлять порушення, тимчасово додай у `src/modules/overview/overview.service.js` рядок `import "@plant-tracker/overview";` і запусти `make audit`. Має бути `error only-app-imports-library`. Потім прибери рядок.

**12. Закоміть:**

```
git add -A
git commit -m "refactor(overview): use overview library in app"
```

Spec і ADR 0012 оновимо окремим кроком з документами, щоб не змішувати їх з кодом.

Скинь кінцеві рядки `make check`, `make audit`, `make test` і чи пройшов `docker build`. Крок 10 — `make load SCENARIOS=n3`, щоб показати, що рефакторинг швидкість не змінив.

## User:

> 12/15/2026 12:12:07

veronikadunaeva@MacBook-Air-Veronika plant-tracker % make load SCENARIOS=n3
npm run build

> plant-tracker@1.0.0 build
> esbuild src/server.js --bundle --platform=node --format=esm --outfile=dist/server.js --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"

dist/server.js 6.5mb ⚠️

⚡ Done in 118ms
docker compose up -d --wait
[+] Running 1/1
✔ Container plant-tracker-db-1 Healthy 0.5s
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

## Assistant:

> 12/15/2026 12:15:21

> - Comparing benchmark timings against the earlier commit's results.
> - Команда выполнена
> - Confirming whether raw queries fall under the same logging hook.
> - Команда выполнена
> - Команда выполнена
> - Shaping the plant store's row-mapping helpers.
> - Команда выполнена
> - Команда выполнена
> - Файл создан
> - Команда выполнена
> - Checking the test results and the database log.
> - Команда выполнена
> - Checking totals against the earlier implementation's output.
> - Команда выполнена
> - Додавання нових запитів після виправлення.
> - Команда выполнена
> - Renaming a test label and drafting a commit message.
> - Команда выполнена
> - Команда выполнена
> - Tool: Projects
> - Tool: Projects
> - Tool: Projects
> - Команда выполнена
> - **Done**

## Висновок по Н3 після винесення (`f53078e`)

| p50, мс (10 / 100 / 500 рослин) | Базова лінія `c662720` | Після винесення `f53078e` |
| ------------------------------- | ---------------------- | ------------------------- |
| overview/today                  | 7.2 / 10.8 / 13.8      | 7.3 / 10.6 / 13.6         |
| overview/stats                  | 8.1 / 14.6 / 19.0      | 8.9 / 13.6 / 18.5         |
| /plants                         | 4.5 / 5.3 / 5.5        | 4.5 / 5.4 / 5.4           |

**Рефакторинг швидкість не змінив.** Різниці в межах звичайного розкиду між повторами, помилок 0. Найбільше відхилення — stats на 10 рослинах, +0.8 мс. Крива та сама: overview росте з даними, як і раніше. Тепер, якщо щось зміниться після наступного кроку, це буде саме виправлення. Цифри я зберегла.

Закоміть цей файл з результатами:

```
git add docs/audits/lab5/load/f53078e.*
git commit -m "docs: add lab 5 load results after extraction"
```

## Крок 11. Виправлення: overview читає дані одним запитом (В1)

Що змінюється: тільки `overview.repository.js`, тобто реалізація сховища в застосунку. Бібліотеку не чіпаємо, бо сховище віддає дані в тій самій формі, яку чекає порт.

Новий запит:

- для кожної рослини бере останню дату поливу і підживлення через `max(date)` по індексу `(plantId, type, date)`. PostgreSQL читає з індексу один найсвіжіший рядок, а не всю історію;
- для статистики ще рахує кількість відміток за 30 днів;
- транзакції немає: це один запит, і він бачить один знімок бази.

Я перевірила в себе на тих самих даних:

- всі тести зелені;
- стара і нова версія повертають **однакові відповіді** today і stats для 9 користувачів, включно з пробними на 10, 100 і 500 рослин;
- за EXPLAIN для 500 рослин виходить 2.8 мс замість 6.5 мс на одні тільки останні дати.

Твої цифри з Mac будуть у наступному кроці.

**1. `src/modules/overview/overview.repository.js`: заміни файл цілком:**

```js
const careTypes = [
  { type: "water", last: "lastWater", count: "waterCount" },
  { type: "fertilize", last: "lastFertilize", count: "fertilizeCount" },
];

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

function toPlants(rows) {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    wateringIntervalDays: row.wateringIntervalDays,
    fertilizingIntervalDays: row.fertilizingIntervalDays,
    createdAt: row.createdAt,
  }));
}

function toLastDates(rows) {
  return rows.flatMap((row) =>
    careTypes
      .filter(({ last }) => row[last] !== null)
      .map(({ type, last }) => ({
        plantId: row.id,
        type,
        date: toDateString(row[last]),
      })),
  );
}

function toCounts(rows) {
  return rows.flatMap((row) =>
    careTypes.map(({ type, count }) => ({
      plantId: row.id,
      type,
      count: row[count],
    })),
  );
}

export function createOverviewRepository({ db }) {
  return {
    async loadDue(userId) {
      const rows = await db.$queryRaw`
        SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize"
        FROM "Plant" p
        WHERE p."userId" = ${userId}
        ORDER BY p.id`;

      return { plants: toPlants(rows), lastDates: toLastDates(rows) };
    },

    async loadStats(userId, from, to) {
      const rows = await db.$queryRaw`
        SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize",
          (SELECT count(*)::int FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'water'
              AND e.date BETWEEN ${from}::date AND ${to}::date) AS "waterCount",
          (SELECT count(*)::int FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'fertilize'
              AND e.date BETWEEN ${from}::date AND ${to}::date) AS "fertilizeCount"
        FROM "Plant" p
        WHERE p."userId" = ${userId}
        ORDER BY p.id`;

      return {
        plants: toPlants(rows),
        lastDates: toLastDates(rows),
        counts: toCounts(rows),
      };
    },
  };
}
```

Кілька пояснень:

- `${userId}`, `${from}`, `${to}` — це не вставка рядка. Prisma передає їх як параметри запиту, тож SQL-ін'єкції тут немає;
- `::int` після `count(*)` потрібен, бо інакше PostgreSQL віддає число як `BigInt`, а воно не перетворюється в JSON;
- логування не змінюється: такий запит теж пишеться в лог як `db query`, з `operation: "$queryRaw"`.

**2. `tests/integration/errors.test.js`.** Транзакції більше немає, тому назва кейсу стала неправдою. Заміни рядок:

```js
    { name: "a transaction", request: () => nika.get("/overview/today") },
```

на:

```js
    { name: "the overview read", request: () => nika.get("/overview/today") },
```

**3. `scripts/load/explain.sql`: додаємо нові запити, старі лишаємо.** Старі запити лишаються в файлі, щоб в одному звіті EXPLAIN було видно «було» і «стало».

Перейменуй п'ять заголовків:

- `'== З11. Рослини користувача (2500)'` → `'== Було: рослини користувача (2500)'`
- `'== З12. Останні дати, 10 рослин (2010)'` → `'== Було: останні дати, 10 рослин (2010)'`
- `'== З12. Останні дати, 100 рослин (2100)'` → `'== Було: останні дати, 100 рослин (2100)'`
- `'== З12. Останні дати, 500 рослин (2500)'` → `'== Було: останні дати, 500 рослин (2500)'`
- `'== З13. Відмітки за 30 днів, 500 рослин (2500)'` → `'== Було: відмітки за 30 днів, 500 рослин (2500)'`

І додай у кінець файлу:

```sql

\echo '== З11. Огляд одним запитом, 10 рослин (2010)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize"
FROM "Plant" p
WHERE p."userId" = 2010
ORDER BY p.id;

\echo '== З11. Огляд одним запитом, 100 рослин (2100)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize"
FROM "Plant" p
WHERE p."userId" = 2100
ORDER BY p.id;

\echo '== З11. Огляд одним запитом, 500 рослин (2500)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize"
FROM "Plant" p
WHERE p."userId" = 2500
ORDER BY p.id;

\echo '== З12. Статистика одним запитом, 500 рослин (2500)'
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
  (SELECT max(e.date) FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize",
  (SELECT count(*)::int FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'water'
      AND e.date BETWEEN DATE :'today' - 29 AND DATE :'today') AS "waterCount",
  (SELECT count(*)::int FROM "CareEvent" e
    WHERE e."plantId" = p.id AND e.type = 'fertilize'
      AND e.date BETWEEN DATE :'today' - 29 AND DATE :'today') AS "fertilizeCount"
FROM "Plant" p
WHERE p."userId" = 2500
ORDER BY p.id;
```

Нумерацію в spec поміняємо в кроці з документами: З11 буде «огляд одним запитом», З12 — «статистика одним запитом», а З13 зникне.

**4. Перевір і закоміть:**

```
npx prettier --write src/modules/overview tests/integration/errors.test.js
make check
make test
git add src/modules/overview/overview.repository.js tests/integration/errors.test.js scripts/load/explain.sql
git commit -m "perf(overview): read overview with one query"
```

**Що маєш побачити:**

- `make check` зелений;
- `make test` — усі інтеграційні тести overview зелені. Вони ходять через API і перевіряють ті самі відповіді, тобто поведінка не змінилась;
- у покритті `overview.repository.js` — 100%;
- коміт пройшов хук.

Скинь кінцеві рядки `make test`. Крок 12 — заміри «після»: повний `make load` (приблизно 20 хв) і `make explain`, плюс за бажанням `make profile` для Н2, щоб порівняти частку CPU.

## User:

> 12/15/2026 12:45:35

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

## Assistant:

> 12/15/2026 12:46:50

> Готую звіт і плани бюджетів.
>
> - Setting performance budgets for the overview endpoints.
> - Tool: Projects
> - Готую звіт і плани бюджетів.
> - Tool: Projects
> - **Done**

Виправлення спрацювало, і це видно в усіх трьох сценаріях. Обидва прогони я зберегла в логи лаби.

## До і після (`c662720` → `cb70736`)

**Н3, користувач з 500 рослинами** (це головний доказ):

|       | today p50 | today p95 | stats p50 | stats p95 | запитів/с (today / stats) |
| ----- | --------- | --------- | --------- | --------- | ------------------------- |
| до    | 13.8      | 16.9      | 19.0      | 22.0      | 71 / 53                   |
| після | **7.9**   | **8.4**   | **9.5**   | **10.5**  | **128 / 104**             |

- Затримка overview для великого користувача впала приблизно вдвічі, а пропускна здатність зросла в 1.8–2 рази.
- Сповільнення від 10 до 500 рослин теж зменшилось: today ×1.9 → ×1.55, stats ×2.3 → ×1.5. Тепер час залежить від кількості рослин, а не від довжини історії відміток.

**Н2, типовий день:** сервер обробляє **1987 запитів/с замість 1574 (+26%)**. Загальні p50/p95: 5.5/14.0 → 4.1/12.6 мс.

**Профіль Н2:**

- CPU на один запит: **0.75 → 0.56 мс (−25%)**;
- «решта» в overview поза запитами до БД: 2.1 → 0.1 мс. Транзакції більше немає;
- частка overview у часі сервера: **63% → 45%**, хоча його частка запитів так само 50%.

Головний потік під Н2 усе ще зайнятий на ~92%, тобто сервер і далі впирається в CPU. Але тепер за той самий CPU він обробляє на третину більше запитів.

Чесно для аудиту: у Н1 `/plants` трохи гірший (p50 4.2 → 4.6), хоча його ця зміна не стосувалась. Найімовірніше, це шум: базову лінію міряли вночі, цей прогін удень.

Ще дрібниця для аудиту: у новому профілі бібліотека потрапила в категорію «src (інше)». `profile.js` шукає в шляху `/src/`, а він є і в `packages/overview/src/`. Цифри від цього не змінюються, це лише підпис категорії. Залишкові «гарячі» функції — `addDays` з бібліотеки (3.3%) і `toDateString` у сховищі (3.1%). Це кандидат у топ-3 на майбутнє, не зараз.

## Крок 12. EXPLAIN «після» і бюджети p95

**1. Закоміть результати прогонів:**

```
git add docs/audits/lab5/load/cb70736.* docs/audits/lab5/profile/cb70736-n2.md
git commit -m "docs: add lab 5 results after fix"
```

**2. EXPLAIN після виправлення:**

```
make explain
git add docs/audits/lab5/explain
git commit -m "docs: add lab 5 explain after fix"
```

Мають з'явитися ті самі розділи, що й минулого разу, а в кінці нові: `== З11. Огляд одним запитом` для 10, 100 і 500 рослин і `== З12. Статистика одним запитом`. У них має бути `Index Only Scan Backward` з `loops=500`, тобто одне коротке читання індексу на кожну рослину замість читання всієї історії.

**3. Бюджети p95.** Пропоную такі. Твоє рішення, можеш змінити.

| Ключ                  | Бюджет, мс | До   | Після |
| --------------------- | ---------- | ---- | ----- |
| Н3, 100 рослин, today | 12         | 14.4 | 9.9   |
| Н3, 100 рослин, stats | 13         | 19.0 | 10.0  |
| Н3, 500 рослин, today | 12         | 16.9 | 8.4   |
| Н3, 500 рослин, stats | 14         | 22.0 | 10.5  |

Чому саме так:

- бюджети стоять на кривій Н3, бо саме там боттлнек видно чітко. Стара реалізація порушує всі чотири, нова проходить із запасом 20–30%;
- на Н1/Н2 не ставлю: там до і після відрізняються на 2–4 мс, і бюджет спрацьовував би від звичайного шуму між прогонами.

`scripts/load/budgets.json`:

```json
{
  "Н3. Обсяг даних | 100 рослин | GET /overview/today": 12,
  "Н3. Обсяг даних | 100 рослин | GET /overview/stats": 13,
  "Н3. Обсяг даних | 500 рослин | GET /overview/today": 12,
  "Н3. Обсяг даних | 500 рослин | GET /overview/stats": 14
}
```

Ключі мають збігатися з рядками виводу символ у символ, разом з кириличною «Н». Найнадійніше вставити їх звідси копіюванням.

```
git add scripts/load/budgets.json
git commit -m "chore: add p95 budgets for overview"
```

**4. Демонстрація захисту (за бажанням, приблизно 13 хв).** Повертаємо старе сховище і переконуємося, що бюджети ловлять регресію:

```
git checkout f53078e -- src/modules/overview/overview.repository.js
caffeinate -dimsu make load SCENARIOS=n3
git checkout HEAD -- src/modules/overview/overview.repository.js
git status --short
```

**Що маєш побачити:**

- версію `cb70736-dirty` або з sha твого останнього коміту і `-dirty`: скрипт сам помічає, що код змінений;
- у кінці кілька рядків `over budget: Н3. Обсяг даних | ... p95 ... > ...` і `make: *** [load] Error 1`;
- після `git checkout HEAD` команда `git status` не показує `overview.repository.js`.

Потім прибери файли цього прогону, вони тільки для демонстрації:

```
rm docs/audits/lab5/load/*-dirty.*
```

Але в аудит рядки `over budget` варто вставити: це доказ, що боттлнек захищено.

Скинь вивід `make explain` від `== З11. Огляд одним запитом` до кінця і, якщо робила демонстрацію, кінець її виводу. Після цього крок 13 — документи: spec (правило 19, розділи 3, 7, 9, 11), ADR 0012 і 0013, статус ADR 0007. Далі аудит, DEFENSE і PR #12.

## User:

> 12/15/2026 12:47:51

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

## Assistant:

> 12/15/2026 12:48:16

> - Сравнение времени выполнения по наборам данных.
> - Команда выполнена
> - Tool: Projects
> - **Done**

EXPLAIN «після» підтверджує те, що показали заміри, тепер уже на рівні самої бази. Зберегла в логи.

**Що показав EXPLAIN (користувач з 500 рослинами):**

|                    | Було                                    | Стало                                                                        |
| ------------------ | --------------------------------------- | ---------------------------------------------------------------------------- |
| Огляд на сьогодні  | 2 запити: 0.11 + 7.9 ≈ **8.0 мс**       | 1 запит: **2.3 мс** (×3.4)                                                   |
| Статистика         | 3 запити: 0.11 + 7.9 + 1.0 ≈ **9.0 мс** | 1 запит: **3.6 мс** (×2.5)                                                   |
| Прочитано відміток | 43 160                                  | 1 000 коротких читань індексу, по одному рядку (`rows=1 loops=500` × 2 типи) |

- У плані тепер `Index Only Scan Backward ... rows=1 loops=500`. Для кожної рослини PostgreSQL бере з індексу тільки найсвіжіший запис і не читає історію.
- Є й ціна: звернень до буферів стало більше (445 → 3 817). Але всі вони — `shared hit`, тобто з пам'яті. До того ж ця кількість росте разом з кількістю рослин (100 → 500 рослин: 769 → 3 817, ×5), а не з довжиною історії. Це варто одним реченням згадати в аудиті як свідомий компроміс.
- `Heap Fetches` знову з тієї ж причини: база щойно створена, і VACUUM на ній ще не проходив.

**Що лишилось від кроку 12.** На GitHub я бачу `bb7724e`, але файлу EXPLAIN і бюджетів там ще немає (`budgets.json` порожній). Дороби:

```
git add docs/audits/lab5/explain
git commit -m "docs: add lab 5 explain after fix"
```

Потім `scripts/load/budgets.json` з чотирма бюджетами з минулого повідомлення:

```
git add scripts/load/budgets.json
git commit -m "chore: add p95 budgets for overview"
git push
```

Демонстрація захисту (повернути старе сховище і прогнати `make load SCENARIOS=n3`) — за бажанням. Якщо будеш робити, скинь кінець виводу з рядками `over budget`.

Напиши «ок», коли закомітиш. Далі крок 13 — документи:

- spec: правило 19, розділи 3, 7, 9, 11 і бюджети;
- ADR 0012 (межа модуля і DI);
- ADR 0013 (один запит замість транзакції);
- статус ADR 0007.

## User:

> 12/15/2026 13:18:36

over budget: Н3. Обсяг даних | 100 рослин | GET /overview/today p95 15.1 > 12
over budget: Н3. Обсяг даних | 100 рослин | GET /overview/stats p95 19.2 > 13
over budget: Н3. Обсяг даних | 500 рослин | GET /overview/today p95 15.7 > 12
over budget: Н3. Обсяг даних | 500 рослин | GET /overview/stats p95 21.4 > 14
make: *** [load] Error 1

## Assistant:

> 12/15/2026 13:21:31

> Розгляд варіанту з патч-файлом для застосування.
>
> - Tool: Projects
> - Команда выполнена
> - Reviewing which architecture decision records need status updates.
> - Команда выполнена
> - Команда выполнена
> - Сверяю, как новое решение по TypeScript связано с ADR 0001 и 0004.
> - Команда выполнена
> - Уточнення таблиць запитів для статистики.
> - Команда выполнена
> - Deciding whether the dead transaction wrapper stays.
> - Команда выполнена
> - Позначаю залишковий код для очищення.
> - Команда выполнена
> - Готую поради щодо форматування таблиць.
> - Команда выполнена
> - Simplifying the database wrapper and its error mapping.
> - Команда выполнена
> - Tool: Projects
> - Розгляд варіанту з патч-файлом для застосування.
> - **Done**

Захист перевірено: стара реалізація порушила всі чотири бюджети (15.1 > 12, 19.2 > 13, 15.7 > 12, 21.4 > 14), і `make load` завершився з кодом 1. Це і є доказ, що боттлнек «захищено». Вивід зберегла для аудиту.

Перевір ще, що після демонстрації файл повернуто і пробні результати прибрано:

```
git status --short
```

`overview.repository.js` у списку бути не повинен. Файли `docs/audits/lab5/load/ab59cb2-dirty.*` видали (`rm docs/audits/lab5/load/ab59cb2-dirty.*`). Рядки `over budget` уже є в логах, ми вставимо їх в аудит.

## Крок 13. Оновлення spec.md

Чотирнадцять правок. Таблиці вставляй як є, вирівнювання потім зробить Prettier. Я прогнала всі правки на копії spec: Prettier проходить.

**1. Розділ 1, останній абзац.** Знайди:

```
Прототип на даних у пам'яті, з усіма сценаріями через API, зроблено в лабі 1 (PR #1).
```

Допиши в кінець цього абзацу:

```
 У лабі 5 розрахунки overview винесено в окрему бібліотеку на TypeScript (розділ 3, «Бібліотека overview»).
```

**2. Розділ 3, «Структура».** Після рядка `vitest.mutation.config.js` додай:

```
tsconfig.json
packages/
  overview/                (бібліотека @plant-tracker/overview, TypeScript)
    package.json
    src/       index.ts  types.ts  overview.ts  schedule.ts  calendar.ts  dates.ts
    tests/     overview.test.ts  schedule.test.ts
scripts/
  load/                    (навантаження, профіль, EXPLAIN — розділ 11)
```

У тому самому блоці видали рядок `               overview.schedule.js`.

**3. Абзац після таблиці «Шари».** Той, що починається з `` `overview.schedule.js` належить до шару логіки``, заміни на:

```
Логіка overview (наступна дата догляду, списки «сьогодні» і «прострочено», сортування і підсумки статистики за правилами 5, 6, 11 і 12) лежить не в модулі, а в бібліотеці `packages/overview`. У модулі `overview` лишились HTTP-шар, тонкий сервіс, який бере користувача з контексту і викликає бібліотеку, і репозиторій, який для бібліотеки читає БД.
```

**4. Таблиця «Модулі», рядок `overview`.** Заміни на:

```
| `overview` | сьогодні, прострочені, статистика: сервіс викликає бібліотеку overview, власний репозиторій тільки для читання одним запитом читає таблиці `Plant` і `CareEvent` (правило 19) | — |
```

**5. Діаграма під таблицею і речення після неї.** Заміни на:

````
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
````

Решту цього абзацу (`` `server.js` створює клієнт БД…``) лиши як є.

**6. Абзац «Зміна порівняно з лабою 1».** Заміни його на абзац нижче і одразу за ним додай новий підрозділ:

```
Зміна порівняно з лабою 1: `overview` більше не отримує сервіси `plants` і `care`, а має власний репозиторій тільки для читання (ADR 0007). Він читає таблиці, якими керують `plants` і `care`, але нічого в них не змінює. У лабі 5 розрахунки overview винесено в бібліотеку (ADR 0012), а читання стало одним запитом без транзакції (ADR 0013).

### Бібліотека overview

- Пакет `@plant-tracker/overview` у `packages/overview` (npm workspaces), код на TypeScript. Застосунок підключає його як залежність і бере тільки те, що експортує `src/index.ts`.
- Бібліотека не знає про БД, Prisma, Fastify, контекст запиту і часовий пояс: сховище і календар їй передають ззовні, користувача — параметром.

| Що експортує | Призначення |
| --- | --- |
| `createOverview({ store, calendar })` | створює `Overview` з методами `today(userId)` і `stats(userId)` |
| `OverviewStore` (порт) | `loadDue(userId)` — рослини й дата останньої відмітки кожного типу; `loadStats(userId, from, to)` — те саме і кількість відміток кожного типу за період |
| `Calendar` (порт) | `today()` — сьогоднішня дата; `dateOf(moment)` — дата моменту часу |
| `createZonedCalendar(timeZone)` | готова реалізація `Calendar` для часового поясу |
| типи результатів | `TodayOverview`, `StatsOverview`, `DueItem`, `OverdueItem`, `PlantStats` |

- Реалізації портів у застосунку: `overview.repository.js` (сховище на Prisma) і `createZonedCalendar("Europe/Kyiv")`. З'єднує їх `app.js`.
- TypeScript працює без окремої компіляції: Node прибирає типи сам, esbuild і Vitest розуміють `.ts`. Типи перевіряє `tsc --noEmit` у суворому режимі (`strict`, `erasableSyntaxOnly`) в `make check`. Версія TypeScript — 6, бо dependency-cruiser 18 не читає `.ts` з TypeScript 7.0.
```

**7. «Правила залежностей».** Після пункту 8 додай три пункти:

```
9. Код бібліотеки (`packages/overview/src/`) імпортує тільки власні файли.
10. Бібліотеку імпортує тільки `app.js`.
11. Застосунок бере з бібліотеки тільки `packages/overview/src/index.ts`.
```

Речення під списком закінчи так:

```
Ці правила перевіряє dependency-cruiser (`.dependency-cruiser.cjs`, команда `make audit`) для `src/` і `packages/`.
```

**8. Правило 19.** Заміни цілком на:

```
19. **Узгоджене читання.** `GET /overview/today` і `GET /overview/stats` читають рослини разом з останніми датами догляду, а для статистики ще й з кількістю відміток за період, одним SQL-запитом. Один запит у PostgreSQL бачить один знімок бази, тому окрема транзакція не потрібна. Решта сценаріїв змінює дані одним запитом, а цілісність тримають обмеження БД.
```

**9. Сценарій 6.5, кроки 2–4.** Заміни на кроки 2–5:

```
2. `overview.service` передає id користувача з контексту в бібліотеку overview.
3. Бібліотека бере сьогоднішню дату з календаря (за Києвом).
4. `overview.repository` одним запитом читає рослини користувача разом з датою останньої відмітки кожного типу (З11).
5. Бібліотека для кожної рослини і кожного типу рахує наступну дату за правилом 5 і розкладає результат за правилом 6.
```

**10. Сценарій 6.6, «Кроки».** Заміни на:

```
**Кроки:** як у 6.5, але `overview.repository` тим самим одним запитом ще рахує відмітки кожного типу для кожної рослини з датою від 2026-11-06 до 2026-12-05 (З12). Бібліотека складає підсумки і рахує, скільки рослин мають хоча б один прострочений догляд.
```

**11. Розділ 7.** Рядки З11, З12, З13 і речення під таблицею (`З11–З13 виконуються в одній інтерактивній транзакції…`) заміни на:

```
| З11 | `overview.repository.loadDue` | `$queryRaw` з tagged template | `SELECT p.…, (SELECT max(date) FROM "CareEvent" WHERE "plantId" = p.id AND type = 'water'), (… 'fertilize') FROM "Plant" p WHERE "userId" = $1 ORDER BY p.id` | `Plant(userId)`, унікальний `CareEvent` | — |
| З12 | `overview.repository.loadStats` | `$queryRaw` з tagged template | як З11, і для кожного типу `(SELECT count(*) … WHERE "plantId" = p.id AND type = … AND date BETWEEN $2 AND $3)` | `Plant(userId)`, унікальний `CareEvent` | — |

З11 і З12 — кожен один запит, тому окрема транзакція не потрібна (правило 19). Для кожної рослини PostgreSQL бере з унікального індексу `CareEvent(plantId, type, date)` тільки найсвіжіший рядок (`Index Only Scan Backward`, `Limit 1`), а не всю історію відміток (ADR 0013, `docs/audits/lab5/explain/`).
```

У таблиці «Скільки запитів робить кожен ендпоінт» два останні рядки заміни на:

```
| `GET /overview/today` | З1, З11 | 2 |
| `GET /overview/stats` | З1, З12 | 2 |
```

**12. Розділ 8.** Видали рядок `| Транзакція overview не вклалася в таймаут Prisma | …`. Транзакції більше немає.

**13. Розділ 9 і розділ 10:**

- у таблиці «Рівні» рядок Unit заміни на:
  ```
  | Unit | `tests/unit`, `packages/overview/tests` | бібліотека overview: розклад і `createOverview` з фейковим сховищем і календарем; smoke-тест | без БД | усі випадки правил 5, 6 і 12 для списків «сьогодні» і «прострочено»; що бібліотека просить у сховища (період статистики за правилом 11); `/health` і `/version` |
  ```
- `- Функціям `overview.schedule.js` контекст не потрібен.` заміни на:
  ```
  - Бібліотеці overview контекст не потрібен: користувача, сховище і календар їй передають явно, тому її тести обходяться без БД і без контексту.
  ```
- у «Покриття» і «Мутаційне тестування» заміни `` `overview.schedule.js` `` на `` `packages/overview/src/schedule.ts` ``;
- у «Команди» розділу 9, рядок `make check`: `формат, лінтер, перевірка типів (`tsc`), unit-тести і smoke, збірка; її запускає хук pre-commit`;
- у розділі 10, таблиця CI: в рядку `check` текст `формат, лінтер, перевірка типів, unit-тести і smoke, збірка`, у рядку `audit` текст `невикористані й відсутні залежності, правила залежностей між модулями і межа бібліотеки`.

**14. Розділ 11.**

У «Що міряємо» пункти «Сервер» і «БД» заміни на:

```
- Сервер (`make profile`, за замовчуванням під Н2, `SCENARIOS=n3` — під Н3): CPU-профіль (`node --cpu-prof`); частка часу, коли процес зайнятий процесором (CPU-час процесу / час заміру); затримка event loop; пам'ять (rss і heap, пік); розклад часу запиту на запити до БД і решту за логами. Сервер тут запускається з `src/server.js`, а не з бандла, щоб у профілі було видно файли. Затримку event loop міряє `monitorEventLoopDelay` з кроком 10 мс, тому кожне значення включає ці 10 мс.
- БД (`make explain`): `EXPLAIN (ANALYZE, BUFFERS)` запитів overview до виправлення і після (З11, З12) для пробних користувачів, список індексів, кількість рядків у таблицях.
```

Текст під «### Бюджети» заміни на:

```
Бюджети задано для кривої Н3, бо саме там видно боттлнек overview (`scripts/load/budgets.json`). `make load` завершується з кодом 1, якщо p95 вищий за бюджет.

| Сценарій | Ендпоінт | p95, мс |
| --- | --- | --- |
| Н3, 100 рослин | `GET /overview/today` | 12 |
| Н3, 100 рослин | `GET /overview/stats` | 13 |
| Н3, 500 рослин | `GET /overview/today` | 12 |
| Н3, 500 рослин | `GET /overview/stats` | 14 |

- Значення взято з прогону після виправлення overview з запасом 20–30%. Стара реалізація (транзакція і `groupBy`) порушує всі чотири бюджети.
- Бюджети перевіряє `make load` локально. У CI навантаження не запускається.
```

У таблиці «Команди» рядок `make profile` заміни на два рядки:

```
| `make profile` | створює базу, як `make load-db`, проганяє Н2 (або `SCENARIOS=n3`) із сервером під `--cpu-prof` і записує CPU, пам'ять і затримку event loop | так |
| `make explain` | створює базу, як `make load-db`, і зберігає `EXPLAIN (ANALYZE, BUFFERS)` запитів overview у `docs/audits/lab5/explain/` | так |
```

**Перевір і закоміть:**

```
npx prettier --write spec.md
grep -n "overview.schedule\|З13\|REPEATABLE READ" spec.md
git add spec.md
git commit -m "docs: update spec for overview library and one-query read"
```

**Що маєш побачити:**

- `grep` нічого не знаходить. Старий файл розкладу, З13 і транзакція згадуватися не повинні. Якщо щось знайшлося, скинь рядок;
- коміт проходить хук.

Ще одна знахідка для аудиту, вже не для spec. У `src/db/database.js` лишилась обгортка над `$transaction` (Proxy і лог `db transaction failed`). Після виправлення її ніхто не використовує, тобто це мертвий код. Можна прибрати окремим маленьким кроком або чесно записати в аудит як залишок. Скажеш, що обираєш.

Крок 14 — ADR 0012 (межа модуля і DI), ADR 0013 (один запит замість транзакції) і статуси ADR 0001, 0003, 0007.

## User:

> 12/15/2026 13:35:19

прибираємо окремим комітом
і глянь, чи в spec не лишилось згадок про транзакцію, наприклад рядок у таблиці помилок про таймаут транзакції overview, його тоді теж прибрати

## Assistant:

> 12/15/2026 13:36:19

> Checking whether a database shutdown hook is needed.
>
> - Команда выполнена
> - Перевірка правила про транзакції в репозиторіях.
> - Команда выполнена
> - Checking whether a database shutdown hook is needed.
> - Команда выполнена
> - Tool: Projects
> - **Done**

Я перевірила spec після всіх правок з кроку 13. Рядок про таймаут транзакції overview у таблиці помилок прибирала правка 12, тож окремо робити нічого не треба. Згадки про транзакцію ще лишилися, але всі вони свідомі:

- правило 19, примітка під розділом 7, абзац «Зміна порівняно з лабою 1» і примітка до бюджетів. Усі вони прямо кажуть, що транзакції більше немає;
- колонка «Транзакція» в таблиці розділу 7. Її вимагає `standards/spec-format.md` (пункт 7), тепер там скрізь «—»;
- опис шару «Збереження»: «запити Prisma, транзакції, коди помилок Prisma». Це загальне правило про те, де транзакції дозволені, а не опис overview, тому лишаємо.

Перевір у себе, коли закомітиш крок 13:

```
grep -n -i "транзакц" spec.md
```

Має бути ці 7 рядків і жодного про таймаут чи REPEATABLE READ.

## Крок 13б. Прибираємо мертву обгортку транзакції

Окремим комітом, як ти вирішила. У `src/db/database.js` прибираються три речі:

- функція `transaction`;
- `Proxy`, через який вона підставлялася замість `$transaction`;
- код `P2028` зі списку «БД недоступна». Prisma дає цю помилку тільки тоді, коли не вдається відкрити транзакцію, а транзакцій у застосунку більше немає.

Я прогнала це в себе: всі тести зелені (102), `make audit` чистий.

**1. `src/db/database.js`.**

У масиві `unavailableCodes` видали рядок:

```js
  "P2028",
```

Функцію `createDatabase` заміни цілком:

```js
export function createDatabase(databaseUrl) {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: connectionTimeoutMs,
  });
  return new PrismaClient({ adapter }).$extends(queryLogging);
}
```

Тобто прибери `const client = …`, функцію `transaction` і `return new Proxy(...)`. Лишається тільки рядок з `return`. `connectDatabase` нижче не змінюється.

**2. Перевір і закоміть:**

```
npx prettier --write src/db/database.js
grep -rn "transaction\|P2028" src tests
make check
make audit
make test
git add src/db/database.js
git commit -m "refactor(db): remove unused transaction wrapper"
```

**Що маєш побачити:**

- `grep` нічого не знаходить, крім, можливо, файлів у `src/generated/`. Їх пише Prisma, і вони не в git;
- `make check`, `make audit` і `make test` зелені. Інтеграційний тест «returns 503 for the overview read» і далі проходить: недоступну БД ловить звичайна обробка помилок з'єднання, а не обгортка транзакції.

Скинь кінцеві рядки `make test`. Далі крок 14: ADR 0012 і 0013 та статуси ADR 0001, 0003 і 0007.

## User:

> 12/15/2026 13:52:50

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

## Assistant:

> 12/15/2026 13:55:17

> - Checking the branch coverage gap in overview.
> - Команда выполнена
> - Checking the empty ADR template file.
> - Команда выполнена
> - Перевірка списку проблем у специфікації.
> - Команда выполнена
> - Описуємо наслідки винесення бібліотеки overview.
> - Команда выполнена
> - Команда выполнена
> - Перевіряю документацію та вимоги до перевірок проєкту.
> - Tool: Projects
> - lab5 logs 13:52 spec 34cc03d розбіжності ADR 0012
> - Weighing whether to keep the dirty demo files.
> - Tool: Projects
> - Tool: Projects
> - Команда выполнена
> - **Done**

`make test` зелений: 108 тестів. Прибирання обгортки нічого не зламало. Дві дрібниці з покриття занотувала для аудиту:

- `overview.ts` має 75% гілок. У тестах ніколи не спрацьовує запасне `?? 0` для поливу;
- `index.ts` і `types.ts` показують 0%, але в них немає коду, тільки реекспорт і типи.

## Крок 14. Виправлення spec, ADR 0012 і 0013, статуси старих ADR

### 14а. Шість дрібних виправлень у spec (окремий коміт)

Я порівняла твій `spec.md` з тим, що вийшло в мене після кроку 13. Розходиться ось що:

1. **Розділ 3, під діаграмою.** Загубилося друге речення. Абзац має бути таким:
   ```
   Суцільна стрілка означає імпорт. Пунктир означає те, що `app.js` передає в сервіс: сервіс `plants` у сервіс `care` і бібліотеку overview у сервіс `overview`. `server.js` створює клієнт БД, підключається до бази і передає клієнт у `app.js`, а `app.js` передає його в репозиторії.
   ```
2. **Розділ 8, рядок «БД недоступна під час роботи (контейнер зупинено)».** У кінці рядка зайва порожня клітинка `|     |`. Видали її, щоб рядок закінчувався на `| запит з помилкою, рядок відповіді |`.
3. **Розділ 9, таблиця «Рівні», рядок Unit.** Те саме: прибери зайве `|     |` у кінці.
4. **Розділ 9, «Команди», рядок `make check`.** `(tsc)` → ``(`tsc`)``.
5. **Розділ 11, «Команди».** Рядок `make profile` старий, а `make explain` немає. Заміни рядок `make profile` на два:
   ```
   | `make profile` | створює базу, як `make load-db`, проганяє Н2 (або `SCENARIOS=n3`) із сервером під `--cpu-prof` і записує CPU, пам'ять і затримку event loop | так |
   | `make explain` | створює базу, як `make load-db`, і зберігає `EXPLAIN (ANALYZE, BUFFERS)` запитів overview у `docs/audits/lab5/explain/` | так |
   ```
6. **Розділ 11, «Бюджети».** Запас «20–30%» неточний: реально від 21% до 43% (12 проти 9.9, 13 проти 10, 12 проти 8.4, 14 проти 10.5). Заміни `з запасом 20–30%` на `з запасом 20–45%`.

**Файли демонстрації захисту.** Минулого разу я радила їх видалити, але краще закомітити. Spec тепер прямо каже, що стара реалізація порушує всі чотири бюджети, і `ab59cb2-dirty.md` — доказ цього. `-dirty` у назві чесно показує, що це прогін на навмисно зміненому коді. Якщо ти їх уже видалила, нічого страшного: рядки `over budget` будуть в аудиті.

```
npx prettier --write spec.md
git add spec.md docs/audits/lab5/load/ab59cb2-dirty.*
git commit -m "docs: fix spec tables and add budget demo results"
```

Якщо файлів демонстрації немає, `git add` про них просто попередить. Тоді додай тільки `spec.md`.

### 14б. ADR 0012 і 0013

Обидва ADR написані за твоїми рішеннями з цього чату і з твоїми цифрами. Прочитай їх і поправ, якщо щось сформульовано не так, як ти думаєш.

**`docs/adr/0012-overview-library.md`**

```markdown
# 0012. Бібліотека overview: межа модуля і DI

- Статус: Прийнято
- Дата: 2026-12-15

## Контекст і проблема

Заміри лаби 5 показали, що overview — найвразливіший модуль. Тільки його час помітно росте з обсягом даних: від 10 до 500 рослин p50 `GET /overview/stats` зростає з 8.1 до 19 мс, а `GET /overview/today` — з 7.2 до 13.8 мс, тоді як `GET /plants` майже не змінюється. У типовому дні (Н2) overview дає половину запитів, але приблизно 63% усього часу обробки (`docs/audits/lab5/`).

За умовою лаби такий модуль виноситься в окрему бібліотеку: залежності від БД і ресурсів передаються через DI, публічний контракт типізований (JavaScript → TypeScript). Треба вирішити, що саме йде в бібліотеку, а що лишається в застосунку, як бібліотека отримує дані, поточну дату і користувача, і як TypeScript вписати в збірку, лінт, тести й перевірку меж.

## Варіанти

- Форма бібліотеки: npm workspaces (`packages/overview`, окремий `package.json`); папка `lib/` з відносними імпортами; окремий репозиторій або пакет у npm
- Межа: у бібліотеці тільки розрахунки і контракт, а сховище на Prisma лишається в застосунку; бібліотека разом зі сховищем на Prisma, яка отримує клієнт БД
- Поточна дата: порт `Calendar`; бібліотека сама рахує дату за Києвом; сьогоднішня дата параметром кожного методу
- Користувач: `userId` параметром; бібліотека читає контекст запиту (AsyncLocalStorage)
- TypeScript: без окремої компіляції (Node прибирає типи, esbuild і Vitest читають `.ts`) і перевірка `tsc --noEmit`; компіляція пакета `tsc` у `dist/`
- Лінт для `.ts`: `tsc` у суворому режимі; typescript-eslint

## Рішення

- **npm workspaces.** Пакет `@plant-tracker/overview` лежить у `packages/overview`, `exports` вказує на `src/index.ts`. Застосунок підключає його як звичайну залежність. Папка `lib/` не дала б межі пакета і одного входу, а окремий репозиторій для лаби — зайва робота.
- **У бібліотеці тільки розрахунки і контракт:** наступна дата, списки «сьогодні» і «прострочено», сортування, підсумки статистики (правила 5, 6, 11, 12). Бібліотека не знає про Prisma, SQL, Fastify і контекст запиту.
- **Сховище — порт `OverviewStore`** з методами `loadDue(userId)` і `loadStats(userId, from, to)`. Його реалізує `overview.repository.js` у застосунку. Так бібліотеку можна тестувати з фейковим сховищем, а спосіб читання БД можна змінити, не чіпаючи бібліотеку.
- **Час — порт `Calendar`** з методами `today()` і `dateOf(moment)`. Бібліотека експортує готову реалізацію `createZonedCalendar(timeZone)`, а застосунок передає `"Europe/Kyiv"`. У тестах календар фіксований, тому результат не залежить від того, коли їх запущено.
- **Користувач — параметр** `today(userId)` і `stats(userId)`. Контекст лишається в застосунку: тонкий `overview.service.js` бере користувача з контексту і викликає бібліотеку.
- **Усе з'єднує `app.js`:** `createOverview({ store: createOverviewRepository({ db }), calendar: createZonedCalendar("Europe/Kyiv") })`.
- **TypeScript без окремої компіляції.** Node 26 прибирає типи сам, esbuild збирає `.ts` у `dist/server.js`, Vitest запускає `.ts` тести. Типи перевіряє `tsc --noEmit` у `make check` з `strict`, `erasableSyntaxOnly` (тільки синтаксис, який Node вміє прибрати) і `verbatimModuleSyntax`. Окремий typescript-eslint не підключаємо: суворого `tsc` для невеликої бібліотеки достатньо.
- **TypeScript 6, а не 7.0.** dependency-cruiser 18 підтримує TypeScript нижче 7.0 або від 7.1. З TypeScript 7.0 він мовчки пропускав `.ts` файли і показував «no violations», не перевіривши бібліотеку взагалі.
- **Межу перевіряє dependency-cruiser** (`depcruise src packages`, правила 9–11 spec): код бібліотеки імпортує тільки власні файли, бібліотеку імпортує тільки `app.js`, застосунок бере тільки `src/index.ts`.

Що це змінює в попередніх ADR:

- ADR 0001: TypeScript з'являється в бібліотеці. Застосунок лишається на JavaScript.
- ADR 0003: логіка overview переїхала з `overview.schedule.js` і `overview.service.js` модуля в бібліотеку. Сервіс overview тепер тонкий. Решта поділу на модулі й шари лишається в силі.

### Наслідки

- Добре: бібліотека тестується без БД і без справжнього часу. Тести розкладу перенесено в пакет, і є новий тест на те, що саме бібліотека просить у сховища.
- Добре: виправлення боттлнека (ADR 0013) змінило тільки сховище в застосунку. Бібліотека і її контракт лишилися без змін.
- Добре: межу перевіряє `make audit`, а не тільки домовленість.
- Добре: сам рефакторинг швидкість не змінив — заміри Н3 до і після винесення відрізняються в межах розкиду (`docs/audits/lab5/load/f53078e.md`).
- Погано: у репозиторії дві мови. ESLint `.ts` файли не перевіряє, тільки `tsc`.
- Погано: TypeScript прив'язаний до версії 6, доки dependency-cruiser не працюватиме з 7.x.
- Погано: `addDays` є і в бібліотеці, і в `src/shared/dates.js`, бо застосунок і скрипти теж рахують дати, а бібліотека не може імпортувати `src/`.
- Погано: форма даних порту (рослини, окремо останні дати, окремо кількості) повторює старий репозиторій. Після ADR 0013 природніше було б віддавати дані по кожній рослині, але контракт лишили, щоб не змінювати бібліотеку разом з виправленням.
```

**`docs/adr/0013-overview-one-query.md`**

```markdown
# 0013. Overview читає дані одним запитом без транзакції

- Статус: Прийнято
- Дата: 2026-12-15

## Контекст і проблема

За ADR 0007 overview читав рослини (`plant.findMany`), останні дати догляду (`careEvent.groupBy` з `_max`) і, для статистики, кількість відміток за 30 днів (`groupBy` з `_count`) в одній інтерактивній транзакції REPEATABLE READ. ADR 0007 вважав, що так «читаються тільки останні дати».

Заміри лаби 5 (`docs/audits/lab5/`) показали інше:

- EXPLAIN: щоб знайти останні дати для 500 рослин, PostgreSQL читає всю їхню історію — 43 160 рядків заради 808 результатів, 7.9 мс. Для 10 рослин — 881 рядок, 0.16 мс. Тобто час залежить від кількості відміток і росте щодня, навіть якщо рослин не додається.
- Транзакція додає запити BEGIN, SET TRANSACTION і COMMIT. За логами в типовому дні (Н2) overview витрачає приблизно 2 мс поза запитами до БД, а інші маршрути — до 0.6 мс. Overview дає приблизно 63% часу обробки, тому ця постійна ціна важить.

Обидва читання мають бачити однаковий стан БД (правило 19).

## Варіанти

- В1. Один SQL-запит: рослини користувача і для кожної рослини підзапити `max(date)` для поливу і підживлення, для статистики ще `count(*)` за період; без транзакції
- В2. Переписати тільки запит останніх дат, транзакцію лишити
- В3. Зберігати дату останнього догляду в `Plant` (нові колонки) і оновлювати її в модулі `care`

## Рішення

Обрано «В1», тому що:

- для кожної рослини PostgreSQL бере з унікального індексу `CareEvent(plantId, type, date)` тільки один найсвіжіший рядок (`Index Only Scan Backward`, `Limit 1`). Час залежить від кількості рослин, а не від довжини історії;
- один запит у PostgreSQL бачить один знімок бази, тому узгодженість правила 19 зберігається без транзакції, і зникають BEGIN, SET і COMMIT;
- змінюється тільки `overview.repository.js` у застосунку (через `$queryRaw`). Схема БД, модуль `care` і бібліотека overview лишаються як були;
- В2 прибирав би тільки першу проблему, а 2 мс транзакції лишалися б на кожному запиті overview;
- В3 найшвидший на читання, але потребує міграції, змін у `care` і перерахунку дати при видаленні відмітки. Для лаби це забагато ризику.

Що це змінює в ADR 0007: частину «у транзакції REPEATABLE READ» замінено одним запитом без транзакції. Власний репозиторій overview тільки для читання лишається.

### Наслідки

- Добре: для 500 рослин читання БД для «сьогодні» займає 2.3 мс замість 8.0, для статистики — 3.6 мс замість 9.0 (EXPLAIN).
- Добре: Н3, 500 рослин: p95 `GET /overview/today` 16.9 → 8.4 мс, `GET /overview/stats` 22 → 10.5 мс. Н2: 1574 → 1987 запитів за секунду, 0.75 → 0.56 мс CPU на запит, частка overview у часі обробки 63% → 45%.
- Добре: регресію ловлять бюджети p95 у `scripts/load/budgets.json`. Зі старою реалізацією `make load SCENARIOS=n3` порушує всі чотири бюджети і завершується з кодом 1.
- Погано: SQL написано вручну, тож Prisma не перевіряє назви колонок. Якщо змінити `Plant` чи `CareEvent`, запит треба оновити руками. Це покривають інтеграційні тести overview.
- Погано: звернень до буферів більше (445 → 3 817 для 500 рослин), і їхня кількість росте з кількістю рослин. Усі вони з пам'яті.
- Погано: у `loadDue` і `loadStats` два схожі тексти SQL.
- Погано: бюджети перевіряє тільки локальний `make load`, у CI навантаження не запускається.
```

### 14в. Статуси старих ADR

За `standards/adr.md` у старому ADR міняємо тільки рядок статусу, текст не чіпаємо:

- `docs/adr/0001-node-fastify-javascript.md`: `- Статус: Частково замінено ADR-0012`
- `docs/adr/0003-modules-and-layers.md`: `- Статус: Частково замінено ADR-0007, ADR-0012`
- `docs/adr/0007-overview-repository.md`: `- Статус: Частково замінено ADR-0013`

ADR 0005 не чіпаємо. Він згадує REPEATABLE READ як один з аргументів, але саме рішення (PostgreSQL і Prisma) лишається чинним.

**Перевір і закоміть:**

```
npx prettier --write docs/adr
grep -n "Статус" docs/adr/*.md
git add docs/adr
git commit -m "docs: add adr 0012 and 0013"
git push
```

**Що маєш побачити:**

- у `grep`: 0001, 0003 і 0007 з новими статусами, 0012 і 0013 з `Прийнято`, решта як були;
- коміт проходить хук;
- push іде в `features`.

Далі крок 15:

- README: стек з TypeScript, структура з `packages/` і `scripts/`, розділ про навантаження;
- `standards/checks.md`: `tsc` і перевірка межі бібліотеки;
- чернетка `docs/audits/lab5/audit.md` з висновками проти цифр і топ-3.

Після цього лишаються промпти, DEFENSE (його пишеш ти) і PR #12.

## User:

> 12/15/2026 14:06:54

є

## Assistant:

> 12/15/2026 14:08:07

> Перевіряю, які лічильники зміняться щодня.
>
> - Перевірка походження перед наступним кроком.
> - Команда выполнена
> - Команда выполнена
> - Перевіряю стандарти та складаю чернетку аудиту.
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Перевіряю, які лічильники зміняться щодня.
> - Tool: Projects
> - **Done**

ADR і статуси на місці, `f0d5255` і `94c677b` я бачу на GitHub. Файлів демонстрації `ab59cb2-dirty.*` у репозиторії немає, бо ти видалила їх ще раніше. Це не страшно: рядки `over budget` підуть в аудит як вивід команди.

## Крок 15. README і `standards/checks.md`

За Definition of Done (пункт 7) змінились команди перевірок, тому оновлюємо обидва документи.

### README.md

**1. «Стек».** Після рядка `- Node.js, JavaScript, Fastify, pino` додай:

```
- TypeScript у бібліотеці `packages/overview` (перевірка типів `tsc`)
```

**2. «Структура репозиторію».** Після рядка `` - `src/` — код застосунку`` додай:

```
- `packages/overview/` — бібліотека `@plant-tracker/overview` на TypeScript: розрахунки «сьогодні», «прострочено» і статистики (spec, розділ 3)
- `scripts/load/` — генератор даних, навантажувальний тест, профіль і EXPLAIN (spec, розділ 11)
```

**3. «Перевірки».** Перше речення абзацу під `make check` заміни на:

```
Команда запускає формат, лінтер, перевірку типів TypeScript (`tsc`), unit-тести (разом зі smoke-тестом і тестами бібліотеки overview) і збірку.
```

**4. «Аудит залежностей».** Речення під `make audit` заміни на текст нижче, а одразу за ним додай новий розділ:

````
depcheck шукає зайві пакети, а dependency-cruiser перевіряє, що модулі залежать один від одного тільки так, як описано в `spec.md`, і що бібліотека `packages/overview` не імпортує нічого із застосунку.

## Навантаження і продуктивність

Потрібен запущений Docker. Усе працює з окремою базою `plant_tracker_load` на порту 55432, робоча база не змінюється.

```bash
make load-db
make load
make profile
make explain
```

- `make load-db` — створює базу заново і заповнює її однаковими даними: 203 користувачі, 7 218 рослин, ~617 тис. відміток (генератор з фіксованим seed, дати від сьогодні);
- `make load` — збирає сервер, запускає його на порту 3100 і проганяє сценарії Н1–Н3 (5 повторів по 3 + 10 с, разом приблизно 20 хвилин). Результати з p50/p95/p99 — у `docs/audits/lab5/load/<sha>.md`. Якщо p95 перевищує бюджет зі `scripts/load/budgets.json`, команда завершується з кодом 1. Частину сценаріїв можна запустити так: `make load SCENARIOS=n3`;
- `make profile` — те саме для Н2 (або `SCENARIOS=n3`) з CPU-профайлером: CPU, пам'ять, затримка event loop, частка часу на БД. Звіт — у `docs/audits/lab5/profile/`;
- `make explain` — `EXPLAIN (ANALYZE, BUFFERS)` запитів overview, звіт — у `docs/audits/lab5/explain/`.

На Mac, щоб він не заснув під час довгого прогону: `caffeinate -dimsu make load`. Сценарії і бюджети описано в `spec.md`, розділ 11.
````

### standards/checks.md

**5. «Перевірки перед комітом», таблиця.** Між лінтером і unit-тестами з'являється перевірка типів. Заміни три останні рядки таблиці на:

```
| 3 | Типи | `npm run typecheck` | TypeScript (`tsc`) | є хоч одна помилка типів у `packages/*/src` чи `packages/*/tests` |
| 4 | Unit-тести | `npm test` | Vitest | впав хоч один тест у `tests/unit` або `packages/*/tests` |
| 5 | Збірка | `npm run build` | esbuild | не вдалося зібрати `dist/server.js` |
```

**6. «Налаштування»:**

- у пункті Prettier `(js, json, md)` → `(js, ts, json, md)`;
- пункт ESLint починай словами `Перевіряє тільки `.js`.` (далі як було);
- перед пунктом «Unit-тести» додай:
  ```
  - **Типи.** `tsc -p .` з `tsconfig.json`: `strict`, `noEmit`, `erasableSyntaxOnly` (тільки синтаксис, який Node 26 вміє прибрати без компіляції), `verbatimModuleSyntax`. TypeScript версії 6, бо dependency-cruiser не читає `.ts` з TypeScript 7.0 (ADR 0012).
  ```
- у пункті «Unit-тести» перший рядок і рядок про `overview.schedule.test.js` заміни на:
  ```
  - **Unit-тести.** `npm test` запускає тільки проєкт `unit` з `vitest.config.js`, тобто тести в `tests/unit` і `packages/*/tests`:
    - `packages/overview/tests/schedule.test.ts` — розрахунок наступних дат, списків «сьогодні» і «прострочено» та сортування;
    - `packages/overview/tests/overview.test.ts` — `createOverview` з фейковим сховищем і фіксованим календарем: що бібліотека просить у сховища і що повертає;
  ```
  Рядок про smoke-тест лишається.

**7. «Аудит залежностей».** У рядку 2 таблиці колонку «Падає, якщо» заміни на:

```
модуль імпортує те, що йому не дозволено в `spec.md`, бібліотека `packages/overview` імпортує щось поза собою, застосунок бере з неї щось, крім `src/index.ts`, або є циклічна залежність
```

У кінець речення під таблицею допиши: `Перевіряються папки`src/`і`packages/`.`

**8. «Повний прогін тестів».** У рядку `make test` і в розділі «Що свідомо не перевіряємо» заміни `` `overview.schedule.js` `` на `` `packages/overview/src/schedule.ts` ``.

**9. Новий розділ.** Перед `## CI` додай:

```
## Бюджети продуктивності

`make load` запускається вручну. У хук і CI не входить, бо триває приблизно 20 хвилин і потребує Docker та стабільної машини.

| Перевірка | Команда | Інструмент | Падає, якщо |
| --- | --- | --- | --- |
| Бюджети p95 | `make load` | `scripts/load/run.js` | p95 ендпоінта вищий за бюджет зі `scripts/load/budgets.json` (spec, розділ 11) |
```

**10. «Що свідомо не перевіряємо».** У кінець списку додай:

```
- бюджети продуктивності в CI: на спільному раннері цифри нестабільні, а прогін довгий
```

**Перевір і закоміть:**

```
npx prettier --write README.md standards/checks.md
grep -rn "overview.schedule" README.md standards spec.md
git add README.md standards/checks.md
git commit -m "docs: update readme and checks for lab 5"
```

`grep` має нічого не знайти. Якщо щось знайшлося, скинь рядок.

Далі крок 16 — чернетка аудиту `docs/audits/lab5/audit.md`:

- методика і відтворюваність;
- виміри «до»: базова лінія, профіль, EXPLAIN;
- висновок про боттлнек проти цифр;
- виправлення і виміри «після»;
- захист бюджетами;
- перевірка того, що бібліотека не знає про реалізації;
- топ-3;
- знахідки й обмеження.

Цифри й переліки я дам готові з наших замірів. Перечитаєш і поправиш під себе.

## User:

> 12/15/2026 14:21:19

далі

## Assistant:

> 12/15/2026 14:23:56

> Checking what the stash held after a reset.
>
> - Складання розділу про знахідки під час лаби.
> - Команда выполнена
> - Файл создан
> - Testing whether core module imports are flagged by the rule.
> - Команда выполнена
> - Checking what the stash held after a reset.
> - Команда выполнена
> - **Done**

Now fix the Н1 claim and format.

> Deciding whether to save the audit draft as a project file.
>
> - Команда выполнена
> - Перевіряю, чи справді переважно повторні відмітки потребують двох запитів.
> - Команда выполнена
> - Deciding whether to save the audit draft as a project file.
> - Команда выполнена
> - Файлы переданы
> - Tool: Projects
> - **Done**

## Крок 16. Аудит `docs/audits/lab5/audit.md`

Я надіслала чернетку аудиту файлом `audit.md`. Усі цифри в ній з твоїх прогонів на Mac. Те, що я перевіряла у своїй пісочниці, позначено «проведено в робочому чаті», як і в попередніх лабах. Prettier проходить.

**Що в аудиті:**

1. **Методика:** машина; чому не staging; чому Lighthouse не застосовується; дані і їхня відтворюваність; сценарії; інструменти; таблиця файлів результатів з sha.
2. **Базова лінія:** крива Н3, по якій видно, що росте тільки overview.
3. **CPU проти очікування, пам'ять:** під Н3 процес чекає, під Н2 головний потік зайнятий на 93%. Prisma бере 37% зайнятого часу, heap стабільний. Overview дає 63% часу обробки.
4. **EXPLAIN до:** запит останніх дат читає всю історію відміток.
5. **Висновок про боттлнек:** дві причини — історія відміток і транзакція. Власний JS розкладу дешевий.
6. **Бібліотека і DI:** контракт і три правила, через які бібліотека не знає про реалізації. Плюс доказ, що рефакторинг швидкість не змінив.
7. **Виправлення і заміри після:** EXPLAIN, Н1–Н3 і профіль до і після.
8. **Захист:** бюджети і вивід демонстрації з `over budget` та `Error 1`.
9. **Топ-3:** перші дві проблеми виправлено. Третю (CPU і Prisma під Н2) чесно записано як невиправлену, з варіантами на майбутнє.
10. **Знахідки:** dependency-cruiser з TypeScript 7.0, `couldNotResolve`, хибне припущення ADR 0007, падіння через сон Mac, мертвий код.
11. **Обмеження.**

**Що перевірити самій:**

- **Розділ 11, «Дані синтетичні…».** Там написано «мої припущення». Розподіл рослин і інтервалів пропонувала я, ти його погодила. Якщо хочеш, переформулюй.
- **Розділ 9, третій пункт топ-3.** Варіанти на майбутнє — моя пропозиція, не твоє рішення. Можеш скоротити або лишити тільки «не виправлено».
- **Розділ 8.** Файли прогону демонстрації в репозиторій не потрапили, і в тексті так і сказано. Вивід команди — з твого повідомлення.

Одну річ я перевірила спеціально: правило `library-is-independent` ловить і імпорти `node:` з бібліотеки, тож рядок про `node:` у таблиці правил правдивий.

**Що зробити:**

1. Скопіюй вміст `audit.md` у `docs/audits/lab5/audit.md` і поправ те, що хочеш сформулювати інакше.
2. Закоміть:

```
npx prettier --write docs/audits/lab5/audit.md
git add docs/audits/lab5/audit.md
git commit -m "docs: add lab 5 audit"
git push
```

Розділу про `/version` на staging ще немає. Його можна дописати після мерджу PR #12, коли Render задеплоїть новий коміт.

**Що лишилося до здачі:**

- промпти в `ai/lab5/prompts.md`, експортом, як у минулих лабах;
- DEFENSE (`docs/defense/lab5/DEFENSE.md`) пишеш ти, цифри для нього всі є в аудиті;
- PR #12 у `main`, зелений CI, мердж зі стандартним повідомленням `Merge pull request #12 from n1ka13/features`;
- перевірка `/version` на staging і, за бажанням, дописати її в аудит.

Напиши, що робимо далі: опис PR #12 чи щось поправити в аудиті.

## User:

> 12/15/2026 17:37:28

spec.md 728 рядків, а за DoD має бути до однієї сторінки. таблиці і деталі винеси в окремі документи (наприклад в docs/), а в spec лиши коротко з посиланнями на них. нічого не видаляємо, тільки переносимо, і щоб посилання з ADR, standards, аудиту і коду на правила spec не зламались. спершу запропонуй, що куди виносимо, вирішу сама
в ADR 0012 для кожного розглянутого варіанта додати плюси і мінуси
як і раніше, по одному кроку

## Assistant:

> 12/15/2026 17:38:45

> Comparing how to split the spec's sections.
>
> - Команда выполнена
> - Tool: Projects
> - Перевірка стандарту формату специфікацій.
> - Команда выполнена
> - Команда выполнена
> - Команда выполнена
> - Comparing how to split the spec's sections.
> - **Done**

Розібрала обидва завдання. Спершу план перенесення spec, потім по одному кроку.

**Спершу про «одну сторінку».** У нашому `standards/definition-of-done.md` такого пункту немає. А `standards/spec-format.md` прямо каже протилежне: «`spec.md`… це один файл на весь проєкт» з усіма вісьмома обов'язковими розділами. Якщо одна сторінка — вимога курсу, то разом з перенесенням треба змінити й стандарт, інакше репозиторій суперечитиме сам собі. Це я врахувала в плані нижче.

## Що зараз у spec.md (728 рядків)

| Розділ                   | Рядків | На нього посилаються                                                       |
| ------------------------ | ------ | -------------------------------------------------------------------------- |
| 1. Мета і межі           | 8      | —                                                                          |
| 2. Дані                  | 88     | —                                                                          |
| 3. Модулі                | 128    | README, аудити 1 і 5, ADR 0012 (правила залежностей 9–11)                  |
| 4. API                   | 27     | аудит 1                                                                    |
| 5. Правила (1–22)        | 28     | **найбільше:** ADR 0003, 0011, 0012, 0013, аудити 1–5, DEFENSE 4, сам spec |
| 6. Сценарії              | 201    | —                                                                          |
| 7. Запити до БД (З1–З12) | 38     | аудит 5, `scripts/load/explain.sql`, файли EXPLAIN                         |
| 8. Сценарії помилок      | 25     | аудит 3                                                                    |
| 9. Тестування            | 47     | `standards/checks.md`, аудит 3, `mutation.md`                              |
| 10. CI/CD                | 74     | README, `standards/checks.md`, аудит 4                                     |
| 11. Навантаження         | 62     | README, `standards/checks.md`, аудит 5                                     |

Посилання скрізь мають вигляд «spec, розділ N», «правило N» або «З11». У коді і тестах посилань на spec немає.

## Пропозиція

**Як зберегти посилання цілими.** Номери розділів (1–11), правил (1–22) і запитів (З1–З12) не змінюються. У `spec.md` лишаються всі 11 заголовків `## N. …`, і під кожним 1–2 речення та посилання на документ, де лежить повний текст. Тоді «spec, розділ 9» і далі веде в `spec.md`, а звідти один клік до деталей. У кожному винесеному файлі заголовок зберігає той самий номер, наприклад `# 9. Тестування`. Старі аудити і DEFENSE лаб 1–4 не чіпаємо: їхні посилання і так лишаються правильними.

**Новий `spec.md` (~40–50 рядків):** розділ 1 «Мета і межі» повністю, а далі розділи 2–11 коротко з посиланнями.

**Що куди переноситься (кожен розділ у свій файл, без змін тексту):**

| Розділ                                                                                     | Файл                                |
| ------------------------------------------------------------------------------------------ | ----------------------------------- |
| 2. Дані (ER-діаграма, таблиці полів, де що перевіряється)                                  | `docs/spec/data.md`                 |
| 3. Модулі (структура, шари, контекст, модулі з діаграмою, бібліотека, правила залежностей) | `docs/spec/modules.md`              |
| 4. API                                                                                     | `docs/spec/api.md`                  |
| 5. Правила 1–22                                                                            | `docs/spec/rules.md` (див. вибір А) |
| 6. Сценарії 6.1–6.6                                                                        | `docs/spec/scenarios.md`            |
| 7. Запити до БД                                                                            | `docs/spec/queries.md`              |
| 8. Сценарії помилок                                                                        | `docs/spec/errors.md`               |
| 9. Тестування                                                                              | `docs/spec/testing.md`              |
| 10. CI/CD                                                                                  | `docs/spec/ci-cd.md`                |
| 11. Навантаження                                                                           | `docs/spec/load.md`                 |

**Що ще треба оновити, щоб нічого не суперечило:**

- `standards/spec-format.md`: `spec.md` — огляд на одну сторінку, деталі обов'язкових розділів у `docs/spec/`, номери розділів і правил не змінюються;
- `standards/definition-of-done.md`, пункт 5: «оновлено `spec.md` і відповідний документ у `docs/spec/`»;
- README: два місця, де сказано «список користувачів є в `spec.md`», тепер вказують на `docs/spec/data.md`; у «Структурі» з'являється рядок `docs/spec/`.

## Твої рішення

**А. Правила 1–22.**

- **А1. Перенести в `docs/spec/rules.md`, у spec лишити одне речення з посиланням.** Раджу А1. Плюс: spec справді вміщається на одну сторінку. Мінус: «правило 19» читається за один клік від spec.
- **А2. Лишити правила в `spec.md`.** Плюс: на них найбільше посилань, і вони відкриваються одразу. Мінус: spec стає ~75 рядків, бо правила довгі. Це півтори-дві сторінки.

**Б. Як ділити.**

- **Б1. Один файл на розділ (10 файлів).** Раджу Б1. Плюс: «розділ N» відповідає рівно одному файлу, і легко оновлювати. Мінус: багато файлів.
- **Б2. Три тематичні файли:** «дизайн» (2, 3, 4, 7), «поведінка» (5, 6, 8), «процес» (9, 10, 11). Плюс: менше файлів. Мінус: розділ уже не дорівнює файлу, а файли по 150–250 рядків.

**В. Папка.**

- **В1. `docs/spec/`.** Раджу В1: поруч з `docs/adr/` і `docs/audits/`.
- **В2. Окремі файли прямо в `docs/`.** Мінус: змішаються з папками ADR, аудитів і DEFENSE.

**ADR 0012 з плюсами й мінусами варіантів** зробимо окремим кроком після перенесення, щоб не змішувати коміти. Або першим, якщо хочеш.

Напиши вибір по А, Б, В і що робимо першим: spec чи ADR 0012.

## User:

> 12/15/2026 17:40:25

все як радиш: а1, б1, в1. першим ADR 0012, потім spec

## Assistant:

> 12/15/2026 17:41:36

> Перевірка дублікатів і фінальний текст відповіді.
>
> - Перевірка шаблону для опису варіантів.
> - Команда выполнена
> - Перевіряємо, чи ADR уже злитий у main.
> - Команда выполнена
> - Обираємо спосіб рахувати сьогоднішню дату.
> - Команда выполнена
> - Перевірка дублікатів і фінальний текст відповіді.
> - Команда выполнена
> - Tool: Projects
> - **Done**

## Крок 17. ADR 0012: плюси і мінуси для кожного варіанта

Одне застереження. За `standards/adr.md` прийнятий ADR не переписують, а створюють новий. Але ADR 0012 ще не в `main`: він у тому самому незмердженому PR, що й уся лаба. Тож правка тут чесна: це доведення чернетки, а не зміна прийнятого рішення.

Змінюється тільки розділ «Варіанти». Розділи «Рішення» і «Наслідки» лишаються як є.

**1. У `docs/adr/0012-overview-library.md` заміни розділ `## Варіанти` (від цього заголовка до `## Рішення`, не включно) на:**

```markdown
## Варіанти

Форма бібліотеки:

- **npm workspaces, `packages/overview` з власним `package.json`.** Плюси: справжня межа пакета з одним входом (`exports`); застосунок підключає бібліотеку як звичайну залежність; пакет можна винести в окремий репозиторій без змін коду. Мінуси: Dockerfile має копіювати `packages/` перед `npm ci`; dependency-cruiser треба налаштувати, щоб він знаходив пакет за назвою.
- **Папка `lib/` з відносними імпортами.** Плюси: нічого не треба налаштовувати. Мінуси: це не окремий пакет: немає власного `package.json` і одного входу, і будь-який файл застосунку може імпортувати будь-який файл бібліотеки.
- **Окремий репозиторій або пакет у npm.** Плюси: найсильніша ізоляція, своя версія і свій CI. Мінуси: два репозиторії, публікація і нова версія при кожній зміні — забагато для лаби.

Межа між бібліотекою і застосунком:

- **У бібліотеці тільки розрахунки і контракт, сховище на Prisma лишається в застосунку.** Плюси: бібліотека не залежить ні від БД, ні від Prisma; тестується з фейковим сховищем; спосіб читання БД можна змінити, не чіпаючи її. Мінуси: контракт сховища треба тримати узгодженим з реалізацією в застосунку, а реалізація на JavaScript, тож `tsc` її не перевіряє.
- **Бібліотека разом зі сховищем на Prisma, яка отримує клієнт БД.** Плюси: увесь overview в одному місці, застосунку лишається передати `db`. Мінуси: бібліотека залежить від Prisma і згенерованого клієнта застосунку, її тести потребують БД, і вимога «базовий модуль не знає про реалізації» не виконується.

Поточна дата:

- **Порт `Calendar` (`today()`, `dateOf(moment)`).** Плюси: у тестах дата фіксована; часовий пояс обирає застосунок. Мінуси: ще одна залежність, яку треба передати при створенні.
- **Бібліотека сама рахує дату за Києвом.** Плюси: найпростіше, нічого не треба передавати. Мінуси: результат тестів залежить від того, коли їх запущено; Київ зашитий у бібліотеку.
- **Сьогоднішня дата параметром кожного методу.** Плюси: теж легко тестувати, і окремий порт не потрібен. Мінуси: дату треба передавати в кожному виклику, а перетворення дати створення рослини з часовим поясом однаково потрібне окремо.

Користувач:

- **`userId` параметром методів.** Плюси: бібліотека не знає про контекст запиту, виклик видно явно, тестам контекст не потрібен. Мінуси: застосунку потрібен тонкий сервіс, який бере користувача з контексту і передає його в бібліотеку.
- **Бібліотека читає контекст запиту (AsyncLocalStorage).** Плюси: сигнатури як у решти сервісів застосунку. Мінуси: бібліотека залежить від `src/shared/context.js`, тобто від застосунку, і межу порушено.

TypeScript:

- **Без окремої компіляції, перевірка `tsc --noEmit`.** Плюси: для пакета немає кроку збірки: Node 26 прибирає типи сам, esbuild і Vitest читають `.ts`, тож `make run`, тести і збірка працюють як раніше. Мінуси: дозволений тільки синтаксис, який прибирається без компіляції (без `enum`, `namespace`, параметрів-властивостей), а в імпортах треба писати `.ts`.
- **Компіляція пакета `tsc` у `dist/`.** Плюси: можна будь-який синтаксис TypeScript, пакет готовий до публікації. Мінуси: ще один крок збірки перед `make run`, тестами і Docker; легко забути перезібрати пакет і працювати зі старим `dist/`.

Лінт для `.ts`:

- **`tsc` у суворому режимі.** Плюси: без нових залежностей, ловить помилки типів. Мінуси: правила ESLint (`eqeqeq`, невикористані змінні тощо) на `.ts` не діють.
- **typescript-eslint.** Плюси: ті самі правила ESLint і для `.ts`, плюс правила, які враховують типи. Мінуси: ще кілька залежностей і окрема конфігурація ESLint для `.ts`.
```

Два мінуси тут нові, раніше їх не було в «Наслідках»: що `tsc` не перевіряє реалізацію сховища на JavaScript і що ESLint не перевіряє `.ts`. Обидва правдиві: адаптер `overview.repository.js` справді не проходить перевірку типів, і ESLint `.ts` файли не бачить. Якщо хочеш, перший можна додати і в «Наслідки», але це не обов'язково.

**2. Перевір і закоміть:**

```
npx prettier --write docs/adr/0012-overview-library.md
git add docs/adr/0012-overview-library.md
git commit -m "docs: add pros and cons to adr 0012 options"
```

Коміт має пройти хук.

Скинь «ок». Далі крок 18: створюємо `docs/spec/` і переносимо розділи 2–11 у 10 файлів без зміни тексту. Потім крок 19: новий короткий `spec.md`, `standards/spec-format.md`, DoD і README.

## User:

> 12/15/2026 17:42:28

далі

## Assistant:

> 12/15/2026 17:43:33

> - Setting up the spec folder layout.
> - Команда выполнена
> - Розбиваю файл на розділи за заголовками.
> - Команда выполнена
> - Checking heading levels and code blocks for stray "#" lines.
> - Команда выполнена
> - Перевірка awk-скрипта для розбиття документа.
> - Команда выполнена
> - Команда выполнена
> - Tool: Projects
> - Tool: Projects
> - Tool: Projects
> - **Done**

## Крок 18. Розкласти розділи 2–11 у `docs/spec/`

ADR 0012 бачу в `origin/features` (`2714eae`), усе ок.

На цьому кроці `spec.md` не змінюємо. Лише створюємо 10 файлів з копією розділів. Я перевірив дві речі:

- У spec немає markdown-посилань і якорів (`#…`), і ззовні на якорі spec ніхто не посилається.
- Розділи посилаються один на одного тільки номерами: «розділ 7», «правило 22», «З9».

Тому текст переноситься як є, і нічого не ламається. Єдина зміна: заголовки піднімаються на рівень вище, бо в кожному файлі розділ стає головним (`## 9. Тестування` → `# 9. Тестування`, `### Рівні` → `## Рівні`).

**1. Створи файли** (з кореня репо):

```
mkdir -p docs/spec
awk -v names="2=data 3=modules 4=api 5=rules 6=scenarios 7=queries 8=errors 9=testing 10=ci-cd 11=load" '
BEGIN { split(names, a, " "); for (i in a) { split(a[i], kv, "="); file[kv[1]] = "docs/spec/" kv[2] ".md" } }
/^## [0-9]+\. / { out = file[$2 + 0] }
out { line = $0; sub(/^##/, "#", line); print line > out }
' spec.md
npx prettier --write docs/spec
```

Розділ 1 і заголовок документа не потрапляють нікуди, бо вони лишаються в `spec.md`.

**2. Перевір, що нічого не загубилось і не змінилось:**

```
wc -l docs/spec/*.md
cat docs/spec/{data,modules,api,rules,scenarios,queries,errors,testing,ci-cd,load}.md | sed 's/^#/##/' > /tmp/moved.md
sed -n '/^## 2\. /,$p' spec.md | diff -B - /tmp/moved.md && echo SAME
```

Що маєш побачити:

- **`wc`:** 10 файлів, разом **709** рядків. Найбільші: `scenarios.md` 200 і `modules.md` 127; найменший `errors.md` 24.
- **`diff`:** нічого, а потім `SAME`. Команда повертає файлам колишні рівні заголовків, склеює їх і порівнює з `spec.md` від розділу 2 до кінця. `-B` ігнорує лише порожні рядки, які Prettier прибрав у кінці файлів.

**3. Глянь очима один файл**, наприклад `head -5 docs/spec/testing.md`. Має починатися з `# 9. Тестування`, потім `## Рівні`.

Поки **не комітимо**. Зараз розділи існують у двох місцях. На кроці 19 я дам новий короткий `spec.md`, і тоді закомітимо одним комітом `docs: split spec into docs/spec`, щоб у історії було видно чисте перенесення.

Скинь «ок» (або вивід, якщо `diff` щось показав).

## User:

> 12/15/2026 17:46:39

далі

## Assistant:

> 12/15/2026 17:47:29

> Replacing spec.md with the split version and preparing the commit.
>
> - Команда выполнена
> - Розбираюся з невідповідністю в spec.md.
> - Команда выполнена
> - Checking whether a sandbox spec file was changed.
> - Команда выполнена
> - Weighing whether unknown-origin changes to spec.md are trustworthy.
> - Команда выполнена
> - Перевірка контексту, дат і вимірювань навантаження.
> - Команда выполнена
> - Replacing spec.md with the split version and preparing the commit.
> - Tool: Projects
> - **Done**

## Крок 19. Короткий `spec.md` і коміт перенесення

Що лишається в новому `spec.md`:

- заголовок;
- одне речення-пояснення;
- **розділ 1 повністю**, слово в слово як зараз;
- для розділів 2–11 той самий заголовок з номером, 1–2 речення змісту і посилання на файл.

Виходить 51 рядок. Усі числа й назви в описах я звірив з файлами в `docs/spec/`: 12 ендпоінтів, правила 1–22, З0–З12, правила залежностей 1–11, jobs `commits`/`check`/`audit`/`test`.

**1. Заміни весь вміст `spec.md` на:**

```markdown
# Специфікація: Plant Tracker

Це короткий огляд. Подробиці кожного розділу лежать у `docs/spec/`, у файлі з тим самим номером розділу. Номери розділів, правил (1–22) і запитів (З0–З12) ті самі, що й раніше, тому посилання на них з ADR, стандартів і аудитів чинні.

## 1. Мета і межі

API, через яке користувач веде свої кімнатні рослини, відмічає полив і підживлення та бачить, яким рослинам догляд потрібен сьогодні, які прострочені, і статистику за 30 днів.

Свідомо не робимо: фронтенд, реєстрацію і паролі, нагадування, сезонну зміну графіка, спільні рослини, автоматичні повтори запитів до БД, перевірку БД у `/health`.

Дані зберігаються в PostgreSQL (Docker, порт 55432) через Prisma 7. Прототип на даних у пам'яті, з усіма сценаріями через API, зроблено в лабі 1 (PR #1). У лабі 5 розрахунки overview винесено в окрему бібліотеку на TypeScript (розділ 3, «Бібліотека overview»).

## 2. Дані

Три сутності: `User`, `Plant`, `CareEvent`. ER-діаграма, поля з типами колонок і обмеженнями, індекси, що де перевіряється і де лежать моделі: [docs/spec/data.md](docs/spec/data.md).

## 3. Модулі

Модулі `system`, `users`, `plants`, `care`, `overview`, ресурс `db` і `shared`, шари routes → service → repository, контекст запиту і бібліотека `@plant-tracker/overview` з портами `OverviewStore` і `Calendar`. Структура папок, діаграма залежностей і правила залежностей 1–11: [docs/spec/modules.md](docs/spec/modules.md).

## 4. API

12 ендпоінтів: `/health`, `/version`, рослини, відмітки догляду і overview. Таблиця методів, шляхів і кодів відповідей, формат помилок: [docs/spec/api.md](docs/spec/api.md).

## 5. Правила

Бізнес-правила 1–22: дати за Києвом, користувач і доступ, валідація, дублі відміток, розклад поливу і підживлення, логування, узгоджене читання та інші: [docs/spec/rules.md](docs/spec/rules.md).

## 6. Сценарії

Сценарії 6.1–6.6: додавання рослини, відмітка поливу, видалення відмітки, видалення рослини, список на сьогодні і прострочені, статистика. Для кожного — запит, кроки, зміни даних і помилки: [docs/spec/scenarios.md](docs/spec/scenarios.md).

## 7. Запити до БД

Запити З0–З12: виклик Prisma, спрощений SQL, індекс і транзакція для кожного методу репозиторію, а також скільки запитів робить кожен ендпоінт: [docs/spec/queries.md](docs/spec/queries.md).

## 8. Сценарії помилок

Невалідні дані, немає доступу, одночасні конфлікти, недоступна БД на старті і під час роботи: що робить застосунок, яка HTTP-відповідь і що потрапляє в лог: [docs/spec/errors.md](docs/spec/errors.md).

## 9. Тестування

Рівні unit, інтеграційні й E2E, тестова БД, контекст і дати в тестах, покриття, мутаційне тестування і команди: [docs/spec/testing.md](docs/spec/testing.md).

## 10. CI/CD

Перевірки в CI (`commits`, `check`, `audit`, `test`), політика мерджа, деплой на Render зі staging-БД на Neon, старт контейнера, міграції без простою, скрипти даних, blue-green і `/version`: [docs/spec/ci-cd.md](docs/spec/ci-cd.md).

## 11. Навантаження і продуктивність

Де і на яких даних міряємо, сценарії Н1–Н3, що міряємо (p50/p95/p99, CPU, пам'ять, EXPLAIN), бюджети p95 і команди `make load`, `make profile`, `make explain`: [docs/spec/load.md](docs/spec/load.md).
```

**2. Перевір:**

```
npx prettier --check spec.md docs/spec
wc -l spec.md
diff <(git show HEAD:spec.md | sed -n '/^## 1\./,/^## 2\./p' | sed '$d') <(sed -n '/^## 1\./,/^## 2\./p' spec.md | sed '$d') && echo S1SAME
```

Що маєш побачити:

- `All matched files use Prettier code style!`;
- `51 spec.md`;
- `S1SAME`, тобто розділ 1 збігається зі старою версією з останнього коміту.

Розділи 2–11 ти вже звірила на кроці 18 (`SAME`). Разом це доводить, що нічого не видалено.

**3. Закоміть одним комітом:**

```
git add spec.md docs/spec
git commit -m "docs: split spec into docs/spec"
```

У `git show --stat HEAD` має бути `spec.md` з приблизно 12 вставками та 689 видаленнями плюс 10 нових файлів у `docs/spec/`.

Після пушу на GitHub посилання в `spec.md` мають відкривати файли (наприклад, «docs/spec/load.md»).

Скинь «ок». Крок 20: `standards/spec-format.md` (зараз там «один файл на весь проєкт»), пункт 5 у Definition of Done і README (рядки 28, 54 і 69 зі «список у `spec.md`»).

## User:

> 12/15/2026 18:02:37

перевір репозиторій

## Assistant:

> 12/15/2026 18:04:11

> Розгляд двох варіантів для ADR 0012.
>
> - Команда выполнена
> - Команда выполнена
> - Перевірка, що саме змінилося в рядку.
> - Команда выполнена
> - Перевіряю факти в документації та огляді.
> - Команда выполнена
> - Comparing which commits still need a follow-up pull request.
> - Ошибка выполнения команды
> - Перевірка правил редагування прийнятого ADR.
> - Команда выполнена
> - Команда выполнена
> - Checking whether the merge's pull request number can be confirmed.
> - Команда выполнена
> - Команда выполнена
> - Перевірка стилю та ADR-обґрунтування.
> - Команда выполнена
> - Tool: Projects
> - Розгляд двох варіантів для ADR 0012.
> - **Done**

Перевірила гілку `features` і `main`. Знайшла одну мою помилку, яку треба виправити, і кілька дрібних неточностей.

**Моя помилка.** PR #12 змерджено ще о 15:21: `3d1992c` на `main`, у нього увійшло все до `d78d662`. Тобто коли я сказала, що ADR 0012 «ще не в main», це вже було неправдою. Він уже був прийнятий і в `main`. Отже правка `2714eae` (плюси й мінуси) формально порушує ваше правило в `standards/adr.md`: «прийнятий ADR не переписуємо». Як з цим бути, вирішуєш ти. Варіанти нижче.

**Що в порядку:**

- **Перенесення spec (`05a4466`).** Розділ 1 збігається зі старою версією. Розділи 2–11 у `docs/spec/` збігаються зі старим `spec.md`, крім одного рядка (див. нижче). Сам `spec.md` має 51 рядок. Prettier по всьому репо зелений.
- **Аудит.** Ти слушно виправила: `createZonedCalendar` — це реалізація за замовчуванням із самої бібліотеки, а застосунок лише передає часовий пояс.
- **`main` проти `features`.** У `features` є 4 коміти поверх `main`: ADR, spec, DEFENSE, аудит. Тому потрібен **PR #13**. Зараз у `main` DEFENSE лаби 5 — **порожній файл**, бо в `d78d662` він був порожній.

**Що варто поправити:**

1. **`docs/spec/modules.md`, рядок 110** досі каже: «Реалізації портів у застосунку: … і `createZonedCalendar("Europe/Kyiv")`». Це та сама неточність, яку ти виправила в аудиті. Пропоную замінити на:
   ```
   - Сховище `overview.repository.js` (Prisma) лежить у застосунку. Календар `createZonedCalendar` — реалізація за замовчуванням із бібліотеки, застосунок передає лише часовий пояс `"Europe/Kyiv"`. З'єднує їх `app.js`.
   ```
2. **Коміт перенесення не зовсім «тільки переносимо».** У `docs/spec/ci-cd.md:14` змінено зміст: замість «Merge-коміти не перевіряються» тепер «Стандартні merge-коміти пропускає, власний перевіряється… (так було з PR #10 у лабі 4)».
   - Нове формулювання правильне: commitlint справді пропускає `Merge pull request #N from …`. Старе формулювання було неточним.
   - Але номер PR #10 з git не видно. Той merge-коміт — `2c8447f "Lab 4: audit, defense, docs"`, і номера в ньому немає. Звір номер на GitHub.
3. **DEFENSE** пишеш ти, тому тут лише факти, які я помітила:
   - **Порівняння.** У «8.1 > 19», «16.9 > 8.4» та інших знак `>` читається як «більше». Краще `→`.
   - **«Через DI передаються база і годинник».** Насправді передаються сховище і календар, а бібліотека бази не бачить. Ти сама пишеш про це нижче в розділі 3.
   - **Lighthouse.** Головна причина — фронтенду немає (spec, розділ 1, і аудит).
   - **«2.34 рази».** Варто уточнити, що це p50 stats (19 / 8.1).
   - **Пропускна здатність.** Було 1573.5, тобто округлено 1574, а не 1573.
   - **Рядок про `/version`.** «3d1992c, збігається з main» перестане бути правдою після мерджу PR #13, бо `main` зміниться. Краще: «після мерджу PR #12 `/version` на staging показав `3d1992c`».
4. **Дрібниця.** Коміти `5b8cb89` і `aee1d3b` мають однакове повідомлення. Вони вже запушені, тож історію не переписуємо. Просто май на увазі.

Статус CI для `aee1d3b` я не бачу: доступу до GitHub API з моєї пісочниці немає. Глянь на сторінці PR, коли відкриєш #13.

**Рішення щодо ADR 0012 (обери):**

- **А (раджу).** Лишити плюси й мінуси і дописати в ADR 0012 один рядок, наприклад під датою: «Доповнено 2026-12-15: до варіантів додано плюси і мінуси, рішення не змінилось». Правило захищає рішення від тихих змін, а тут рішення те саме, і правка позначена чесно.
- **Б.** Те саме, що А, плюс уточнення в `standards/adr.md`: «Доповнення без зміни рішення дозволені, якщо в ADR позначено, що і коли доповнено». Тоді правило й практика не розходяться.
- **В.** Відкотити `2714eae` і винести плюси й мінуси в новий ADR 0014. Строго за правилом, але це буде ADR без нового рішення, і він виглядатиме дивно.

Напиши, що обираєш. Після цього я дам крок 20: виправлення в `modules.md`, примітку в ADR, `standards/spec-format.md`, пункт 5 у DoD і README. Потім PR #13.
