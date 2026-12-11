package com.banking.transaction.entity;

/** What kind of money movement a transaction is. */
public enum TransactionType {
    /** Money into one account (target only). */
    DEPOSIT,
    /** Money out of one account (source only). */
    WITHDRAWAL,
    /** Money from a source account to a different target account. */
    TRANSFER
}
