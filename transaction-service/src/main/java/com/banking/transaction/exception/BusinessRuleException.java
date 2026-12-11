package com.banking.transaction.exception;

/**
 * A valid request that breaks a business rule (same account, insufficient funds, frozen account...). HTTP 422.
 * Codes coming from Account Service (e.g. INSUFFICIENT_FUNDS) are passed through unchanged.
 */
public class BusinessRuleException extends RuntimeException {

    private final String code;

    public BusinessRuleException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}
