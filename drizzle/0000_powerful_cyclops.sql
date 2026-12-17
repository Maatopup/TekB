CREATE TABLE `api_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`prefix` text NOT NULL,
	`key_hash` text NOT NULL,
	`scopes` text DEFAULT 'transactions:read,transactions:write' NOT NULL,
	`last_used_at` integer,
	`revoked_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_keys_hash_uq` ON `api_keys` (`key_hash`);--> statement-breakpoint
CREATE INDEX `api_keys_tenant_idx` ON `api_keys` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`actor_id` text,
	`action` text NOT NULL,
	`entity` text,
	`entity_id` text,
	`meta_json` text,
	`ip` text,
	`user_agent` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_logs_tenant_created_idx` ON `audit_logs` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_logs_actor_created_idx` ON `audit_logs` (`actor_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `billers` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`service` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`short_name` text,
	`logo_url` text,
	`provider_codes_json` text,
	`requires_validation` integer DEFAULT true NOT NULL,
	`meter_types_json` text,
	`config_json` text,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `billers_tenant_service_code_uq` ON `billers` (`tenant_id`,`service`,`code`);--> statement-breakpoint
CREATE INDEX `billers_tenant_service_active_idx` ON `billers` (`tenant_id`,`service`,`is_active`);--> statement-breakpoint
CREATE TABLE `commission_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`service` text,
	`rate_bps` integer DEFAULT 100 NOT NULL,
	`flat_amount` integer DEFAULT 0 NOT NULL,
	`min_transaction` integer DEFAULT 0 NOT NULL,
	`max_commission` integer,
	`hold_hours` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `commission_rules_tenant_service_idx` ON `commission_rules` (`tenant_id`,`service`,`is_active`);--> statement-breakpoint
CREATE TABLE `commissions` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`referrer_id` text NOT NULL,
	`referral_id` text,
	`transaction_id` text,
	`amount` integer DEFAULT 0 NOT NULL,
	`rate_bps` integer DEFAULT 0 NOT NULL,
	`kind` text DEFAULT 'REFERRAL' NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`available_at` integer,
	`credited_at` integer,
	`meta_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`referrer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`referral_id`) REFERENCES `referrals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `commissions_tx_referrer_kind_uq` ON `commissions` (`transaction_id`,`referrer_id`,`kind`);--> statement-breakpoint
CREATE INDEX `commissions_tenant_referrer_idx` ON `commissions` (`tenant_id`,`referrer_id`,`status`);--> statement-breakpoint
CREATE TABLE `cron_locks` (
	`key` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `device_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token` text NOT NULL,
	`platform` text DEFAULT 'ANDROID' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_used_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `device_tokens_token_uq` ON `device_tokens` (`token`);--> statement-breakpoint
CREATE INDEX `device_tokens_user_idx` ON `device_tokens` (`user_id`);--> statement-breakpoint
CREATE TABLE `kyc_submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`level` integer DEFAULT 1 NOT NULL,
	`id_type` text NOT NULL,
	`id_number_encrypted` text NOT NULL,
	`id_number_masked` text NOT NULL,
	`full_name` text,
	`date_of_birth` text,
	`document_url` text,
	`selfie_url` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`provider` text DEFAULT 'MANUAL' NOT NULL,
	`provider_reference` text,
	`review_note` text,
	`reviewed_by_id` text,
	`verified_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewed_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `kyc_tenant_status_idx` ON `kyc_submissions` (`tenant_id`,`status`);--> statement-breakpoint
CREATE INDEX `kyc_user_created_idx` ON `kyc_submissions` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`event` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`channel` text DEFAULT 'IN_APP' NOT NULL,
	`status` text DEFAULT 'QUEUED' NOT NULL,
	`sent_at` integer,
	`read_at` integer,
	`metadata_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notifications_tenant_user_created_idx` ON `notifications` (`tenant_id`,`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_user_read_idx` ON `notifications` (`user_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text,
	`reference` text NOT NULL,
	`provider` text DEFAULT 'PAYVESSEL' NOT NULL,
	`provider_ref` text,
	`method` text DEFAULT 'RESERVED_ACCOUNT' NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`fee` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`narration` text,
	`sender_name` text,
	`sender_bank` text,
	`account_number` text,
	`paid_at` integer,
	`raw_json` text,
	`wallet_reference` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payments_reference_uq` ON `payments` (`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `payments_wallet_reference_uq` ON `payments` (`wallet_reference`);--> statement-breakpoint
CREATE INDEX `payments_tenant_status_idx` ON `payments` (`tenant_id`,`status`);--> statement-breakpoint
CREATE INDEX `payments_user_created_idx` ON `payments` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `pin_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`product_id` text NOT NULL,
	`source` text DEFAULT 'MANUAL_UPLOAD' NOT NULL,
	`file_name` text,
	`quantity` integer NOT NULL,
	`unit_cost` integer DEFAULT 0 NOT NULL,
	`notes` text,
	`created_by_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `pin_products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `pin_batches_tenant_product_idx` ON `pin_batches` (`tenant_id`,`product_id`);--> statement-breakpoint
CREATE TABLE `pin_items` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`product_id` text NOT NULL,
	`batch_id` text,
	`serial` text NOT NULL,
	`pin_encrypted` text NOT NULL,
	`value` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'AVAILABLE' NOT NULL,
	`sold_to_id` text,
	`sold_transaction_id` text,
	`reserved_at` integer,
	`sold_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `pin_products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`batch_id`) REFERENCES `pin_batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sold_to_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pin_items_tenant_product_serial_uq` ON `pin_items` (`tenant_id`,`product_id`,`serial`);--> statement-breakpoint
CREATE INDEX `pin_items_stock_idx` ON `pin_items` (`tenant_id`,`product_id`,`status`);--> statement-breakpoint
CREATE TABLE `pin_products` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`service` text NOT NULL,
	`provider_kind` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`face_value` integer DEFAULT 0 NOT NULL,
	`price` integer DEFAULT 0 NOT NULL,
	`cost_price` integer DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'MANUAL' NOT NULL,
	`provider_id` text,
	`low_stock_threshold` integer DEFAULT 10 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pin_products_tenant_code_uq` ON `pin_products` (`tenant_id`,`code`);--> statement-breakpoint
CREATE INDEX `pin_products_tenant_service_idx` ON `pin_products` (`tenant_id`,`service`,`is_active`);--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`service` text DEFAULT 'DATA' NOT NULL,
	`network` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`size` text,
	`validity` text,
	`price` integer DEFAULT 0 NOT NULL,
	`cost_price` integer DEFAULT 0 NOT NULL,
	`provider_codes_json` text,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`metadata_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plans_tenant_service_code_uq` ON `plans` (`tenant_id`,`service`,`code`);--> statement-breakpoint
CREATE INDEX `plans_tenant_service_network_idx` ON `plans` (`tenant_id`,`service`,`network`,`is_active`);--> statement-breakpoint
CREATE TABLE `provider_health_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`success` integer NOT NULL,
	`latency_ms` integer DEFAULT 0 NOT NULL,
	`http_status` integer,
	`error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`provider_id`) REFERENCES `providers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `provider_health_provider_created_idx` ON `provider_health_logs` (`provider_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `provider_services` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`service` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`priority` integer DEFAULT 10 NOT NULL,
	`fallback_order` integer DEFAULT 0 NOT NULL,
	`config_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`provider_id`) REFERENCES `providers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `provider_services_uq` ON `provider_services` (`provider_id`,`service`);--> statement-breakpoint
CREATE INDEX `provider_services_route_idx` ON `provider_services` (`tenant_id`,`service`,`enabled`,`priority`);--> statement-breakpoint
CREATE TABLE `providers` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`adapter_key` text NOT NULL,
	`kind` text DEFAULT 'VTU' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`is_primary` integer DEFAULT false NOT NULL,
	`base_url` text,
	`credentials_encrypted` text,
	`config_json` text,
	`secrets_last_four` text,
	`health_status` text DEFAULT 'UNKNOWN' NOT NULL,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`success_count` integer DEFAULT 0 NOT NULL,
	`failure_count` integer DEFAULT 0 NOT NULL,
	`avg_latency_ms` integer DEFAULT 0 NOT NULL,
	`last_checked_at` integer,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `providers_tenant_slug_uq` ON `providers` (`tenant_id`,`slug`);--> statement-breakpoint
CREATE INDEX `providers_tenant_kind_status_idx` ON `providers` (`tenant_id`,`kind`,`status`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_uq` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_user_idx` ON `push_subscriptions` (`user_id`);--> statement-breakpoint
CREATE TABLE `rate_limit_buckets` (
	`key` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`count` integer DEFAULT 0 NOT NULL,
	`reset_at` integer NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `rate_limit_reset_idx` ON `rate_limit_buckets` (`reset_at`);--> statement-breakpoint
CREATE TABLE `referrals` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`referrer_id` text NOT NULL,
	`referee_id` text NOT NULL,
	`code` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`qualified_at` integer,
	`signup_ip` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`referrer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`referee_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `referrals_referee_uq` ON `referrals` (`referee_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `referrals_tenant_referrer_referee_uq` ON `referrals` (`tenant_id`,`referrer_id`,`referee_id`);--> statement-breakpoint
CREATE INDEX `referrals_tenant_referrer_idx` ON `referrals` (`tenant_id`,`referrer_id`,`status`);--> statement-breakpoint
CREATE TABLE `reserved_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`provider` text DEFAULT 'PAYVESSEL' NOT NULL,
	`bank_name` text NOT NULL,
	`bank_code` text NOT NULL,
	`account_number` text NOT NULL,
	`account_name` text NOT NULL,
	`account_type` text DEFAULT 'STATIC' NOT NULL,
	`tracking_reference` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`raw_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reserved_accounts_user_uq` ON `reserved_accounts` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `reserved_accounts_tracking_uq` ON `reserved_accounts` (`tracking_reference`);--> statement-breakpoint
CREATE INDEX `reserved_accounts_tenant_number_idx` ON `reserved_accounts` (`tenant_id`,`account_number`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`ip` text,
	`user_agent` text,
	`platform` text DEFAULT 'WEB' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_seen_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_uq` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user_expiry_idx` ON `sessions` (`user_id`,`expires_at`);--> statement-breakpoint
CREATE TABLE `storefront_items` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`category` text DEFAULT 'DATA' NOT NULL,
	`price` integer DEFAULT 0 NOT NULL,
	`compare_at_price` integer,
	`image_url` text,
	`badge` text,
	`plan_code` text,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `storefront_items_tenant_slug_uq` ON `storefront_items` (`tenant_id`,`slug`);--> statement-breakpoint
CREATE INDEX `storefront_items_tenant_active_idx` ON `storefront_items` (`tenant_id`,`is_active`);--> statement-breakpoint
CREATE TABLE `storefront_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`item_id` text NOT NULL,
	`transaction_id` text,
	`reference` text NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `storefront_items`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `storefront_orders_reference_uq` ON `storefront_orders` (`reference`);--> statement-breakpoint
CREATE INDEX `storefront_orders_tenant_created_idx` ON `storefront_orders` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `support_contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`label` text NOT NULL,
	`department` text DEFAULT 'SUPPORT' NOT NULL,
	`name` text NOT NULL,
	`whatsapp_number` text NOT NULL,
	`phone` text,
	`email` text,
	`availability` text,
	`is_primary` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `support_contacts_tenant_active_idx` ON `support_contacts` (`tenant_id`,`is_active`);--> statement-breakpoint
CREATE TABLE `tenants` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`legal_name` text,
	`domain` text,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`is_platform` integer DEFAULT false NOT NULL,
	`logo_url` text,
	`favicon_url` text,
	`primary_color` text DEFAULT '#0F766E' NOT NULL,
	`accent_color` text DEFAULT '#F59E0B' NOT NULL,
	`tagline` text,
	`description` text,
	`support_email` text,
	`support_phone` text,
	`whatsapp_number` text,
	`address` text,
	`currency` text DEFAULT 'NGN' NOT NULL,
	`timezone` text DEFAULT 'Africa/Lagos' NOT NULL,
	`api_mode` text DEFAULT 'SANDBOX' NOT NULL,
	`kyc_required_for_funding` integer DEFAULT true NOT NULL,
	`storefront_enabled` integer DEFAULT true NOT NULL,
	`referral_enabled` integer DEFAULT true NOT NULL,
	`whatsapp_enabled` integer DEFAULT false NOT NULL,
	`maintenance_mode` integer DEFAULT false NOT NULL,
	`settings_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenants_slug_uq` ON `tenants` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `tenants_domain_uq` ON `tenants` (`domain`);--> statement-breakpoint
CREATE TABLE `transaction_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`transaction_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`provider_ref` text,
	`status` text NOT NULL,
	`http_status` integer,
	`latency_ms` integer DEFAULT 0 NOT NULL,
	`request_json` text,
	`response_json` text,
	`error_code` text,
	`error_message` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`provider_id`) REFERENCES `providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tx_attempts_transaction_idx` ON `transaction_attempts` (`transaction_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `tx_attempts_provider_idx` ON `transaction_attempts` (`provider_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`reference` text NOT NULL,
	`idempotency_key` text,
	`service` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`cost_price` integer DEFAULT 0 NOT NULL,
	`provider_cost` integer DEFAULT 0 NOT NULL,
	`profit` integer DEFAULT 0 NOT NULL,
	`network` text,
	`recipient` text NOT NULL,
	`recipient_name` text,
	`meter_type` text,
	`plan_code` text,
	`plan_name` text,
	`biller_code` text,
	`provider_id` text,
	`provider_ref` text,
	`pin_product_id` text,
	`pin_item_id` text,
	`channel` text DEFAULT 'WEB' NOT NULL,
	`failure_reason` text,
	`meta_json` text,
	`attempts_count` integer DEFAULT 0 NOT NULL,
	`completed_at` integer,
	`refunded_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`provider_id`) REFERENCES `providers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_reference_uq` ON `transactions` (`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_idempotency_uq` ON `transactions` (`tenant_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `transactions_tenant_created_idx` ON `transactions` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `transactions_tenant_status_idx` ON `transactions` (`tenant_id`,`status`);--> statement-breakpoint
CREATE INDEX `transactions_user_created_idx` ON `transactions` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `transactions_provider_ref_idx` ON `transactions` (`provider_ref`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`email` text NOT NULL,
	`phone` text NOT NULL,
	`password_hash` text NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`role` text DEFAULT 'USER' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`email_verified_at` integer,
	`phone_verified_at` integer,
	`kyc_status` text DEFAULT 'UNVERIFIED' NOT NULL,
	`kyc_level` integer DEFAULT 0 NOT NULL,
	`referral_code` text NOT NULL,
	`referred_by_id` text,
	`avatar_url` text,
	`transaction_pin_hash` text,
	`notify_email` integer DEFAULT true NOT NULL,
	`notify_sms` integer DEFAULT false NOT NULL,
	`notify_push` integer DEFAULT true NOT NULL,
	`notify_whatsapp` integer DEFAULT false NOT NULL,
	`last_login_at` integer,
	`failed_login_count` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`referred_by_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_tenant_email_uq` ON `users` (`tenant_id`,`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_tenant_phone_uq` ON `users` (`tenant_id`,`phone`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_referral_code_uq` ON `users` (`referral_code`);--> statement-breakpoint
CREATE INDEX `users_tenant_created_idx` ON `users` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `users_tenant_kyc_idx` ON `users` (`tenant_id`,`kyc_status`);--> statement-breakpoint
CREATE TABLE `wallet_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`wallet_id` text NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`source` text NOT NULL,
	`amount` integer DEFAULT 0 NOT NULL,
	`balance_before` integer DEFAULT 0 NOT NULL,
	`balance_after` integer DEFAULT 0 NOT NULL,
	`reference` text NOT NULL,
	`description` text NOT NULL,
	`status` text DEFAULT 'POSTED' NOT NULL,
	`payment_id` text,
	`transaction_id` text,
	`metadata_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`wallet_id`) REFERENCES `wallets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wallet_ledger_reference_uq` ON `wallet_ledger` (`reference`);--> statement-breakpoint
CREATE INDEX `wallet_ledger_tenant_created_idx` ON `wallet_ledger` (`tenant_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `wallet_ledger_wallet_created_idx` ON `wallet_ledger` (`wallet_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `wallet_ledger_user_created_idx` ON `wallet_ledger` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `wallets` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`balance` integer DEFAULT 0 NOT NULL,
	`ledger_balance` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'NGN' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wallets_user_uq` ON `wallets` (`user_id`);--> statement-breakpoint
CREATE INDEX `wallets_tenant_idx` ON `wallets` (`tenant_id`);--> statement-breakpoint
CREATE TABLE `webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text,
	`provider` text NOT NULL,
	`event_type` text,
	`external_id` text NOT NULL,
	`signature_valid` integer DEFAULT false NOT NULL,
	`payload_json` text,
	`status` text DEFAULT 'RECEIVED' NOT NULL,
	`error` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`processed_at` integer,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `webhook_events_uq` ON `webhook_events` (`provider`,`external_id`);--> statement-breakpoint
CREATE INDEX `webhook_events_tenant_idx` ON `webhook_events` (`tenant_id`,`provider`,`created_at`);--> statement-breakpoint
CREATE TABLE `whatsapp_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`wa_id` text NOT NULL,
	`direction` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'RECEIVED' NOT NULL,
	`message_id` text,
	`payload_json` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `whatsapp_messages_tenant_wa_idx` ON `whatsapp_messages` (`tenant_id`,`wa_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `whatsapp_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`wa_id` text NOT NULL,
	`user_id` text,
	`state` text DEFAULT 'NEW' NOT NULL,
	`context_json` text,
	`last_message_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `whatsapp_sessions_wa_uq` ON `whatsapp_sessions` (`tenant_id`,`wa_id`);--> statement-breakpoint
CREATE INDEX `whatsapp_sessions_tenant_last_idx` ON `whatsapp_sessions` (`tenant_id`,`last_message_at`);