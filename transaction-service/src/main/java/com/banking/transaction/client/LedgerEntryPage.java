package com.banking.transaction.client;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/** Account Service's PageResponse of ledger entries. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record LedgerEntryPage(List<LedgerEntrySummary> content) {
}
