UPDATE providers SET config_json = json_patch(COALESCE(config_json, '{}'), '{"requireNetworkCodes":true}') WHERE adapter_key = 'maatopup';
