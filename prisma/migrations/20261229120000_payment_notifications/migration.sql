-- Payment notifications from the phone, and the device tokens that let it post them.
--
-- Additive: two new tables, nothing existing changes. A recorded payment is an ordinary
-- row on `transactions`; these tables only say which notification it came from.

CREATE TABLE `device_tokens` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `last_used_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_devtoken_user`(`user_id`),
    UNIQUE INDEX `uq_devtoken_hash`(`token_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `payment_notifications` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER UNSIGNED NOT NULL,
    `source` ENUM('GOPAY', 'JAGO') NOT NULL,
    `title` VARCHAR(255) NOT NULL,
    `body` VARCHAR(2000) NOT NULL,
    `posted_at` DATETIME(3) NOT NULL,
    `status` ENUM('NEEDS_REVIEW', 'RECORDED', 'MERGED', 'IGNORED') NOT NULL,
    `reason` VARCHAR(40) NULL,
    `kind` ENUM('SPEND', 'INCOME', 'TOP_UP') NOT NULL,
    `amount` INTEGER NOT NULL,
    `merchant` VARCHAR(120) NULL,
    `payment_method` ENUM('CASH', 'QRIS', 'DEBIT', 'CREDIT', 'TRANSFER', 'EWALLET', 'OTHER') NULL,
    `merged_into_id` INTEGER UNSIGNED NULL,
    `transaction_id` INTEGER UNSIGNED NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_paynotif_status`(`user_id`, `status`, `posted_at`),
    INDEX `idx_paynotif_match`(`user_id`, `amount`, `posted_at`),
    INDEX `idx_paynotif_merged`(`merged_into_id`),
    INDEX `idx_paynotif_txn`(`transaction_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `device_tokens` ADD CONSTRAINT `fk_devtoken_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `payment_notifications` ADD CONSTRAINT `fk_paynotif_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `payment_notifications` ADD CONSTRAINT `fk_paynotif_merged` FOREIGN KEY (`merged_into_id`) REFERENCES `payment_notifications`(`id`) ON DELETE SET NULL ON UPDATE RESTRICT;

ALTER TABLE `payment_notifications` ADD CONSTRAINT `fk_paynotif_txn` FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

