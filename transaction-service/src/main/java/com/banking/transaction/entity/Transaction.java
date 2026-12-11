package com.banking.transaction.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One money movement (deposit, withdrawal or transfer) and its outcome.
 * Balances themselves live in Account Service; this record is the audit trail of what was requested,
 * which account-ledger entries it produced, and how it ended.
 */
@Entity
@Table(name = "transactions")
public class Transaction {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Public reference, also written into the Account Service ledger descriptions. */
    @Column(name = "reference", nullable = false, length = 36, updatable = false, unique = true)
    private String reference;

    @Column(name = "idempotency_key", length = 64, updatable = false, unique = true)
    private String idempotencyKey;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "type", nullable = false, length = 20, updatable = false)
    private TransactionType type;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "status", nullable = false, length = 20)
    private TransactionStatus status;

    @Column(name = "source_account_id", updatable = false)
    private Long sourceAccountId;

    @Column(name = "source_account_number", length = 20, updatable = false)
    private String sourceAccountNumber;

    @Column(name = "source_customer_id", updatable = false)
    private Long sourceCustomerId;

    @Column(name = "target_account_id", updatable = false)
    private Long targetAccountId;

    @Column(name = "target_account_number", length = 20, updatable = false)
    private String targetAccountNumber;

    @Column(name = "target_customer_id", updatable = false)
    private Long targetCustomerId;

    @Column(name = "amount", nullable = false, precision = 19, scale = 2, updatable = false)
    private BigDecimal amount;

    @Column(name = "currency", nullable = false, length = 3, updatable = false)
    private String currency;

    @Column(name = "description", length = 90, updatable = false)
    private String description;

    @Column(name = "failure_code", length = 50)
    private String failureCode;

    @Column(name = "failure_reason", length = 255)
    private String failureReason;

    @Column(name = "source_entry_reference", length = 36)
    private String sourceEntryReference;

    @Column(name = "target_entry_reference", length = 36)
    private String targetEntryReference;

    @Column(name = "reversal_entry_reference", length = 36)
    private String reversalEntryReference;

    @Column(name = "initiated_by", nullable = false, length = 100, updatable = false)
    private String initiatedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Version
    @Column(name = "version", nullable = false)
    private long version;

    protected Transaction() {
        // for JPA
    }

    private Transaction(TransactionType type, BigDecimal amount, String currency, String description,
                        String idempotencyKey, String initiatedBy) {
        this.reference = UUID.randomUUID().toString();
        this.type = type;
        this.status = TransactionStatus.PENDING;
        this.amount = amount;
        this.currency = currency;
        this.description = description;
        this.idempotencyKey = idempotencyKey;
        this.initiatedBy = initiatedBy;
    }

    public static Transaction create(TransactionType type, BigDecimal amount, String currency, String description,
                                     String idempotencyKey, String initiatedBy) {
        return new Transaction(type, amount, currency, description, idempotencyKey, initiatedBy);
    }

    public Transaction withSource(Long accountId, String accountNumber, Long customerId) {
        this.sourceAccountId = accountId;
        this.sourceAccountNumber = accountNumber;
        this.sourceCustomerId = customerId;
        return this;
    }

    public Transaction withTarget(Long accountId, String accountNumber, Long customerId) {
        this.targetAccountId = accountId;
        this.targetAccountNumber = accountNumber;
        this.targetCustomerId = customerId;
        return this;
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    // ---- state changes ----

    public void recordSourceEntry(String entryReference) {
        this.sourceEntryReference = entryReference;
    }

    public void recordTargetEntry(String entryReference) {
        this.targetEntryReference = entryReference;
    }

    public void complete() {
        requirePending();
        this.status = TransactionStatus.COMPLETED;
        this.completedAt = Instant.now();
    }

    public void fail(String code, String reason) {
        requirePending();
        this.status = TransactionStatus.FAILED;
        setFailure(code, reason);
    }

    public void reverse(String code, String reason, String reversalEntryReference) {
        requirePending();
        this.status = TransactionStatus.REVERSED;
        this.reversalEntryReference = reversalEntryReference;
        setFailure(code, reason);
    }

    public void needsReview(String code, String reason) {
        requirePending();
        this.status = TransactionStatus.NEEDS_REVIEW;
        setFailure(code, reason);
    }

    private void setFailure(String code, String reason) {
        this.failureCode = code;
        this.failureReason = reason == null ? null : reason.substring(0, Math.min(reason.length(), 255));
    }

    private void requirePending() {
        if (status != TransactionStatus.PENDING) {
            throw new IllegalStateException("Transaction " + reference + " is already " + status);
        }
    }

    // ---- getters ----

    public Long getId() { return id; }
    public String getReference() { return reference; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public TransactionType getType() { return type; }
    public TransactionStatus getStatus() { return status; }
    public Long getSourceAccountId() { return sourceAccountId; }
    public String getSourceAccountNumber() { return sourceAccountNumber; }
    public Long getSourceCustomerId() { return sourceCustomerId; }
    public Long getTargetAccountId() { return targetAccountId; }
    public String getTargetAccountNumber() { return targetAccountNumber; }
    public Long getTargetCustomerId() { return targetCustomerId; }
    public BigDecimal getAmount() { return amount; }
    public String getCurrency() { return currency; }
    public String getDescription() { return description; }
    public String getFailureCode() { return failureCode; }
    public String getFailureReason() { return failureReason; }
    public String getSourceEntryReference() { return sourceEntryReference; }
    public String getTargetEntryReference() { return targetEntryReference; }
    public String getReversalEntryReference() { return reversalEntryReference; }
    public String getInitiatedBy() { return initiatedBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getCompletedAt() { return completedAt; }
}
