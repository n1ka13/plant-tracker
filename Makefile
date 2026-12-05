.PHONY: check run build audit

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
