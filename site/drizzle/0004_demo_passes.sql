CREATE TABLE `demo_passes` (
	`owner` text PRIMARY KEY NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `demo_expiry` ON `demo_passes` (`expires`);