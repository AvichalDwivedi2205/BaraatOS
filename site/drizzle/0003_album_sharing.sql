CREATE TABLE `album_sharing` (
	`wedding` text PRIMARY KEY NOT NULL,
	`instant` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`wedding`) REFERENCES `weddings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `album_photos` ADD `instant` integer DEFAULT 0 NOT NULL;