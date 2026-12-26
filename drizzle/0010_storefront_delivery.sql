ALTER TABLE `users` ADD COLUMN `shipping_name` text;--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `shipping_phone` text;--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `shipping_street` text;--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `shipping_city` text;--> statement-breakpoint
ALTER TABLE `users` ADD COLUMN `shipping_state` text;--> statement-breakpoint
CREATE TABLE `storefront_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `storefront_categories_tenant_slug_uq` ON `storefront_categories` (`tenant_id`,`slug`);--> statement-breakpoint
CREATE INDEX `storefront_categories_tenant_active_idx` ON `storefront_categories` (`tenant_id`,`is_active`);--> statement-breakpoint
ALTER TABLE `storefront_items` ADD COLUMN `requires_shipping` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `storefront_items` ADD COLUMN `variations_json` text;--> statement-breakpoint
ALTER TABLE `storefront_orders` ADD COLUMN `shipping_json` text;--> statement-breakpoint
ALTER TABLE `storefront_orders` ADD COLUMN `variation_json` text;--> statement-breakpoint
ALTER TABLE `storefront_orders` ADD COLUMN `idempotency_key` text;--> statement-breakpoint
ALTER TABLE `storefront_orders` ADD COLUMN `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `storefront_orders` SET `updated_at` = `created_at` WHERE `updated_at` = 0;--> statement-breakpoint
CREATE UNIQUE INDEX `storefront_orders_tenant_idempotency_uq` ON `storefront_orders` (`tenant_id`,`idempotency_key`);--> statement-breakpoint
INSERT INTO `storefront_categories` (`id`, `tenant_id`, `name`, `slug`, `sort_order`, `is_active`, `created_at`, `updated_at`)
SELECT lower(hex(randomblob(12))), `tenants`.`id`, 'DATA', 'data', 10, 1, (unixepoch() * 1000), (unixepoch() * 1000)
FROM `tenants`
WHERE NOT EXISTS (
	SELECT 1 FROM `storefront_categories` c WHERE c.`tenant_id` = `tenants`.`id` AND c.`slug` = 'data'
);--> statement-breakpoint
INSERT INTO `storefront_categories` (`id`, `tenant_id`, `name`, `slug`, `sort_order`, `is_active`, `created_at`, `updated_at`)
SELECT lower(hex(randomblob(12))), `tenants`.`id`, 'CABLE', 'cable', 20, 1, (unixepoch() * 1000), (unixepoch() * 1000)
FROM `tenants`
WHERE NOT EXISTS (
	SELECT 1 FROM `storefront_categories` c WHERE c.`tenant_id` = `tenants`.`id` AND c.`slug` = 'cable'
);
