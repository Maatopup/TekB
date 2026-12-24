UPDATE providers -- QuicklySIM: standard Basic email/password auth and POST /api/user for the connection check.
   SET config_json = json_set(
         COALESCE(config_json, '{}'),
         '$.authType', 'basic',
         '$.endpoints.DATA', '/api/data',
         '$.endpoints.AIRTIME', '/api/topup',
         '$.testEndpoint', '/api/user',
         '$.testMethod', 'POST',
         '$.statusEndpoint', ''
       ),
       health_status = 'UNKNOWN',
       consecutive_failures = 0,
       last_error = NULL,
       last_checked_at = NULL
 WHERE adapter_key = 'quicklysim';--> statement-breakpoint

UPDATE providers -- Retire the in-process sandbox simulator; mappings remain only for data integrity.
   SET status = 'DISABLED',
       is_primary = 0,
       health_status = 'UNKNOWN',
       last_error = 'Sandbox simulator retired. Connect a live VTU provider.'
 WHERE adapter_key = 'mock';--> statement-breakpoint

UPDATE provider_services -- Sandbox services must never route real customer orders.
   SET enabled = 0
 WHERE provider_id IN (SELECT id FROM providers WHERE adapter_key = 'mock');
