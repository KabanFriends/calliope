CREATE TABLE `dictionary_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`guild_id` text NOT NULL,
	`surface` text NOT NULL,
	`reading` text NOT NULL,
	`position` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dictionary_guild_surface` ON `dictionary_entries` (`guild_id`,`surface`);--> statement-breakpoint
CREATE TABLE `guild_settings` (
	`guild_id` text PRIMARY KEY NOT NULL,
	`language` text DEFAULT 'ja' NOT NULL,
	`read_username` integer DEFAULT false NOT NULL,
	`announce_voice_state` integer DEFAULT true NOT NULL,
	`max_length` integer DEFAULT 100 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_voices` (
	`user_id` text PRIMARY KEY NOT NULL,
	`voice` text NOT NULL
);
