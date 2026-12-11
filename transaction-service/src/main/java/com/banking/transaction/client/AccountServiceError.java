package com.banking.transaction.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** Account Service's error body (only the fields that are used). */
@JsonIgnoreProperties(ignoreUnknown = true)
record AccountServiceError(String code, String message) {
}
