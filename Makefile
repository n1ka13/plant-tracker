TEST_DATABASE_URL ?= postgresql://plant:plant@localhost:55433/plant_tracker_test
export TEST_DATABASE_URL
LOAD_DATABASE_URL ?= postgresql://plant:plant@localhost:55432/plant_tracker_load
.PHONY: check run build audit db-up migrate seed test test-db mutation load-db load profile explain
check:
	npm run format:check
	npm run lint
	npm run typecheck
	npm test
	npm run build

run:
	npm run dev

build:
	npm run build

audit:
	npm run audit:unused
	npm run audit:modules

db-up:
	docker compose up -d --wait

migrate:
	npx prisma migrate dev

seed:
	npx prisma db seed

test-db:
	docker compose --profile test up -d --wait db-test
	DATABASE_URL=$(TEST_DATABASE_URL) npx prisma migrate deploy
	DATABASE_URL=$(TEST_DATABASE_URL) npx prisma db seed
test: test-db build
	npx vitest run --coverage
mutation: test-db
	npx stryker run
load-db: db-up
	docker compose exec -T db dropdb -U plant --if-exists --force plant_tracker_load
	docker compose exec -T db createdb -U plant plant_tracker_load
	DATABASE_URL=$(LOAD_DATABASE_URL) npx prisma migrate deploy
	DATABASE_URL=$(LOAD_DATABASE_URL) node scripts/load/seed.js
	cat prisma/indexes/*.sql | docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1
load: build load-db
	DATABASE_URL=$(LOAD_DATABASE_URL) node scripts/load/run.js $(SCENARIOS)
profile: load-db
	DATABASE_URL=$(LOAD_DATABASE_URL) node scripts/load/run.js --profile $(or $(SCENARIOS),n2)
explain: load-db
	mkdir -p docs/audits/lab5/explain
	docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql > /dev/null
	docker compose exec -T db psql -U plant -d plant_tracker_load -v ON_ERROR_STOP=1 -v today=$$(TZ=Europe/Kyiv date +%F) < scripts/load/explain.sql | sed -E 's/\{[0-9,]{40,}\}/{…}/' | tee docs/audits/lab5/explain/$$(git rev-parse --short HEAD).txt