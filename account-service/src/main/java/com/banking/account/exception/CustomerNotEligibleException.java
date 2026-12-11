package com.banking.account.exception;

public class CustomerNotEligibleException extends BusinessRuleException {

    public CustomerNotEligibleException(String message) {
        super("CUSTOMER_NOT_ELIGIBLE", message);
    }
}
