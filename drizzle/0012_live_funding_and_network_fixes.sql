-- QuicklySIM: the dashboard account email/password are sent as standard Basic
-- auth and the /api/user check must be POSTed. GET returned a misleading
-- 403 "Invalid authorization format" even with valid credentials.
UPDATE providers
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

-- Retire the in-process sandbox simulator. Existing mappings are kept for
-- referential integrity, but the provider and its services stop routing.
UPDATE providers
   SET status = 'DISABLED',
       health_status = 'UNKNOWN',
       last_error = 'Sandbox simulator retired. Connect a live VTU provider.'
 WHERE adapter_key = 'mock';--> statement-breakpoint

UPDATE provider_services
   SET enabled = 0
 WHERE provider_id IN (SELECT id FROM providers WHERE adapter_key = 'mock');
