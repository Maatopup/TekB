UPDATE providers
   SET config_json = json_remove(
         json_set(
           config_json,
           '$.baseUrl', 'https://maatopup.com',
           '$.endpoints.DATA', '/api/data',
           '$.endpoints.AIRTIME', '/api/airtime',
           '$.endpoints.ELECTRICITY', '/api/electricity',
           '$.endpoints.CABLE', '/api/cabletv',
           '$.endpoints.EXAM_PIN', '/api/exam',
           '$.verifyEndpoints.ELECTRICITY', '/api/electricity/verify',
           '$.verifyEndpoints.CABLE', '/api/cabletv/verify',
           '$.statusEndpoint', '/api/transaction/status',
           '$.testEndpoint', '/api/transaction/status'
         ),
         '$.endpoints.RECHARGE_PIN',
         '$.verifyEndpoint'
       )
 WHERE adapter_key = 'maatopup'
   AND (
     json_extract(config_json, '$.endpoints.DATA') = '/api/v1/data'
     OR json_extract(config_json, '$.endpoints.AIRTIME') = '/api/v1/airtime'
   );
