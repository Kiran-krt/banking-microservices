package com.banking.account.service;

import com.banking.account.client.CustomerClient;
import com.banking.account.config.AccountLimitsProperties;
import com.banking.account.dto.AccountResponse;
import com.banking.account.dto.CustomerSummary;
import com.banking.account.dto.LedgerEntryResponse;
import com.banking.account.dto.MoneyRequest;
import com.banking.account.dto.OpenAccountRequest;
import com.banking.account.dto.StatusChangeRequest;
import com.banking.account.entity.Account;
import com.banking.account.entity.AccountStatus;
import com.banking.account.entity.AccountType;
import com.banking.account.entity.EntryType;
import com.banking.account.entity.LedgerEntry;
import com.banking.account.exception.AccountNotFoundException;
import com.banking.account.exception.BusinessRuleException;
import com.banking.account.exception.CustomerNotEligibleException;
import com.banking.account.exception.InsufficientFundsException;
import com.banking.account.repository.AccountRepository;
import com.banking.account.repository.LedgerEntryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AccountServiceImplTest {

    @Mock
    private AccountRepository accountRepository;
    @Mock
    private LedgerEntryRepository ledgerEntryRepository;
    @Mock
    private CustomerClient customerClient;
    @Mock
    private PlatformTransactionManager transactionManager;

    private AccountServiceImpl service;

    @BeforeEach
    void setUp() {
        AccountLimitsProperties limits = new AccountLimitsProperties("INR", new BigDecimal("100000.00"),
                new BigDecimal("1000.00"));
        service = new AccountServiceImpl(accountRepository, ledgerEntryRepository, customerClient, limits,
                transactionManager);
    }

    private static Account account(long id, AccountType type, String balance, AccountStatus status) {
        Account a = new Account("100000000001", 7L, type, "INR");
        ReflectionTestUtils.setField(a, "id", id);
        a.credit(new BigDecimal(balance));
        a.changeStatus(status);
        return a;
    }

    private void saveReturnsWithId() {
        when(accountRepository.save(any(Account.class))).thenAnswer(inv -> {
            Account a = inv.getArgument(0);
            ReflectionTestUtils.setField(a, "id", 1L);
            return a;
        });
    }

    private void ledgerSaveReturnsArgument() {
        when(ledgerEntryRepository.save(any(LedgerEntry.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    // ---- open account ----

    @Test
    void openAccount_forActiveCustomer_createsAccountWithInitialDeposit() {
        when(customerClient.getCustomer(7L)).thenReturn(new CustomerSummary(7L, "Asha", "Patil", "ACTIVE"));
        when(accountRepository.nextAccountNumberSequence()).thenReturn(42L);
        saveReturnsWithId();
        ledgerSaveReturnsArgument();

        AccountResponse response = service.openAccount(
                new OpenAccountRequest(7L, AccountType.SAVINGS, new BigDecimal("500.5")));

        assertThat(response.accountNumber()).isEqualTo("100000000042");
        assertThat(response.balance()).isEqualByComparingTo("500.50");
        assertThat(response.currency()).isEqualTo("INR");
        assertThat(response.status()).isEqualTo(AccountStatus.ACTIVE);
        verify(ledgerEntryRepository).save(any(LedgerEntry.class));
    }

    @Test
    void openAccount_withoutInitialDeposit_writesNoLedgerEntry() {
        when(customerClient.getCustomer(7L)).thenReturn(new CustomerSummary(7L, "Asha", "Patil", "ACTIVE"));
        when(accountRepository.nextAccountNumberSequence()).thenReturn(1L);
        saveReturnsWithId();

        AccountResponse response = service.openAccount(new OpenAccountRequest(7L, AccountType.CURRENT, null));

        assertThat(response.balance()).isEqualByComparingTo("0");
        verify(ledgerEntryRepository, never()).save(any());
    }

    @Test
    void openAccount_forBlockedCustomer_isRejected() {
        when(customerClient.getCustomer(7L)).thenReturn(new CustomerSummary(7L, "Asha", "Patil", "BLOCKED"));

        assertThatThrownBy(() -> service.openAccount(new OpenAccountRequest(7L, AccountType.SAVINGS, null)))
                .isInstanceOf(CustomerNotEligibleException.class)
                .hasMessageContaining("BLOCKED");
        verify(accountRepository, never()).save(any());
    }

    @Test
    void openAccount_fixedDepositBelowMinimum_isRejectedBeforeCallingCustomerService() {
        assertThatThrownBy(() -> service.openAccount(
                new OpenAccountRequest(7L, AccountType.FIXED_DEPOSIT, new BigDecimal("999.99"))))
                .isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("FD_MINIMUM_NOT_MET");
        verify(customerClient, never()).getCustomer(any());
    }

    @Test
    void openAccount_initialDepositAboveLimit_isRejected() {
        assertThatThrownBy(() -> service.openAccount(
                new OpenAccountRequest(7L, AccountType.SAVINGS, new BigDecimal("100000.01"))))
                .isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("LIMIT_EXCEEDED");
    }

    // ---- deposit / withdraw ----

    @Test
    void deposit_increasesBalanceAndRecordsCredit() {
        Account a = account(1L, AccountType.SAVINGS, "100.00", AccountStatus.ACTIVE);
        when(accountRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(a));
        ledgerSaveReturnsArgument();

        LedgerEntryResponse entry = service.deposit(1L, new MoneyRequest(new BigDecimal("50.25"), " Salary "));

        assertThat(a.getBalance()).isEqualByComparingTo("150.25");
        assertThat(entry.entryType()).isEqualTo(EntryType.CREDIT);
        assertThat(entry.balanceAfter()).isEqualByComparingTo("150.25");
        assertThat(entry.description()).isEqualTo("Salary");
        assertThat(entry.reference()).hasSize(36);
    }

    @Test
    void deposit_intoFrozenAccount_isRejected() {
        when(accountRepository.findByIdForUpdate(1L))
                .thenReturn(Optional.of(account(1L, AccountType.SAVINGS, "0", AccountStatus.FROZEN)));

        assertThatThrownBy(() -> service.deposit(1L, new MoneyRequest(BigDecimal.TEN, null)))
                .isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("ACCOUNT_NOT_ACTIVE");
    }

    @Test
    void withdraw_decreasesBalanceAndRecordsDebit() {
        Account a = account(1L, AccountType.CURRENT, "100.00", AccountStatus.ACTIVE);
        when(accountRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(a));
        ledgerSaveReturnsArgument();

        LedgerEntryResponse entry = service.withdraw(1L, new MoneyRequest(new BigDecimal("100.00"), null));

        assertThat(a.getBalance()).isEqualByComparingTo("0");
        assertThat(entry.entryType()).isEqualTo(EntryType.DEBIT);
        assertThat(entry.description()).isEqualTo("Withdrawal");
    }

    @Test
    void withdraw_moreThanBalance_isRejected() {
        Account a = account(1L, AccountType.SAVINGS, "10.00", AccountStatus.ACTIVE);
        when(accountRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(a));

        assertThatThrownBy(() -> service.withdraw(1L, new MoneyRequest(new BigDecimal("10.01"), null)))
                .isInstanceOf(InsufficientFundsException.class);
        assertThat(a.getBalance()).isEqualByComparingTo("10.00");
        verify(ledgerEntryRepository, never()).save(any());
    }

    @Test
    void withdraw_fromFixedDeposit_isRejected() {
        when(accountRepository.findByIdForUpdate(1L))
                .thenReturn(Optional.of(account(1L, AccountType.FIXED_DEPOSIT, "5000", AccountStatus.ACTIVE)));

        assertThatThrownBy(() -> service.withdraw(1L, new MoneyRequest(BigDecimal.ONE, null)))
                .isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("WITHDRAWAL_NOT_ALLOWED");
    }

    @Test
    void moneyOperation_onMissingAccount_throwsNotFound() {
        when(accountRepository.findByIdForUpdate(9L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.withdraw(9L, new MoneyRequest(BigDecimal.ONE, null)))
                .isInstanceOf(AccountNotFoundException.class);
    }

    // ---- status ----

    @Test
    void changeStatus_freezeAndUnfreeze() {
        Account a = account(1L, AccountType.SAVINGS, "10", AccountStatus.ACTIVE);
        when(accountRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(a));

        assertThat(service.changeStatus(1L, new StatusChangeRequest(AccountStatus.FROZEN, "fraud check")).status())
                .isEqualTo(AccountStatus.FROZEN);
        assertThat(service.changeStatus(1L, new StatusChangeRequest(AccountStatus.ACTIVE, null)).status())
                .isEqualTo(AccountStatus.ACTIVE);
    }

    @Test
    void changeStatus_closeWithBalance_isRejected() {
        when(accountRepository.findByIdForUpdate(1L))
                .thenReturn(Optional.of(account(1L, AccountType.SAVINGS, "0.01", AccountStatus.ACTIVE)));

        assertThatThrownBy(() -> service.changeStatus(1L, new StatusChangeRequest(AccountStatus.CLOSED, null)))
                .isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("BALANCE_NOT_ZERO");
    }

    @Test
    void changeStatus_closeWithZeroBalance_setsClosedAt() {
        Account a = account(1L, AccountType.SAVINGS, "0", AccountStatus.ACTIVE);
        when(accountRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(a));

        AccountResponse response = service.changeStatus(1L, new StatusChangeRequest(AccountStatus.CLOSED, null));

        assertThat(response.status()).isEqualTo(AccountStatus.CLOSED);
        assertThat(response.closedAt()).isNotNull();
    }

    @Test
    void changeStatus_reopenClosedAccount_isRejected() {
        when(accountRepository.findByIdForUpdate(1L))
                .thenReturn(Optional.of(account(1L, AccountType.SAVINGS, "0", AccountStatus.CLOSED)));

        assertThatThrownBy(() -> service.changeStatus(1L, new StatusChangeRequest(AccountStatus.ACTIVE, null)))
                .isInstanceOf(BusinessRuleException.class)
                .extracting("code").isEqualTo("INVALID_STATUS_CHANGE");
    }

    // ---- queries ----

    @Test
    void listAccounts_usesTheRightFilter() {
        PageRequest pageable = PageRequest.of(0, 10);
        Account a = account(1L, AccountType.SAVINGS, "0", AccountStatus.ACTIVE);
        when(accountRepository.findByCustomerIdAndStatus(7L, AccountStatus.ACTIVE, pageable))
                .thenReturn(new PageImpl<>(List.of(a), pageable, 1));
        when(accountRepository.findByCustomerId(7L, pageable)).thenReturn(new PageImpl<>(List.of(a), pageable, 1));
        when(accountRepository.findByStatus(AccountStatus.ACTIVE, pageable)).thenReturn(new PageImpl<>(List.of(), pageable, 0));
        when(accountRepository.findAll(pageable)).thenReturn(new PageImpl<>(List.of(a, a), pageable, 2));

        assertThat(service.listAccounts(7L, AccountStatus.ACTIVE, pageable).totalElements()).isEqualTo(1);
        assertThat(service.listAccounts(7L, null, pageable).totalElements()).isEqualTo(1);
        assertThat(service.listAccounts(null, AccountStatus.ACTIVE, pageable).totalElements()).isZero();
        assertThat(service.listAccounts(null, null, pageable).totalElements()).isEqualTo(2);
    }

    @Test
    void getEntries_forMissingAccount_throwsNotFound() {
        when(accountRepository.existsById(5L)).thenReturn(false);

        assertThatThrownBy(() -> service.getEntries(5L, PageRequest.of(0, 5)))
                .isInstanceOf(AccountNotFoundException.class);
    }

    @Test
    void getAccount_missing_throwsNotFound() {
        when(accountRepository.findById(3L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.getAccount(3L)).isInstanceOf(AccountNotFoundException.class);
    }
}
