CREATE TABLE `album_couple` (
	`wedding` text PRIMARY KEY NOT NULL,
	`bride` text NOT NULL,
	`groom` text NOT NULL,
	FOREIGN KEY (`wedding`) REFERENCES `weddings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `album_images` (
	`wedding` text NOT NULL,
	`photo` text NOT NULL,
	`variant` text NOT NULL,
	`data` blob NOT NULL,
	PRIMARY KEY(`wedding`, `photo`, `variant`),
	FOREIGN KEY (`wedding`,`photo`) REFERENCES `album_photos`(`wedding`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `album_marks` (
	`wedding` text NOT NULL,
	`photo` text NOT NULL,
	`actor` text NOT NULL,
	`liked` integer DEFAULT 0 NOT NULL,
	`tag` text,
	PRIMARY KEY(`wedding`, `photo`, `actor`),
	FOREIGN KEY (`wedding`,`photo`) REFERENCES `album_photos`(`wedding`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `album_photos` (
	`wedding` text NOT NULL,
	`id` text NOT NULL,
	`owner` text NOT NULL,
	`event` text NOT NULL,
	`caption` text NOT NULL,
	`bride` integer NOT NULL,
	`groom` integer NOT NULL,
	`created` integer NOT NULL,
	`status` text NOT NULL,
	`storage` text NOT NULL,
	`cover` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`wedding`, `id`),
	FOREIGN KEY (`wedding`) REFERENCES `weddings`(`id`) ON UPDATE no action ON DELETE cascade
);
