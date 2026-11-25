\pset pager off
\echo '=== email A: Prisma count take (ORDER BY id LIMIT 10001)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT id FROM logging_activities WHERE email ILIKE '%account-0010@%' ORDER BY id ASC LIMIT 10001 OFFSET 0) sub;
\echo '=== email B: LIMIT 10001 without ORDER BY'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT 1 FROM logging_activities WHERE email ILIKE '%account-0010@%' LIMIT 10001) sub;
\echo '=== email C: unbounded count'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM logging_activities WHERE email ILIKE '%account-0010@%';
\echo '=== desc A'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT id FROM logging_activities WHERE description ILIKE '%invoice%' ORDER BY id ASC LIMIT 10001 OFFSET 0) sub;
\echo '=== desc B'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT 1 FROM logging_activities WHERE description ILIKE '%invoice%' LIMIT 10001) sub;
\echo '=== desc C'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM logging_activities WHERE description ILIKE '%invoice%';
\echo '=== none A'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT id FROM logging_activities ORDER BY id ASC LIMIT 10001 OFFSET 0) sub;
\echo '=== none B'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT 1 FROM logging_activities LIMIT 10001) sub;
\echo '=== activity A'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT id FROM logging_activities WHERE activity = 'LOGIN' ORDER BY id ASC LIMIT 10001 OFFSET 0) sub;
\echo '=== activity B'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT COUNT(*) FROM (SELECT 1 FROM logging_activities WHERE activity = 'LOGIN' LIMIT 10001) sub;
