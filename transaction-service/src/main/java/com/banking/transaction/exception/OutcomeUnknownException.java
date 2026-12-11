package com.banking.transaction.exception;

/**
 * A money call to Account Service timed out or failed in a way where it MAY have been applied
 * (e.g. read timeout, 5xx). The caller must check the account ledger before deciding what happened.
 */
public class OutcomeUnknownException extends RuntimeException {

    public OutcomeUnknownException(String message) {
        super(message);
    }
}
