package com.banking.account.exception;

/** Customer Service (or another dependency) is unreachable or misbehaving. HTTP 503. */
public class DownstreamServiceException extends RuntimeException {

    public DownstreamServiceException(String message) {
        super(message);
    }
}
