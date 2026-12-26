UPDATE providers -- TekB Hub publishes a two-step login: POST /api/user with Basic username:password, then Authorization: Token {AccessToken}.
   SET config_json = json_patch(
         COALESCE(config_json, '{}'),
         '{"authType":"session-token","tokenEndpoint":"/api/user","tokenMethod":"POST","tokenAuthPrefix":"Basic","tokenHeaderPrefix":"Token","tokenField":"AccessToken","tokenTtlSeconds":1500,"testEndpoint":"/api/user","testMethod":"POST","planIdAsNumber":true,"endpoints":{"DATA":"/api/data","AIRTIME":"/api/topup"},"mappings":{"requestByService":{"DATA":{"phone":"phone","plan":"data_plan","reference":"request-id"},"AIRTIME":{"network":"network","phone":"phone","amount":"amount","reference":"request-id"}}}}'
       ),
       health_status = 'UNKNOWN',
       consecutive_failures = 0,
       last_error = NULL,
       last_checked_at = NULL
 WHERE adapter_key = 'tekbhub'
   AND (json_extract(config_json, '$.authType') IS NULL
        OR json_extract(config_json, '$.authType') IN ('basic', 'basic-token', 'auto'));--> statement-breakpoint

UPDATE providers -- QuicklySIM uses the same Basic-to-AccessToken exchange; Basic on /api/data was rejected as "Invalid authorization format".
   SET config_json = json_patch(
         COALESCE(config_json, '{}'),
         '{"authType":"session-token","tokenEndpoint":"/api/user","tokenMethod":"POST","tokenAuthPrefix":"Basic","tokenHeaderPrefix":"Token","tokenField":"AccessToken","tokenTtlSeconds":1500,"testEndpoint":"/api/user","testMethod":"POST","planIdAsNumber":true,"endpoints":{"DATA":"/api/data","AIRTIME":"/api/topup"},"mappings":{"requestByService":{"DATA":{"phone":"phone","plan":"data_plan","reference":"request-id"},"AIRTIME":{"network":"network","phone":"phone","amount":"amount","reference":"request-id"}}}}'
       ),
       health_status = 'UNKNOWN',
       consecutive_failures = 0,
       last_error = NULL,
       last_checked_at = NULL
 WHERE adapter_key = 'quicklysim'
   AND (json_extract(config_json, '$.authType') IS NULL
        OR json_extract(config_json, '$.authType') IN ('basic', 'basic-token', 'auto'));
