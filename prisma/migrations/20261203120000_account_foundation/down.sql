-- Reverses 20261203120000_account_foundation. Run with `npm run migrate:down`.
--
-- IT REFUSES RATHER THAN DESTROYS, on two counts:
--
--   1. Someone is Premium right now. Dropping `premium_until` would silently take away
--      something a person may have paid for. Revoke it deliberately first
--      (`npm run cli -- user:premium --email=… --revoke`), then re-run.
--   2. `premium_grants` has rows. It is the only record of who was given Premium, when and
--      why -- the audit trail a payment dispute would need. Export or delete it yourself.
--
-- `password_reset_tokens` and `usage_counters` are dropped without asking: the first holds
-- links that expire within the hour, the second only this month's quota counts. Losing
-- them costs a user one more reset email or a few extra scans, never data.
--
-- Same guard mechanics as 20260914120000's down.sql.

SET @premium_now := (SELECT COUNT(*) FROM `users` WHERE `premium_until` > UTC_TIMESTAMP());
SET @guard := IF(@premium_now > 0,
    'SELECT 1 FROM `REFUSING_TO_ROLL_BACK__revoke_active_Premium_first`',
    'DO 1');
PREPARE guard_stmt FROM @guard;
EXECUTE guard_stmt;
DEALLOCATE PREPARE guard_stmt;

SET @grant_rows := (SELECT COUNT(*) FROM `premium_grants`);
SET @guard := IF(@grant_rows > 0,
    'SELECT 1 FROM `REFUSING_TO_ROLL_BACK__premium_grants_has_rows`',
    'DO 1');
PREPARE guard_stmt FROM @guard;
EXECUTE guard_stmt;
DEALLOCATE PREPARE guard_stmt;

DROP TABLE IF EXISTS `usage_counters`;
DROP TABLE IF EXISTS `password_reset_tokens`;
DROP TABLE IF EXISTS `premium_grants`;

ALTER TABLE `users` DROP COLUMN `premium_until`;
