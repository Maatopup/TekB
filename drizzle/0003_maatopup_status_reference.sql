UPDATE providers
   SET config_json = json_set(config_json, '$.statusEndpoint', '/api/transaction/status?reference={reference}')
 WHERE adapter_key = 'maatopup'
   AND json_extract(config_json, '$.statusEndpoint') = '/api/transaction/status';
