UPDATE providers -- Maatopup only accepts POST on its status endpoint; the old GET test returned "Only POST method is allowed".
   SET config_json = json_set(
         COALESCE(config_json, '{}'),
         '$.testMethod', 'POST',
         '$.statusMethod', 'POST',
         '$.statusEndpoint', '/api/transaction/status'
       )
 WHERE adapter_key = 'maatopup';--> statement-breakpoint

UPDATE providers -- QuicklySIM's API is mounted at /api (not /api/v1); keep Basic as a fallback when no dashboard JWT token is saved.
   SET config_json = json_set(
         COALESCE(config_json, '{}'),
         '$.authType', 'auto',
         '$.endpoints.DATA', '/api/data',
         '$.endpoints.AIRTIME', '/api/topup',
         '$.testEndpoint', '/api/user',
         '$.testMethod', 'GET',
         '$.statusEndpoint', ''
       ),
       health_status = 'UNKNOWN',
       consecutive_failures = 0,
       last_error = NULL,
       last_checked_at = NULL
 WHERE adapter_key = 'quicklysim';--> statement-breakpoint

UPDATE providers -- Clear the old red Maatopup error after applying the corrected test method.
   SET health_status = 'UNKNOWN',
       consecutive_failures = 0,
       last_error = NULL,
       last_checked_at = NULL
 WHERE adapter_key = 'maatopup';
