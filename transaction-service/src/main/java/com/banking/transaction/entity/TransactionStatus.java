package com.banking.transaction.entity;

/**
 * Life cycle of a transaction.
 * <pre>
 * PENDING -> COMPLETED      all steps succeeded
 * PENDING -> FAILED         the first step was refused (nothing changed in any account)
 * PENDING -> REVERSED       transfer: debit succeeded, credit failed, debit was refunded
 * PENDING -> NEEDS_REVIEW   the outcome of a step is unknown or the refund failed - an operator must check
 * </pre>
 */
public enum TransactionStatus {
    PENDING,
    COMPLETED,
    FAILED,
    REVERSED,
    NEEDS_REVIEW;

    public boolean isFinal() {
        return this != PENDING;
    }
}
