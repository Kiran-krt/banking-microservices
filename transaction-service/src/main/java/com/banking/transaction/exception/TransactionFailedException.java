package com.banking.transaction.exception;

import org.springframework.http.HttpStatus;

/**
 * A recorded transaction did not complete. The error response includes the transaction id so the client
 * can open the record (status FAILED, REVERSED or NEEDS_REVIEW).
 */
public class TransactionFailedException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final Long transactionId;

    public TransactionFailedException(HttpStatus status, String code, String message, Long transactionId) {
        super(message);
        this.status = status;
        this.code = code;
        this.transactionId = transactionId;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }

    public Long getTransactionId() {
        return transactionId;
    }
}
