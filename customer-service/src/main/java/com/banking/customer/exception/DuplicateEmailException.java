package com.banking.customer.exception;

public class DuplicateEmailException extends RuntimeException {

    public DuplicateEmailException() {
        super("A customer with this email already exists");
    }
}
