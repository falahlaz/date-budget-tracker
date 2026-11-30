-- Reverses 20261130120000_income_kind. Run with `npm run migrate:down`.
--
-- IT REFUSES RATHER THAN DESTROYS. An INCOME row is money that came into a wallet, and the
-- older schema has no kind to hold it. Dropping those rows would silently change the
-- wallet's numbers, so the script aborts while any exist (soft-deleted ones included --
-- the enum shrink would fail on them halfway through). Same guard as 20260929120000.

SET @income_rows := (SELECT COUNT(*) FROM `transactions` WHERE `kind` = 'INCOME');
SET @guard := IF(@income_rows > 0,
    'SELECT 1 FROM `REFUSING_TO_ROLL_BACK__delete_INCOME_transactions_first`',
    'DO 1');
PREPARE guard_stmt FROM @guard;
EXECUTE guard_stmt;
DEALLOCATE PREPARE guard_stmt;

ALTER TABLE `transactions`
    MODIFY `kind` ENUM('SPEND', 'DEPOSIT', 'WITHDRAW', 'TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_OUT', 'LOAN_IN') NOT NULL DEFAULT 'SPEND';
