роблю проєкт plant-tracker https://github.com/n1ka13/plant-tracker
це API трекера догляду за кімнатними рослинами без фронту
стек:
node (javascript, esm), fastify, pino, prisma 7, postgres 17 у докері на 55432, vitest, збірка через esbuild
структура по модулях (users, plants, care, overview),
шари routes service repository, юзер приходить через X-User-Id і лежить в AsyncLocalStorage разом з bpId
є makefile (check, run, build, audit, db-up, migrate, seed) і husky pre-commit на make check
лаби 1 і 2 вже змерджені, правила й рішення є в spec.md, standards/ і docs/adr
я все роблю сама руками, щоб перевіряти, тож давай кроки по черзі, код без коментарів
переходимо до лаби 3, умова нижче, працюю в features
Мета: unit + інтеграційні + E2E + мутаційне тестування.
Що зробити:
• Передумова: розумне покриття критичної логіки (гілки, не лише рядки).
• Unit-тести: достатньо одного невеликого модуля, покритого повністю (усі його випадки) — мета показати вміння, а не покрити всю програму. Інтеграційні (з підняттям залежностей: БД, HTTP-сервер), E2E.
• Одна команда (напр. make test) піднімає все потрібне (БД/Docker, міграції, сервіс) і запускає всі тести.
• Мутаційне тестування (Stryker / PIT / mutmut / cosmic-ray). Звіт: класифікувати вижилих мутантів (реальна прогалина / еквівалентний / прийнятний).
• Аудит: топ-3, де «зелені» тести не ловлять реальні баги; підсилити.
• DEFENSE.md: аналіз ефективності тестів + make mutation для відтворення.
Ознаки відмінного виконання: є всі рівні тестів; звіт мутацій із класифікацією вижилих; видно підсилення слабких тестів; прогін відтворюваний однією командою.
поки без коду, спочатку розпиши план
для unit я думала взяти розрахунок due-дат і прострочених з overview, але ці функції зараз не експортуються, тож скажи як їх краще винести
ще треба окрема тестова база, щоб тести не чіпали мою робочу на 55432
make test має сам піднімати докер, міграції й сервіс і запускати всі тести однією командою
мутації хочу через stryker з vitest
і нагадаю, що сервіси беруть юзера з AsyncLocalStorage, тому в тестах їх треба викликати всередині контексту
як і в минулих лабах, спочатку оновлюємо spec і ADR якщо треба, а потім код
варіанти можеш пропонувати, але вирішувати буду я

р1 а, назва overview.schedule.js.
р2 б,
р3 б,
р4 inject,
р5 а,
р6 а,
р9 лишаємо як є
р7 давай середину: schedule, dates.js, users.hook.js і обробник помилок в app.js, сервіси не мутуємо, щоб вижилих було реально розібрати
р8 поріг 100% гілок тільки на schedule, решта просто звіт
починаємо з кроку 1

handleError б
давай тоді одразу впиши src/error-handler.js у структуру spec і в розділ 9 замість «обробник помилок handleError» щоб spec не правити потім
і в таблиці рівнів для інтеграційних додай правило 18, там же 503
а правило 9 там є, а тесту на зміну інтервалу в плані не було, давай його додамо

закомітила, давай крок 2

закомітила

вже закомітила, все ок

є, далі

є

запушила,
RUN v5.1.2 /Users/veronikadunaeva/plant-tracker
✓ unit tests/unit/overview.schedule.test.js (21 tests) 5ms
✓ unit tests/unit/smoke.test.js (2 tests) 57ms
Test Files 2 passed (2)
Tests 23 passed (23)
Start at 22:58:34
Duration 326ms (import 70%, tests 20%, transform 8%, worker 2%)
npm run build

> plant-tracker@1.0.0 build
> esbuild src/server.js --bundle --platform=node --format=esm --outfile=dist/server.js --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
> dist/server.js 6.5mb ⚠️
> ⚡ Done in 97ms
> [features b2bb376] test: add integration tests for plants
> 3 files changed, 217 insertions(+), 12 deletions(-)
> create mode 100644 tests/integration/plants.test.js

RUN v5.1.2 /Users/veronikadunaeva/plant-tracker
✓ unit tests/unit/overview.schedule.test.js (21 tests) 6ms
✓ unit tests/unit/smoke.test.js (2 tests) 59ms
✓ integration tests/integration/plants.test.js (20 tests) 188ms
✓ integration tests/integration/users.test.js (5 tests) 119ms

RUN v5.1.2 /Users/veronikadunaeva/plant-tracker
✓ unit tests/unit/overview.schedule.test.js (21 tests) 6ms
✓ unit tests/unit/smoke.test.js (2 tests) 55ms
✓ integration tests/integration/care.test.js (18 tests) 264ms
✓ integration tests/integration/plants.test.js (20 tests) 214ms
✓ integration tests/integration/users.test.js (5 tests) 123ms
Test Files 5 passed (5)
Tests 66 passed (66)
Start at 23:05:57
Duration 1.33s (tests 62%, import 33%, transform 4%, worker 1%)

⚡ Done in 114ms
npx vitest run
RUN v5.1.2 /Users/veronikadunaeva/plant-tracker
✓ unit tests/unit/overview.schedule.test.js (21 tests) 5ms
✓ unit tests/unit/smoke.test.js (2 tests) 71ms
✓ integration tests/integration/overview.test.js (13 tests) 348ms
✓ integration tests/integration/care.test.js (18 tests) 308ms
✓ integration tests/integration/plants.test.js (20 tests) 241ms
✓ integration tests/integration/users.test.js (5 tests) 153ms
Test Files 6 passed (6)
Tests 79 passed (79)
Start at 23:09:50
Duration 2.10s (tests 65%, import 31%, transform 3%, worker 1%)

далі, все ок

крок 7

далі

беру а, окремий конфіг
таблицю покриття скидаю нижче
-------------------------|---------|----------|---------|---------|-------------------

| File                      | % Stmts   | % Branch   | % Funcs   | % Lines   | Uncovered Line #s   |
| ------------------------- | --------- | ---------- | --------- | --------- | ------------------- |
| All files                 | 84.04     | 86.9       | 92.66     | 84.36     |
| src                       | 56.89     | 80         | 63.63     | 57.89     |
| app.js                    | 100       | 50         | 100       | 100       | 23                  |
| config.js                 | 83.33     | 83.33      | 100       | 83.33     | 12                  |
| error-handler.js          | 80        | 90         | 100       | 80        | 32-33               |
| server.js                 | 0         | 100        | 0         | 0         | 7-43                |
| src/db                    | 66.66     | 76.19      | 87.5      | 68.18     |
| database.js               | 66.66     | 76.19      | 87.5      | 68.18     | 48,95-98,109-123    |
| src/modules/care          | 97.56     | 91.66      | 100       | 97.56     |
| care.repository.js        | 94.11     | 75         | 100       | 94.11     | 35                  |
| care.routes.js            | 100       | 100        | 100       | 100       |
| care.service.js           | 100       | 100        | 100       | 100       |
| src/modules/overview      | 100       | 100        | 100       | 100       |
| overview.repository.js    | 100       | 100        | 100       | 100       |
| overview.routes.js        | 100       | 100        | 100       | 100       |
| overview.schedule.js      | 100       | 100        | 100       | 100       |
| overview.service.js       | 100       | 100        | 100       | 100       |
| src/modules/plants        | 97.5      | 91.66      | 100       | 97.5      |
| plants.repository.js      | 92.3      | 50         | 100       | 92.3      | 8                   |
| plants.routes.js          | 100       | 100        | 100       | 100       |
| plants.service.js         | 100       | 100        | 100       | 100       |
| src/modules/system        | 100       | 100        | 100       | 100       |
| system.routes.js          | 100       | 100        | 100       | 100       |
| src/modules/users         | 100       | 100        | 100       | 100       |
| users.hook.js             | 100       | 100        | 100       | 100       |
| users.repository.js       | 100       | 100        | 100       | 100       |
| users.service.js          | 100       | 100        | 100       | 100       |
| src/shared                | 88        | 100        | 81.25     | 88        |
| context.js                | 83.33     | 100        | 80        | 83.33     | 10                  |
| dates.js                  | 100       | 100        | 100       | 100       |
| errors.js                 | 100       | 100        | 100       | 100       |
| logger.js                 | 66.66     | 100        | 33.33     | 66.66     | 5-6                 |
| ------------------------- | --------- | ---------- | --------- | --------- | ------------------- |

р10 abc, р11 а, р12 а, але повтор вставки тільки один раз, без циклу, р13 а
крок 8 вже закомітила

| File                 | total  | covered | # killed | # timeout | # survived | # no cov | # errors |
| -------------------- | ------ | ------- | -------- | --------- | ---------- | -------- | -------- |
| All files            | 100.00 | 100.00  | 115      | 0         | 0          | 0        | 5        |
| modules              | 100.00 | 100.00  | 72       | 0         | 0          | 0        | 0        |
| overview             | 100.00 | 100.00  | 48       | 0         | 0          | 0        | 0        |
| overview.schedule.js | 100.00 | 100.00  | 48       | 0         | 0          | 0        | 0        |
| users                | 100.00 | 100.00  | 24       | 0         | 0          | 0        | 0        |
| users.hook.js        | 100.00 | 100.00  | 24       | 0         | 0          | 0        | 0        |
| shared               | 100.00 | 100.00  | 15       | 0         | 0          | 0        | 5        |
| dates.js             | 100.00 | 100.00  | 15       | 0         | 0          | 0        | 5        |
| error-handler.js     | 100.00 | 100.00  | 28       | 0         | 0          | 0        | 0        |

в audit.md у 1.1 замість «перевірено вручну» напиши що дослід робився в робочому чаті, і в розділі 2 біля спостереження про три прибрані тести так само
дай точні правки

закомітила правки в audit.md, перевір репо на відповідність умові лаби перед PR
