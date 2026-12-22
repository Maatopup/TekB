UPDATE providers SET config_json = json_set(COALESCE(config_json, '{}'), '$.authType', 'basic-token') WHERE adapter_key = 'tekbhub';
