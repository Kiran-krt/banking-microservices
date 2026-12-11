package com.banking.account.service;

import com.banking.account.client.CustomerClient;
import com.banking.account.config.AccountLimitsProperties;
import com.banking.account.config.CorrelationIdFilter;
import com.banking.account.dto.AccountResponse;
import com.banking.account.dto.CustomerSummary;
import com.banking.account.dto.LedgerEntryResponse;
import com.banking.account.dto.MoneyRequest;
import com.banking.account.dto.OpenAccountRequest;
import com.banking.account.dto.PageResponse;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.UUID;

/**
 * Business rules for accounts.
 * - Accounts can only be opened for customers that exist in Customer Service and are ACTIVE.
 * - Every balance change takes a row lock on the account and writes an immutable ledger entry
 *   in the same database transaction, so balance and history always agree.
 * - Logs contain account/customer IDs only - never balances or amounts tied to a person.
 */
@Service
@Transactional(readOnly = true)
public class AccountServiceImpl implements AccountService {

    private static final Logger log = LoggerFactory.getLogger(AccountServiceImpl.class);
    private static final long ACCOUNT_NUMBER_BASE = 100_000_000_000L; // 12-digit numbers

    private final AccountRepository accountRepository;
    private final LedgerEntryRepository ledgerEntryRepository;
    private final CustomerClient customerClient;
    private final AccountLimitsProperties limits;
    private final TransactionTemplate transactionTemplate;

    public AccountServiceImpl(AccountRepository accountRepository, LedgerEntryRepository ledgerEntryRepository,
                              CustomerClient customerClient, AccountLimitsProperties limits,
                              PlatformTransactionManager transactionManager) {
        this.accountRepository = accountRepository;
        this.ledgerEntryRepository = ledgerEntryRepository;
        this.customerClient = customerClient;
        this.limits = limits;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    /**
     * The Customer Service call happens BEFORE the database transaction starts, so a slow remote call
     * never holds a database connection or lock.
     */
    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AccountResponse openAccount(OpenAccountRequest request) {
        BigDecimal initialDeposit = request.initialDeposit() == null
                ? BigDecimal.ZERO
                : request.initialDeposit().setScale(2, RoundingMode.UNNECESSARY);

        if (request.accountType() == AccountType.FIXED_DEPOSIT
                && initialDeposit.compareTo(limits.fixedDepositMinimum()) < 0) {
            throw new BusinessRuleException("FD_MINIMUM_NOT_MET",
                    "A fixed deposit needs an initial deposit of at least " + limits.fixedDepositMinimum());
        }
        checkTransactionLimit(initialDeposit);

        CustomerSummary customer = customerClient.getCustomer(request.customerId());
        if (!customer.isActive()) {
            throw new CustomerNotEligibleException(
                    "Customer " + request.customerId() + " is " + customer.status() + "; only ACTIVE customers can open accounts");
        }

        Account account = transactionTemplate.execute(status -> {
            String accountNumber = String.valueOf(ACCOUNT_NUMBER_BASE + accountRepository.nextAccountNumberSequence());
            Account created = accountRepository.save(
                    new Account(accountNumber, request.customerId(), request.accountType(), limits.currency()));
            if (initialDeposit.signum() > 0) {
                created.credit(initialDeposit);
                ledgerEntryRepository.save(newEntry(created, EntryType.CREDIT, initialDeposit, "Initial deposit"));
            }
            accountRepository.flush();
            return created;
        });
        log.info("Opened account id={} type={} for customer id={}", account.getId(), account.getAccountType(),
                account.getCustomerId());
        return AccountResponse.from(account);
    }

    @Override
    public AccountResponse getAccount(Long id) {
        return AccountResponse.from(findOrThrow(id));
    }

    @Override
    public PageResponse<AccountResponse> listAccounts(Long customerId, AccountStatus status, Pageable pageable) {
        Page<Account> page;
        if (customerId != null && status != null) {
            page = accountRepository.findByCustomerIdAndStatus(customerId, status, pageable);
        } else if (customerId != null) {
            page = accountRepository.findByCustomerId(customerId, pageable);
        } else if (status != null) {
            page = accountRepository.findByStatus(status, pageable);
        } else {
            page = accountRepository.findAll(pageable);
        }
        return PageResponse.from(page.map(AccountResponse::from));
    }

    @Override
    @Transactional
    public AccountResponse changeStatus(Long id, StatusChangeRequest request) {
        Account account = accountRepository.findByIdForUpdate(id).orElseThrow(() -> new AccountNotFoundException(id));
        AccountStatus target = request.status();

        if (account.getStatus() == target) {
            return AccountResponse.from(account);
        }
        if (!account.getStatus().canChangeTo(target)) {
            throw new BusinessRuleException("INVALID_STATUS_CHANGE",
                    "Cannot change account status from " + account.getStatus() + " to " + target);
        }
        if (target == AccountStatus.CLOSED && account.getBalance().signum() != 0) {
            throw new BusinessRuleException("BALANCE_NOT_ZERO",
                    "Account balance must be zero before closing; withdraw the remaining balance first");
        }
        AccountStatus previous = account.getStatus();
        account.changeStatus(target);
        accountRepository.flush();
        log.info("Account id={} status {} -> {}", id, previous, target);
        return AccountResponse.from(account);
    }

    @Override
    @Transactional
    public LedgerEntryResponse deposit(Long id, MoneyRequest request) {
        BigDecimal amount = normalize(request.amount());
        checkTransactionLimit(amount);
        Account account = accountRepository.findByIdForUpdate(id).orElseThrow(() -> new AccountNotFoundException(id));
        requireActive(account, "deposit into");

        account.credit(amount);
        LedgerEntry entry = ledgerEntryRepository.save(
                newEntry(account, EntryType.CREDIT, amount, describe(request.description(), "Deposit")));
        accountRepository.flush();
        log.info("Deposit on account id={} entry={}", id, entry.getReference());
        return LedgerEntryResponse.from(entry);
    }

    @Override
    @Transactional
    public LedgerEntryResponse withdraw(Long id, MoneyRequest request) {
        BigDecimal amount = normalize(request.amount());
        checkTransactionLimit(amount);
        Account account = accountRepository.findByIdForUpdate(id).orElseThrow(() -> new AccountNotFoundException(id));
        requireActive(account, "withdraw from");
        if (account.getAccountType() == AccountType.FIXED_DEPOSIT) {
            throw new BusinessRuleException("WITHDRAWAL_NOT_ALLOWED", "Withdrawals are not allowed from a fixed deposit");
        }
        if (account.getBalance().compareTo(amount) < 0) {
            throw new InsufficientFundsException();
        }

        account.debit(amount);
        LedgerEntry entry = ledgerEntryRepository.save(
                newEntry(account, EntryType.DEBIT, amount, describe(request.description(), "Withdrawal")));
        accountRepository.flush();
        log.info("Withdrawal on account id={} entry={}", id, entry.getReference());
        return LedgerEntryResponse.from(entry);
    }

    @Override
    public PageResponse<LedgerEntryResponse> getEntries(Long id, Pageable pageable) {
        if (!accountRepository.existsById(id)) {
            throw new AccountNotFoundException(id);
        }
        return PageResponse.from(ledgerEntryRepository.findByAccountId(id, pageable).map(LedgerEntryResponse::from));
    }

    private Account findOrThrow(Long id) {
        return accountRepository.findById(id).orElseThrow(() -> new AccountNotFoundException(id));
    }

    private static void requireActive(Account account, String action) {
        if (account.getStatus() != AccountStatus.ACTIVE) {
            throw new BusinessRuleException("ACCOUNT_NOT_ACTIVE",
                    "Cannot " + action + " an account that is " + account.getStatus());
        }
    }

    private void checkTransactionLimit(BigDecimal amount) {
        if (amount.compareTo(limits.maxTransactionAmount()) > 0) {
            throw new BusinessRuleException("LIMIT_EXCEEDED",
                    "Amount exceeds the single transaction limit of " + limits.maxTransactionAmount());
        }
    }

    private static BigDecimal normalize(BigDecimal amount) {
        return amount.setScale(2, RoundingMode.UNNECESSARY);
    }

    private static String describe(String description, String fallback) {
        return description == null || description.isBlank() ? fallback : description.trim();
    }

    private static LedgerEntry newEntry(Account account, EntryType type, BigDecimal amount, String description) {
        return new LedgerEntry(UUID.randomUUID().toString(), account.getId(), type, amount, account.getBalance(),
                description, MDC.get(CorrelationIdFilter.MDC_KEY));
    }
}
