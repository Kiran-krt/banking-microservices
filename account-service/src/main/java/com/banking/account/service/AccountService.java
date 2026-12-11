package com.banking.account.service;

import com.banking.account.dto.AccountResponse;
import com.banking.account.dto.LedgerEntryResponse;
import com.banking.account.dto.MoneyRequest;
import com.banking.account.dto.OpenAccountRequest;
import com.banking.account.dto.PageResponse;
import com.banking.account.dto.StatusChangeRequest;
import com.banking.account.entity.AccountStatus;
import org.springframework.data.domain.Pageable;

public interface AccountService {

    AccountResponse openAccount(OpenAccountRequest request);

    AccountResponse getAccount(Long id);

    PageResponse<AccountResponse> listAccounts(Long customerId, AccountStatus status, Pageable pageable);

    AccountResponse changeStatus(Long id, StatusChangeRequest request);

    LedgerEntryResponse deposit(Long id, MoneyRequest request);

    LedgerEntryResponse withdraw(Long id, MoneyRequest request);

    PageResponse<LedgerEntryResponse> getEntries(Long id, Pageable pageable);
}
