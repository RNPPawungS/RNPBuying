CREATE TABLE `audit_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ref` text NOT NULL,
	`entity_type` text NOT NULL,
	`action` text NOT NULL,
	`details` text NOT NULL,
	`actor` text NOT NULL,
	`actor_role` text NOT NULL,
	`created_at` text NOT NULL
);
