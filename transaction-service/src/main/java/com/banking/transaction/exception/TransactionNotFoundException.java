package com.banking.transaction.exception;

/** Requested transaction id does not exist. HTTP 404. */
public class TransactionNotFoundException extends RuntimeException {

    public TransactionNotFoundException(Long id) {
        super("Transaction not found with id: " + id);
    }
}
