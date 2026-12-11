package com.banking.transaction.entity;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** State rules of a transaction record. */
class TransactionTest {

    private static Transaction pending() {
        return Transaction.create(TransactionType.TRANSFER, BigDecimal.TEN, "INR", "x", null, "admin");
    }

    @Test
    void newTransactionIsPendingWithUniqueReference() {
        Transaction a = pending();
        Transaction b = pending();
        assertThat(a.getStatus()).isEqualTo(TransactionStatus.PENDING);
        assertThat(a.getStatus().isFinal()).isFalse();
        assertThat(a.getReference()).hasSize(36).isNotEqualTo(b.getReference());
    }

    @Test
    void finalStatesCannotChangeAgain() {
        Transaction t = pending();
        t.complete();
        assertThat(t.getStatus().isFinal()).isTrue();
        assertThat(t.getCompletedAt()).isNotNull();
        assertThatThrownBy(() -> t.fail("X", "y")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(t::complete).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void failureReasonIsCutTo255Characters() {
        Transaction t = pending();
        t.needsReview("TRANSACTION_NEEDS_REVIEW", "a".repeat(400));
        assertThat(t.getFailureReason()).hasSize(255);
        assertThat(t.getStatus()).isEqualTo(TransactionStatus.NEEDS_REVIEW);
    }

    @Test
    void reverseStoresRefundEntry() {
        Transaction t = pending();
        t.reverse("ACCOUNT_NOT_ACTIVE", "frozen", "refund-ref");
        assertThat(t.getStatus()).isEqualTo(TransactionStatus.REVERSED);
        assertThat(t.getReversalEntryReference()).isEqualTo("refund-ref");
        assertThat(t.getCompletedAt()).isNull();
    }
}
