package com.banking.account.exception;

public class InsufficientFundsException extends BusinessRuleException {

    public InsufficientFundsException() {
        super("INSUFFICIENT_FUNDS", "Insufficient funds for this withdrawal");
    }
}
