package com.banking.account.dto;

/**
 * The fields Account Service needs from Customer Service's CustomerResponse
 * (GET /api/v1/customers/{id}). Unknown fields are ignored.
 */
public record CustomerSummary(Long id, String firstName, String lastName, String status) {

    public boolean isActive() {
        return "ACTIVE".equals(status);
    }
}
