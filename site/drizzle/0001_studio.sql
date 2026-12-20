CREATE TABLE `studio_threads` (
	`user_id` text NOT NULL,
	`scope` text NOT NULL,
	`topic` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`user_id`, `scope`, `topic`)
);
--> statement-breakpoint
CREATE TABLE `wedding_members` (
	`wedding` text NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`wedding`, `user_id`),
	FOREIGN KEY (`wedding`) REFERENCES `weddings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `assigned_weddings` ON `wedding_members` (`user_id`,`wedding`);