-- Reverses 20261229120000_payment_notifications. Run with `npm run migrate:down`.
--
-- Transactions recorded from a notification stay: they are ordinary rows. What would be
-- lost is anything still waiting for review, which exists nowhere else, so the script
-- aborts while any does. Confirm or dismiss those first, then re-run.

SET @pending := (SELECT COUNT(*) FROM `payment_notifications` WHERE `status` = 'NEEDS_REVIEW');
SET @guard := IF(@pending > 0,
    'SELECT 1 FROM `REFUSING_TO_ROLL_BACK__review_pending_notifications_first`',
    'DO 1');
PREPARE guard_stmt FROM @guard;
EXECUTE guard_stmt;
DEALLOCATE PREPARE guard_stmt;

DROP TABLE IF EXISTS `payment_notifications`;
DROP TABLE IF EXISTS `device_tokens`;
