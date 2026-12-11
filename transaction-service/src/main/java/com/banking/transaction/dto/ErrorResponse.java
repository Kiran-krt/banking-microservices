package com.banking.transaction.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.Map;

/**
 * Same shape as the other services' errors, plus an optional business `code` and, when a recorded
 * transaction failed, its `transactionId` (so the client can open it).
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ErrorResponse(
        Instant timestamp,
        int status,
        String error,
        String code,
        String message,
        String path,
        String correlationId,
        Long transactionId,
        Map<String, String> fieldErrors
) {
}
