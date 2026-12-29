-- Account & Premium foundation (docs/prd/fondasi-akun-premium.md, milestone M1).
--
-- Additive: one nullable column on `users` and three new tables. Nothing existing is
-- rewritten, and no report figure can change -- the engines read none of these.
--
--   users.premium_until    Premium while in the future; the plan is derived from it (A.1)
--   premium_grants         append-only audit of every change to premium_until (A.1)
--   password_reset_tokens  one-time reset links, stored as SHA-256 only (B.2)
--   usage_counters         per-user, per-feature, per-month usage for quotas (D.2)

-- AlterTable
ALTER TABLE `users` ADD COLUMN `premium_until` DATETIME(0) NULL AFTER `display_name`;

-- CreateTable
CREATE TABLE `premium_grants` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `source` ENUM('MANUAL', 'PAYMENT') NOT NULL,
    `previous_until` DATETIME(0) NULL,
    `new_until` DATETIME(0) NULL,
    `note` VARCHAR(255) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_grant_user`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(0) NOT NULL,
    `used_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_reset_user`(`user_id`, `created_at`),
    UNIQUE INDEX `uq_reset_token_hash`(`token_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `usage_counters` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `feature` VARCHAR(40) NOT NULL,
    `period` CHAR(7) NOT NULL,
    `used` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `uq_usage`(`user_id`, `feature`, `period`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `premium_grants` ADD CONSTRAINT `fk_grant_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `fk_reset_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `usage_counters` ADD CONSTRAINT `fk_usage_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
