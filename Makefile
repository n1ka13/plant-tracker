.PHONY: check run build audit db-up migrate seed

check:
	npm run format:check
	npm run lint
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