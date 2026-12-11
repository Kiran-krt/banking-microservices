package com.banking.transaction.service;

import com.banking.transaction.client.AccountClient;
import com.banking.transaction.client.AccountSummary;
import com.banking.transaction.client.LedgerEntrySummary;
import com.banking.transaction.config.TransactionProperties;
import com.banking.transaction.dto.CashRequest;
import com.banking.transaction.dto.MonthlySummary;
import com.banking.transaction.dto.PageResponse;
import com.banking.transaction.dto.TransactionResponse;
import com.banking.transaction.dto.TransferRequest;
import com.banking.transaction.entity.Transaction;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.entity.TransactionType;
import com.banking.transaction.exception.BusinessRuleException;
import com.banking.transaction.exception.DownstreamServiceException;
import com.banking.transaction.exception.OutcomeUnknownException;
import com.banking.transaction.exception.TransactionFailedException;
import com.banking.transaction.exception.TransactionNotFoundException;
import com.banking.transaction.repository.TransactionRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Pattern;

import static com.banking.transaction.repository.TransactionSpecifications.hasStatus;
import static com.banking.transaction.repository.TransactionSpecifications.hasType;
import static com.banking.transaction.repository.TransactionSpecifications.involvesAccount;
import static com.banking.transaction.repository.TransactionSpecifications.involvesCustomer;

/**
 * Runs money movements against Account Service and records each one.
 *
 * Transfer = 2 steps (a small saga, no distributed transaction):
 *   1. debit the source account   - refused  -> FAILED (nothing changed)
 *   2. credit the target account  - refused  -> refund the source (step R) -> REVERSED
 *                                                refund also fails          -> NEEDS_REVIEW
 * Every ledger entry written in Account Service starts with a tag "[TXN <reference> D|C|R]".
 * If a call times out (outcome unknown), the account's recent ledger is searched for that tag:
 * found -> the step happened; not found / cannot check -> NEEDS_REVIEW (never guess and never pay twice).
 *
 * This class is deliberately NOT @Transactional: each save of the record is its own short DB transaction,
 * so no database connection is held while Account Service is being called.
 */
@Service
public class TransactionServiceImpl implements TransactionService {

    private static final Logger log = LoggerFactory.getLogger(TransactionServiceImpl.class);
    private static final Pattern IDEMPOTENCY_KEY = Pattern.compile("^[A-Za-z0-9-]{8,64}$");
    private static final String NEEDS_REVIEW = "TRANSACTION_NEEDS_REVIEW";
    private static final int MAX_SUMMARY_MONTHS = 24;

    private enum Step {
        DEBIT('D'), CREDIT('C'), REFUND('R');

        private final char tag;

        Step(char tag) {
            this.tag = tag;
        }
    }

    /**
     * The saved record of the transaction in progress. repository.save() returns a NEW managed copy
     * (with the increased @Version), so the saga must always continue with the copy returned by save().
     */
    private final class Tracked {
        private Transaction txn;

        private Tracked(Transaction txn) {
            this.txn = txn;
        }

        private Transaction get() {
            return txn;
        }

        private Transaction save() {
            txn = repository.save(txn);
            return txn;
        }
    }

    private final TransactionRepository repository;
    private final AccountClient accountClient;
    private final TransactionProperties properties;

    public TransactionServiceImpl(TransactionRepository repository, AccountClient accountClient,
                                  TransactionProperties properties) {
        this.repository = repository;
        this.accountClient = accountClient;
        this.properties = properties;
    }

    // ------------------------------------------------------------------ commands

    @Override
    public TransactionResult transfer(TransferRequest request, String idempotencyKey, String initiatedBy) {
        String key = normalizeKey(idempotencyKey);
        Optional<TransactionResult> replay = replay(key, TransactionType.TRANSFER,
                request.sourceAccountId(), request.targetAccountId(), request.amount());
        if (replay.isPresent()) {
            return replay.get();
        }
        if (request.sourceAccountId().equals(request.targetAccountId())) {
            throw new BusinessRuleException("SAME_ACCOUNT", "Source and target account must be different");
        }
        AccountSummary source = accountClient.getAccount(request.sourceAccountId());
        AccountSummary target = accountClient.getAccount(request.targetAccountId());
        if (!source.currency().equals(target.currency())) {
            throw new BusinessRuleException("CURRENCY_MISMATCH", "Both accounts must use the same currency");
        }

        Transaction txn = Transaction.create(TransactionType.TRANSFER, request.amount(), source.currency(),
                        clean(request.description()), key, initiatedBy)
                .withSource(source.id(), source.accountNumber(), source.customerId())
                .withTarget(target.id(), target.accountNumber(), target.customerId());
        Optional<TransactionResult> raced = saveNew(txn, key, request.sourceAccountId(), request.targetAccountId());
        if (raced.isPresent()) {
            return raced.get();
        }
        log.info("Transfer {} started: {} {} from account {} to account {}",
                txn.getReference(), txn.getAmount(), txn.getCurrency(), source.accountNumber(), target.accountNumber());
        Tracked rec = new Tracked(txn);

        LedgerEntrySummary debit = runFirstStep(rec, Step.DEBIT, source.id());
        rec.get().recordSourceEntry(debit.reference());
        rec.save();

        LedgerEntrySummary credit;
        try {
            credit = runStep(rec.get(), Step.CREDIT, target.id());
        } catch (BusinessRuleException | DownstreamServiceException e) {
            throw refundSource(rec, source, e);
        } catch (OutcomeUnknownException e) {
            throw review(rec, "The credit to account " + target.accountNumber() + " could not be confirmed. "
                    + "The debit from " + source.accountNumber() + " was applied.");
        }
        rec.get().recordTargetEntry(credit.reference());
        rec.get().complete();
        log.info("Transfer {} completed", txn.getReference());
        return new TransactionResult(TransactionResponse.from(rec.save()), false);
    }

    @Override
    public TransactionResult deposit(CashRequest request, String idempotencyKey, String initiatedBy) {
        String key = normalizeKey(idempotencyKey);
        Optional<TransactionResult> replay = replay(key, TransactionType.DEPOSIT, null, request.accountId(),
                request.amount());
        if (replay.isPresent()) {
            return replay.get();
        }
        AccountSummary account = accountClient.getAccount(request.accountId());
        Transaction txn = Transaction.create(TransactionType.DEPOSIT, request.amount(), account.currency(),
                        clean(request.description()), key, initiatedBy)
                .withTarget(account.id(), account.accountNumber(), account.customerId());
        Optional<TransactionResult> raced = saveNew(txn, key, null, request.accountId());
        if (raced.isPresent()) {
            return raced.get();
        }
        Tracked rec = new Tracked(txn);
        LedgerEntrySummary credit = runFirstStep(rec, Step.CREDIT, account.id());
        rec.get().recordTargetEntry(credit.reference());
        rec.get().complete();
        log.info("Deposit {} completed on account {}", txn.getReference(), account.accountNumber());
        return new TransactionResult(TransactionResponse.from(rec.save()), false);
    }

    @Override
    public TransactionResult withdraw(CashRequest request, String idempotencyKey, String initiatedBy) {
        String key = normalizeKey(idempotencyKey);
        Optional<TransactionResult> replay = replay(key, TransactionType.WITHDRAWAL, request.accountId(), null,
                request.amount());
        if (replay.isPresent()) {
            return replay.get();
        }
        AccountSummary account = accountClient.getAccount(request.accountId());
        Transaction txn = Transaction.create(TransactionType.WITHDRAWAL, request.amount(), account.currency(),
                        clean(request.description()), key, initiatedBy)
                .withSource(account.id(), account.accountNumber(), account.customerId());
        Optional<TransactionResult> raced = saveNew(txn, key, request.accountId(), null);
        if (raced.isPresent()) {
            return raced.get();
        }
        Tracked rec = new Tracked(txn);
        LedgerEntrySummary debit = runFirstStep(rec, Step.DEBIT, account.id());
        rec.get().recordSourceEntry(debit.reference());
        rec.get().complete();
        log.info("Withdrawal {} completed on account {}", txn.getReference(), account.accountNumber());
        return new TransactionResult(TransactionResponse.from(rec.save()), false);
    }

    // ------------------------------------------------------------------ queries

    @Override
    @Transactional(readOnly = true)
    public TransactionResponse getById(Long id) {
        return repository.findById(id)
                .map(TransactionResponse::from)
                .orElseThrow(() -> new TransactionNotFoundException(id));
    }

    @Override
    @Transactional(readOnly = true)
    public PageResponse<TransactionResponse> list(Long accountId, Long customerId, TransactionType type,
                                                  TransactionStatus status, Pageable pageable) {
        Specification<Transaction> spec = Specification.allOf(
                involvesAccount(accountId), involvesCustomer(customerId), hasType(type), hasStatus(status));
        return PageResponse.from(repository.findAll(spec, pageable).map(TransactionResponse::from));
    }

    @Override
    @Transactional(readOnly = true)
    public List<MonthlySummary> monthlySummary(int months) {
        int count = Math.clamp(months, 1, MAX_SUMMARY_MONTHS);
        ZoneId zone = properties.reportZone();
        YearMonth current = YearMonth.now(zone);
        YearMonth first = current.minusMonths(count - 1L);
        Instant from = first.atDay(1).atStartOfDay(zone).toInstant();

        Map<YearMonth, long[]> counts = new LinkedHashMap<>();
        Map<YearMonth, BigDecimal> totals = new LinkedHashMap<>();
        for (int i = 0; i < count; i++) {
            counts.put(first.plusMonths(i), new long[3]);
            totals.put(first.plusMonths(i), BigDecimal.ZERO);
        }
        for (Transaction t : repository.findByStatusAndCreatedAtGreaterThanEqual(TransactionStatus.COMPLETED, from)) {
            YearMonth month = YearMonth.from(t.getCreatedAt().atZone(zone));
            long[] c = counts.get(month);
            if (c == null) {
                continue; // created after "now" in another zone - ignore
            }
            c[t.getType().ordinal()]++;
            totals.merge(month, t.getAmount(), BigDecimal::add);
        }
        List<MonthlySummary> result = new ArrayList<>(count);
        counts.forEach((month, c) -> result.add(new MonthlySummary(month.toString(), c[0] + c[1] + c[2],
                totals.get(month), c[TransactionType.DEPOSIT.ordinal()],
                c[TransactionType.WITHDRAWAL.ordinal()], c[TransactionType.TRANSFER.ordinal()])));
        return result;
    }

    // ------------------------------------------------------------------ saga steps

    /** First money step: any refusal means nothing was changed, so the transaction is FAILED. */
    private LedgerEntrySummary runFirstStep(Tracked rec, Step step, long accountId) {
        try {
            return runStep(rec.get(), step, accountId);
        } catch (BusinessRuleException e) {
            rec.get().fail(e.getCode(), e.getMessage());
            Transaction saved = rec.save();
            log.info("Transaction {} failed: {}", saved.getReference(), e.getCode());
            throw new TransactionFailedException(HttpStatus.UNPROCESSABLE_ENTITY, e.getCode(), e.getMessage(), saved.getId());
        } catch (DownstreamServiceException e) {
            rec.get().fail("DEPENDENCY_UNAVAILABLE", e.getMessage());
            Transaction saved = rec.save();
            throw new TransactionFailedException(HttpStatus.SERVICE_UNAVAILABLE, "DEPENDENCY_UNAVAILABLE",
                    e.getMessage() + ". Nothing was changed, please try again later.", saved.getId());
        } catch (OutcomeUnknownException e) {
            throw review(rec, "Account Service did not confirm the " + step.name().toLowerCase()
                    + " and the account history could not prove it happened.");
        }
    }

    /** Calls Account Service; if the outcome is unknown, checks the ledger for the step's tag. */
    private LedgerEntrySummary runStep(Transaction txn, Step step, long accountId) {
        String tag = tag(txn, step);
        String description = txn.getDescription() == null ? tag : tag + " " + txn.getDescription();
        try {
            return step == Step.DEBIT
                    ? accountClient.withdraw(accountId, txn.getAmount(), description)
                    : accountClient.deposit(accountId, txn.getAmount(), description);
        } catch (OutcomeUnknownException e) {
            log.warn("Transaction {} step {} outcome unknown - checking ledger of account {}",
                    txn.getReference(), step, accountId);
            return accountClient.findEntryByTag(accountId, tag, properties.reconcileLookback())
                    .orElseThrow(() -> e);
        }
    }

    /** Credit failed for sure: give the money back to the source account. Returns the error to throw. */
    private TransactionFailedException refundSource(Tracked rec, AccountSummary source, RuntimeException creditError) {
        Transaction txn = rec.get();
        String code = creditError instanceof BusinessRuleException b ? b.getCode() : "DEPENDENCY_UNAVAILABLE";
        String reason = creditError.getMessage();
        log.warn("Transfer {} credit refused ({}), refunding source account {}", txn.getReference(), code,
                source.accountNumber());
        LedgerEntrySummary refund;
        try {
            refund = runStep(txn, Step.REFUND, source.id());
        } catch (RuntimeException refundError) {
            log.error("Transfer {} REFUND FAILED for account {} amount {} - manual review required",
                    txn.getReference(), source.accountNumber(), txn.getAmount());
            return review(rec, "The credit failed (" + reason + ") and the refund to account "
                    + source.accountNumber() + " also failed.");
        }
        txn.reverse(code, reason, refund.reference());
        rec.save();
        log.info("Transfer {} reversed: {}", txn.getReference(), code);
        return new TransactionFailedException(HttpStatus.UNPROCESSABLE_ENTITY, "TRANSFER_REVERSED",
                "Transfer failed: " + reason + ". The amount was returned to account " + source.accountNumber() + ".",
                txn.getId());
    }

    private TransactionFailedException review(Tracked rec, String reason) {
        rec.get().needsReview(NEEDS_REVIEW, reason);
        Transaction txn = rec.save();
        log.error("Transaction {} needs manual review: {}", txn.getReference(), reason);
        return new TransactionFailedException(HttpStatus.SERVICE_UNAVAILABLE, NEEDS_REVIEW,
                "The transaction could not be confirmed and was sent for review. Reference " + txn.getReference(),
                txn.getId());
    }

    // ------------------------------------------------------------------ helpers

    private static String tag(Transaction txn, Step step) {
        return "[TXN " + txn.getReference() + " " + step.tag + "]";
    }

    /** Same key + same request -> return the stored result; same key + different request -> 422. */
    private Optional<TransactionResult> replay(String key, TransactionType type, Long sourceId, Long targetId,
                                               BigDecimal amount) {
        if (key == null) {
            return Optional.empty();
        }
        return repository.findByIdempotencyKey(key).map(existing -> {
            boolean same = existing.getType() == type
                    && Objects.equals(existing.getSourceAccountId(), sourceId)
                    && Objects.equals(existing.getTargetAccountId(), targetId)
                    && existing.getAmount().compareTo(amount) == 0;
            if (!same) {
                throw new BusinessRuleException("IDEMPOTENCY_KEY_REUSED",
                        "This Idempotency-Key was already used for a different request");
            }
            log.info("Idempotent replay of transaction {}", existing.getReference());
            return new TransactionResult(TransactionResponse.from(existing), true);
        });
    }

    /** Inserts the PENDING record; if another request with the same key won the race, replays it. */
    private Optional<TransactionResult> saveNew(Transaction txn, String key, Long sourceId, Long targetId) {
        try {
            repository.saveAndFlush(txn);
            return Optional.empty();
        } catch (DataIntegrityViolationException e) {
            if (key == null) {
                throw e;
            }
            return replay(key, txn.getType(), sourceId, targetId, txn.getAmount());
        }
    }

    private static String normalizeKey(String key) {
        if (key == null || key.isBlank()) {
            return null;
        }
        String trimmed = key.trim();
        if (!IDEMPOTENCY_KEY.matcher(trimmed).matches()) {
            throw new BusinessRuleException("INVALID_IDEMPOTENCY_KEY",
                    "Idempotency-Key must be 8-64 characters: letters, digits and '-'");
        }
        return trimmed;
    }

    private static String clean(String description) {
        return description == null || description.isBlank() ? null : description.trim();
    }
}
