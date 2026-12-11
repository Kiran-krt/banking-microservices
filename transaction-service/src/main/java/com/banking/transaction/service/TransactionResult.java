package com.banking.transaction.service;

import com.banking.transaction.dto.TransactionResponse;

/** Result of a create call: `replayed` is true when the Idempotency-Key was already used (HTTP 200, not 201). */
public record TransactionResult(TransactionResponse transaction, boolean replayed) {
}
