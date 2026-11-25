-- Plan check for README SOP D02 / data.md "List read rules" (T14). Old order vs new order, six filter groups.
-- Placeholders: LOGIN (an activity value), account-0010@ (email contains), invoice (description contains), 2026-06-01/2026-07-01 (date range).
\pset pager off
\echo '=== none / old'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities ORDER BY created_at DESC LIMIT 20 OFFSET 0;
\echo '=== none / new'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0;
\echo '=== none / new deep (offset 9980)'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 9980;
\echo '=== activity / old'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE activity = 'LOGIN' ORDER BY created_at DESC LIMIT 20 OFFSET 0;
\echo '=== activity / new'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE activity = 'LOGIN' ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0;
\echo '=== date / old'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE created_at >= '2026-06-01' AND created_at < '2026-07-01' ORDER BY created_at DESC LIMIT 20 OFFSET 0;
\echo '=== date / new'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE created_at >= '2026-06-01' AND created_at < '2026-07-01' ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0;
\echo '=== activity+date / old'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE activity = 'LOGIN' AND created_at >= '2026-06-01' AND created_at < '2026-07-01' ORDER BY created_at DESC LIMIT 20 OFFSET 0;
\echo '=== activity+date / new'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE activity = 'LOGIN' AND created_at >= '2026-06-01' AND created_at < '2026-07-01' ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0;
\echo '=== search / old'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE description ILIKE '%invoice%' ORDER BY created_at DESC LIMIT 20 OFFSET 0;
\echo '=== search / new'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE description ILIKE '%invoice%' ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0;
\echo '=== email / old'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE email ILIKE '%account-0010@%' ORDER BY created_at DESC LIMIT 20 OFFSET 0;
\echo '=== email / new'
EXPLAIN (ANALYZE, BUFFERS) SELECT id FROM logging_activities WHERE email ILIKE '%account-0010@%' ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0;
\echo '=== count none / old (unbounded)'
EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM (SELECT id FROM logging_activities) AS sub;
\echo '=== count none / new (bounded 10001)'
EXPLAIN (ANALYZE, BUFFERS) SELECT count(*) FROM (SELECT id FROM logging_activities ORDER BY id ASC LIMIT 10001 OFFSET 0) AS sub;
