package com.banking.transaction.service;

import com.banking.transaction.client.AccountClient;
import com.banking.transaction.client.AccountSummary;
import com.banking.transaction.client.LedgerEntrySummary;
import com.banking.transaction.config.TransactionProperties;
import com.banking.transaction.dto.CashRequest;
import com.banking.transaction.dto.MonthlySummary;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.http.HttpStatus;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Business logic of the transfer saga, deposits, withdrawals, idempotency and the monthly summary. */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class TransactionServiceImplTest {

    private static final BigDecimal AMOUNT = new BigDecimal("250.00");

    @Mock
    private TransactionRepository repository;
    @Mock
    private AccountClient accountClient;

    private TransactionServiceImpl service;

    private final AccountSummary source = new AccountSummary(1L, "100000000001", 10L, "SAVINGS", "INR",
            new BigDecimal("1000.00"), "ACTIVE");
    private final AccountSummary target = new AccountSummary(2L, "100000000002", 20L, "CURRENT", "INR",
            BigDecimal.ZERO, "ACTIVE");

    @BeforeEach
    void setUp() {
        service = new TransactionServiceImpl(repository, accountClient,
                new TransactionProperties(ZoneId.of("Asia/Kolkata"), 50));
        when(repository.save(any(Transaction.class))).thenAnswer(inv -> inv.getArgument(0));
        when(repository.saveAndFlush(any(Transaction.class))).thenAnswer(inv -> {
            Transaction t = inv.getArgument(0);
            ReflectionTestUtils.setField(t, "id", 99L);
            return t;
        });
        when(repository.findByIdempotencyKey(anyString())).thenReturn(Optional.empty());
        when(accountClient.getAccount(1L)).thenReturn(source);
        when(accountClient.getAccount(2L)).thenReturn(target);
    }

    private static LedgerEntrySummary entry(String ref, String type) {
        return new LedgerEntrySummary(5L, ref, 1L, type, AMOUNT, BigDecimal.TEN, "x");
    }

    private TransferRequest transfer() {
        return new TransferRequest(1L, 2L, AMOUNT, "  Rent December ");
    }

    private Transaction lastSaved() {
        ArgumentCaptor<Transaction> captor = ArgumentCaptor.forClass(Transaction.class);
        verify(repository, org.mockito.Mockito.atLeastOnce()).save(captor.capture());
        return captor.getValue();
    }

    @Test
    void transfer_debitsSourceCreditsTargetAndCompletes() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString())).thenReturn(entry("debit-ref", "DEBIT"));
        when(accountClient.deposit(eq(2L), eq(AMOUNT), anyString())).thenReturn(entry("credit-ref", "CREDIT"));

        TransactionResult result = service.transfer(transfer(), "key-12345678", "admin");

        assertThat(result.replayed()).isFalse();
        assertThat(result.transaction().status()).isEqualTo(TransactionStatus.COMPLETED);
        assertThat(result.transaction().description()).isEqualTo("Rent December");
        assertThat(result.transaction().sourceCustomerId()).isEqualTo(10L);
        assertThat(result.transaction().targetAccountNumber()).isEqualTo("100000000002");
        assertThat(result.transaction().initiatedBy()).isEqualTo("admin");
        assertThat(result.transaction().completedAt()).isNotNull();
        Transaction saved = lastSaved();
        assertThat(saved.getSourceEntryReference()).isEqualTo("debit-ref");
        assertThat(saved.getTargetEntryReference()).isEqualTo("credit-ref");
        String ref = saved.getReference();
        verify(accountClient).withdraw(1L, AMOUNT, "[TXN " + ref + " D] Rent December");
        verify(accountClient).deposit(2L, AMOUNT, "[TXN " + ref + " C] Rent December");
    }

    @Test
    void transfer_toSameAccount_isRejectedBeforeAnyCall() {
        assertThatThrownBy(() -> service.transfer(new TransferRequest(1L, 1L, AMOUNT, null), null, "admin"))
                .isInstanceOf(BusinessRuleException.class)
                .hasFieldOrPropertyWithValue("code", "SAME_ACCOUNT");
        verify(accountClient, never()).getAccount(anyLong());
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void transfer_withDifferentCurrencies_isRejected() {
        when(accountClient.getAccount(2L)).thenReturn(new AccountSummary(2L, "100000000002", 20L, "SAVINGS", "USD",
                BigDecimal.ZERO, "ACTIVE"));
        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .isInstanceOf(BusinessRuleException.class)
                .hasFieldOrPropertyWithValue("code", "CURRENCY_MISMATCH");
    }

    @Test
    void transfer_unknownAccount_isRejectedWithoutRecord() {
        when(accountClient.getAccount(2L)).thenThrow(new BusinessRuleException("ACCOUNT_NOT_FOUND", "Account 2 does not exist"));
        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .hasFieldOrPropertyWithValue("code", "ACCOUNT_NOT_FOUND");
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void transfer_debitRefused_isFailedAndNothingElseHappens() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString()))
                .thenThrow(new BusinessRuleException("INSUFFICIENT_FUNDS", "Insufficient funds in account 100000000001"));

        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .isInstanceOfSatisfying(TransactionFailedException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                    assertThat(e.getCode()).isEqualTo("INSUFFICIENT_FUNDS");
                    assertThat(e.getTransactionId()).isEqualTo(99L);
                });
        Transaction saved = lastSaved();
        assertThat(saved.getStatus()).isEqualTo(TransactionStatus.FAILED);
        assertThat(saved.getFailureCode()).isEqualTo("INSUFFICIENT_FUNDS");
        verify(accountClient, never()).deposit(anyLong(), any(), anyString());
    }

    @Test
    void transfer_debitServiceDown_isFailedWith503() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString()))
                .thenThrow(new DownstreamServiceException("Account Service is unavailable"));
        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .isInstanceOfSatisfying(TransactionFailedException.class,
                        e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        assertThat(lastSaved().getStatus()).isEqualTo(TransactionStatus.FAILED);
    }

    @Test
    void transfer_debitTimedOutButFoundInLedger_continuesAndCompletes() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString())).thenThrow(new OutcomeUnknownException("timeout"));
        when(accountClient.findEntryByTag(eq(1L), startsWith("[TXN "), eq(50))).thenReturn(Optional.of(entry("found", "DEBIT")));
        when(accountClient.deposit(eq(2L), eq(AMOUNT), anyString())).thenReturn(entry("credit-ref", "CREDIT"));

        TransactionResult result = service.transfer(transfer(), null, "admin");

        assertThat(result.transaction().status()).isEqualTo(TransactionStatus.COMPLETED);
        assertThat(lastSaved().getSourceEntryReference()).isEqualTo("found");
    }

    @Test
    void transfer_debitTimedOutAndNotInLedger_needsReview() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString())).thenThrow(new OutcomeUnknownException("timeout"));
        when(accountClient.findEntryByTag(anyLong(), anyString(), anyInt())).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .isInstanceOfSatisfying(TransactionFailedException.class,
                        e -> assertThat(e.getCode()).isEqualTo("TRANSACTION_NEEDS_REVIEW"));
        assertThat(lastSaved().getStatus()).isEqualTo(TransactionStatus.NEEDS_REVIEW);
        verify(accountClient, never()).deposit(anyLong(), any(), anyString());
    }

    @Test
    void transfer_creditRefused_refundsSourceAndIsReversed() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString())).thenReturn(entry("debit-ref", "DEBIT"));
        when(accountClient.deposit(eq(2L), eq(AMOUNT), anyString()))
                .thenThrow(new BusinessRuleException("ACCOUNT_NOT_ACTIVE", "Account 100000000002 is FROZEN"));
        when(accountClient.deposit(eq(1L), eq(AMOUNT), anyString())).thenReturn(entry("refund-ref", "CREDIT"));

        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .isInstanceOfSatisfying(TransactionFailedException.class, e -> {
                    assertThat(e.getCode()).isEqualTo("TRANSFER_REVERSED");
                    assertThat(e.getMessage()).contains("FROZEN").contains("returned to account 100000000001");
                });
        Transaction saved = lastSaved();
        assertThat(saved.getStatus()).isEqualTo(TransactionStatus.REVERSED);
        assertThat(saved.getFailureCode()).isEqualTo("ACCOUNT_NOT_ACTIVE");
        assertThat(saved.getReversalEntryReference()).isEqualTo("refund-ref");
        verify(accountClient).deposit(1L, AMOUNT, "[TXN " + saved.getReference() + " R] Rent December");
    }

    @Test
    void transfer_creditRefusedAndRefundFails_needsReview() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString())).thenReturn(entry("debit-ref", "DEBIT"));
        when(accountClient.deposit(eq(2L), eq(AMOUNT), anyString()))
                .thenThrow(new BusinessRuleException("ACCOUNT_NOT_ACTIVE", "frozen"));
        when(accountClient.deposit(eq(1L), eq(AMOUNT), anyString()))
                .thenThrow(new DownstreamServiceException("Account Service is unavailable"));

        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .hasFieldOrPropertyWithValue("code", "TRANSACTION_NEEDS_REVIEW");
        Transaction saved = lastSaved();
        assertThat(saved.getStatus()).isEqualTo(TransactionStatus.NEEDS_REVIEW);
        assertThat(saved.getFailureReason()).contains("refund to account 100000000001 also failed");
    }

    @Test
    void transfer_creditTimedOutButFoundInLedger_completes() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString())).thenReturn(entry("debit-ref", "DEBIT"));
        when(accountClient.deposit(eq(2L), eq(AMOUNT), anyString())).thenThrow(new OutcomeUnknownException("timeout"));
        when(accountClient.findEntryByTag(eq(2L), anyString(), anyInt())).thenReturn(Optional.of(entry("credit-found", "CREDIT")));

        assertThat(service.transfer(transfer(), null, "admin").transaction().status())
                .isEqualTo(TransactionStatus.COMPLETED);
        verify(accountClient, never()).deposit(eq(1L), any(), anyString()); // no refund
    }

    @Test
    void transfer_creditTimedOutAndUnknown_needsReviewAndNoRefund() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString())).thenReturn(entry("debit-ref", "DEBIT"));
        when(accountClient.deposit(eq(2L), eq(AMOUNT), anyString())).thenThrow(new OutcomeUnknownException("timeout"));
        when(accountClient.findEntryByTag(eq(2L), anyString(), anyInt()))
                .thenThrow(new OutcomeUnknownException("Could not check the account history"));

        assertThatThrownBy(() -> service.transfer(transfer(), null, "admin"))
                .hasFieldOrPropertyWithValue("code", "TRANSACTION_NEEDS_REVIEW");
        assertThat(lastSaved().getStatus()).isEqualTo(TransactionStatus.NEEDS_REVIEW);
        verify(accountClient, never()).deposit(eq(1L), any(), anyString());
    }

    @Test
    void sameIdempotencyKeyAndRequest_returnsStoredResultWithoutMovingMoney() {
        Transaction existing = Transaction.create(TransactionType.TRANSFER, AMOUNT, "INR", null, "key-12345678", "admin")
                .withSource(1L, "100000000001", 10L).withTarget(2L, "100000000002", 20L);
        existing.complete();
        when(repository.findByIdempotencyKey("key-12345678")).thenReturn(Optional.of(existing));

        TransactionResult result = service.transfer(new TransferRequest(1L, 2L, new BigDecimal("250"), null),
                "key-12345678", "admin");

        assertThat(result.replayed()).isTrue();
        assertThat(result.transaction().reference()).isEqualTo(existing.getReference());
        verify(accountClient, never()).withdraw(anyLong(), any(), anyString());
    }

    @Test
    void sameIdempotencyKeyWithDifferentRequest_isRejected() {
        Transaction existing = Transaction.create(TransactionType.TRANSFER, AMOUNT, "INR", null, "key-12345678", "admin")
                .withSource(1L, "a", 10L).withTarget(2L, "b", 20L);
        when(repository.findByIdempotencyKey("key-12345678")).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.transfer(new TransferRequest(1L, 2L, new BigDecimal("999"), null),
                "key-12345678", "admin"))
                .hasFieldOrPropertyWithValue("code", "IDEMPOTENCY_KEY_REUSED");
    }

    @Test
    void invalidIdempotencyKey_isRejected() {
        assertThatThrownBy(() -> service.transfer(transfer(), "bad key!", "admin"))
                .hasFieldOrPropertyWithValue("code", "INVALID_IDEMPOTENCY_KEY");
    }

    @Test
    void deposit_creditsOneAccount() {
        when(accountClient.deposit(eq(2L), eq(AMOUNT), anyString())).thenReturn(entry("c", "CREDIT"));
        TransactionResult result = service.deposit(new CashRequest(2L, AMOUNT, " "), null, "admin");
        assertThat(result.transaction().type()).isEqualTo(TransactionType.DEPOSIT);
        assertThat(result.transaction().status()).isEqualTo(TransactionStatus.COMPLETED);
        assertThat(result.transaction().sourceAccountId()).isNull();
        assertThat(result.transaction().description()).isNull();
        verify(accountClient).deposit(2L, AMOUNT, "[TXN " + result.transaction().reference() + " C]");
    }

    @Test
    void withdraw_refused_isFailed() {
        when(accountClient.withdraw(eq(1L), eq(AMOUNT), anyString()))
                .thenThrow(new BusinessRuleException("WITHDRAWAL_NOT_ALLOWED", "No withdrawals from a fixed deposit"));
        assertThatThrownBy(() -> service.withdraw(new CashRequest(1L, AMOUNT, null), null, "admin"))
                .hasFieldOrPropertyWithValue("code", "WITHDRAWAL_NOT_ALLOWED");
        assertThat(lastSaved().getStatus()).isEqualTo(TransactionStatus.FAILED);
        assertThat(lastSaved().getType()).isEqualTo(TransactionType.WITHDRAWAL);
    }

    @Test
    void getById_unknown_throwsNotFound() {
        when(repository.findById(5L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.getById(5L)).isInstanceOf(TransactionNotFoundException.class);
    }

    @Test
    void monthlySummary_groupsCompletedTransactionsByMonthInReportZone() {
        ZoneId zone = ZoneId.of("Asia/Kolkata");
        Transaction thisMonth = completed(TransactionType.TRANSFER, "100.00", ZonedDateTime.now(zone).toInstant());
        Transaction alsoThisMonth = completed(TransactionType.DEPOSIT, "50.50", ZonedDateTime.now(zone).toInstant());
        Transaction lastMonth = completed(TransactionType.WITHDRAWAL, "20.00",
                ZonedDateTime.now(zone).minusMonths(1).withDayOfMonth(15).toInstant());
        when(repository.findByStatusAndCreatedAtGreaterThanEqual(eq(TransactionStatus.COMPLETED), any()))
                .thenReturn(List.of(thisMonth, alsoThisMonth, lastMonth));

        List<MonthlySummary> summary = service.monthlySummary(3);

        assertThat(summary).hasSize(3);
        MonthlySummary current = summary.get(2);
        assertThat(current.count()).isEqualTo(2);
        assertThat(current.totalAmount()).isEqualByComparingTo("150.50");
        assertThat(current.transfers()).isEqualTo(1);
        assertThat(current.deposits()).isEqualTo(1);
        assertThat(summary.get(1).withdrawals()).isEqualTo(1);
        assertThat(summary.get(0).count()).isZero();
        assertThat(summary.get(0).totalAmount()).isEqualByComparingTo("0");
    }

    @Test
    void monthlySummary_clampsMonths() {
        assertThat(service.monthlySummary(100)).hasSize(24);
        assertThat(service.monthlySummary(0)).hasSize(1);
    }

    private static Transaction completed(TransactionType type, String amount, Instant createdAt) {
        Transaction t = Transaction.create(type, new BigDecimal(amount), "INR", null, null, "admin");
        t.complete();
        ReflectionTestUtils.setField(t, "createdAt", createdAt);
        return t;
    }
}
