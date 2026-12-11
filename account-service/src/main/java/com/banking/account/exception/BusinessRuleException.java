package com.banking.account.exception;

/** A valid request that breaks a business rule (frozen/closed account, insufficient funds...). HTTP 422. */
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
