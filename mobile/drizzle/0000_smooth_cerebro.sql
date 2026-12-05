CREATE TABLE `ai_inferences` (
	`id` text PRIMARY KEY NOT NULL,
	`media_id` text NOT NULL,
	`model_version` text NOT NULL,
	`labels_json` text DEFAULT '[]' NOT NULL,
	`suggested_category_id` text,
	`suggested_category_confidence` real,
	`extracted_amounts_json` text DEFAULT '[]' NOT NULL,
	`confidence` real NOT NULL,
	`latency_ms` integer NOT NULL,
	`source` text DEFAULT 'on_device' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`sync_state` text DEFAULT 'synced' NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`household_id` text,
	`period` text DEFAULT 'monthly' NOT NULL,
	`amount_limit` text NOT NULL,
	`alert_thresholds` text DEFAULT '0.8,1.0,1.2' NOT NULL,
	`alert_sent_at_80` integer DEFAULT false NOT NULL,
	`alert_sent_at_100` integer DEFAULT false NOT NULL,
	`alert_sent_at_120` integer DEFAULT false NOT NULL,
	`period_start` integer NOT NULL,
	`period_end` integer NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`sync_state` text DEFAULT 'synced' NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_budget_cat_hh` ON `budgets` (`category_id`,`household_id`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`icon` text NOT NULL,
	`color_value` integer NOT NULL,
	`is_system` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`sync_state` text DEFAULT 'synced' NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE TABLE `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL,
	`body` text NOT NULL,
	`blocks_json` text DEFAULT '[]' NOT NULL,
	`suggestions_json` text DEFAULT '[]' NOT NULL,
	`is_local` integer DEFAULT true NOT NULL,
	`is_feedback` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `household_members` (
	`household_id` text NOT NULL,
	`household_name` text DEFAULT '' NOT NULL,
	`user_id` text NOT NULL,
	`role` text DEFAULT 'member' NOT NULL,
	`display_name` text,
	`joined_at` integer NOT NULL,
	PRIMARY KEY(`household_id`, `user_id`)
);
--> statement-breakpoint
CREATE TABLE `receipt_extractions` (
	`transaction_id` text PRIMARY KEY NOT NULL,
	`merchant` text,
	`merchant_confidence` real,
	`merchant_user_edited` integer DEFAULT false NOT NULL,
	`transaction_date` integer,
	`date_confidence` real,
	`total` text,
	`total_confidence` real,
	`subtotal` text,
	`tax` text,
	`payment_method` text,
	`overall_confidence` real NOT NULL,
	`raw_text` text,
	`requires_review` integer DEFAULT false NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`sync_state` text DEFAULT 'synced' NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE TABLE `receipt_line_items` (
	`id` text PRIMARY KEY NOT NULL,
	`transaction_id` text NOT NULL,
	`name` text NOT NULL,
	`quantity` real,
	`unit_price` text,
	`total` text NOT NULL,
	`category_suggestion` text,
	`confidence` real DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`sync_state` text DEFAULT 'synced' NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_line_items_tx` ON `receipt_line_items` (`transaction_id`);--> statement-breakpoint
CREATE TABLE `recurring_execution_runs` (
	`rule_id` text NOT NULL,
	`scheduled_occurrence` integer NOT NULL,
	`transaction_id` text NOT NULL,
	`executed_at` integer NOT NULL,
	PRIMARY KEY(`rule_id`, `scheduled_occurrence`)
);
--> statement-breakpoint
CREATE TABLE `recurring_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`amount` text NOT NULL,
	`type` text NOT NULL,
	`currency` text DEFAULT 'VND' NOT NULL,
	`category_id` text NOT NULL,
	`merchant` text,
	`note` text,
	`frequency` text NOT NULL,
	`day_of_month` integer,
	`day_of_week` integer,
	`start_date` integer NOT NULL,
	`end_date` integer,
	`next_run_at` integer NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_metadata` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`operation` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`base_revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`last_error` text
);
--> statement-breakpoint
CREATE INDEX `idx_outbox_created` ON `sync_outbox` (`created_at`);--> statement-breakpoint
CREATE TABLE `transaction_medias` (
	`id` text PRIMARY KEY NOT NULL,
	`transaction_id` text NOT NULL,
	`type` text NOT NULL,
	`original_path` text,
	`compressed_path` text NOT NULL,
	`thumbnail_path` text NOT NULL,
	`hash` text NOT NULL,
	`width` integer,
	`height` integer,
	`file_size_bytes` integer,
	`captured_at` integer,
	`revision` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`sync_state` text DEFAULT 'synced' NOT NULL,
	`last_synced_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_media_tx` ON `transaction_medias` (`transaction_id`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`amount` text NOT NULL,
	`currency` text DEFAULT 'VND' NOT NULL,
	`category_id` text NOT NULL,
	`merchant` text,
	`occurred_at` integer NOT NULL,
	`note` text,
	`payment_method` text,
	`source` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	`sync_state` text DEFAULT 'synced' NOT NULL,
	`last_synced_at` integer,
	`is_shared` integer DEFAULT false NOT NULL,
	`household_id` text,
	`created_by_user_id` text,
	`created_by_name` text
);
--> statement-breakpoint
CREATE INDEX `idx_tx_occurred_at` ON `transactions` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_tx_category_occurred` ON `transactions` (`category_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_tx_deleted_sync` ON `transactions` (`deleted_at`,`sync_state`);--> statement-breakpoint
CREATE INDEX `idx_tx_household` ON `transactions` (`household_id`,`is_shared`);