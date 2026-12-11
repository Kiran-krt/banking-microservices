package com.banking.transaction.exception;

/** Account Service refused or could not be reached, and the request was definitely NOT applied. HTTP 503. */
public class DownstreamServiceException extends RuntimeException {

    public DownstreamServiceException(String message) {
        super(message);
    }
}
