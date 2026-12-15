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