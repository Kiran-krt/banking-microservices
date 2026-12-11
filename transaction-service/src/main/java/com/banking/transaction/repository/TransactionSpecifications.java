package com.banking.transaction.repository;

import com.banking.transaction.entity.Transaction;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.entity.TransactionType;
import org.springframework.data.jpa.domain.Specification;

/** Optional list filters, combined with AND. Each returns null (= no filter) when its value is null. */
public final class TransactionSpecifications {

    private TransactionSpecifications() {
    }

    /** The account is the source OR the target of the transaction. */
    public static Specification<Transaction> involvesAccount(Long accountId) {
        return accountId == null ? null : (root, query, cb) -> cb.or(
                cb.equal(root.get("sourceAccountId"), accountId),
                cb.equal(root.get("targetAccountId"), accountId));
    }

    /** The customer owns the source OR the target account. */
    public static Specification<Transaction> involvesCustomer(Long customerId) {
        return customerId == null ? null : (root, query, cb) -> cb.or(
                cb.equal(root.get("sourceCustomerId"), customerId),
                cb.equal(root.get("targetCustomerId"), customerId));
    }

    public static Specification<Transaction> hasType(TransactionType type) {
        return type == null ? null : (root, query, cb) -> cb.equal(root.get("type"), type);
    }

    public static Specification<Transaction> hasStatus(TransactionStatus status) {
        return status == null ? null : (root, query, cb) -> cb.equal(root.get("status"), status);
    }
}
