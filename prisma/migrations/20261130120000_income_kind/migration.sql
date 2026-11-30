-- Income (pemasukan) for the date-budget wallet: money that comes back into it without a
-- source wallet or a loan -- cashback, change handed back, a gift.
--
-- Additive: one new transaction kind. It is one plain row, and the date engine treats it
-- exactly like a transfer in: it makes the week it lands in richer.

ALTER TABLE `transactions`
    MODIFY `kind` ENUM('SPEND', 'DEPOSIT', 'WITHDRAW', 'TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_OUT', 'LOAN_IN', 'INCOME') NOT NULL DEFAULT 'SPEND';
