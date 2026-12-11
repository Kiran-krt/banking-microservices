package com.banking.account.controller;

import com.banking.account.dto.AccountResponse;
import com.banking.account.dto.LedgerEntryResponse;
import com.banking.account.dto.MoneyRequest;
import com.banking.account.dto.OpenAccountRequest;
import com.banking.account.dto.PageResponse;
import com.banking.account.dto.StatusChangeRequest;
import com.banking.account.entity.AccountStatus;
import com.banking.account.service.AccountService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;

/**
 * Account REST API. Accounts are never deleted (banking records must be kept); they are CLOSED instead.
 */
@RestController
@RequestMapping("/api/v1/accounts")
public class AccountController {

    private final AccountService accountService;

    public AccountController(AccountService accountService) {
        this.accountService = accountService;
    }

    @PostMapping
    public ResponseEntity<AccountResponse> openAccount(@Valid @RequestBody OpenAccountRequest request) {
        AccountResponse created = accountService.openAccount(request);
        URI location = ServletUriComponentsBuilder.fromCurrentRequest()
                .path("/{id}")
                .buildAndExpand(created.id())
                .toUri();
        return ResponseEntity.created(location).body(created);
    }

    @GetMapping("/{id}")
    public ResponseEntity<AccountResponse> getAccount(@PathVariable @Positive Long id) {
        return ResponseEntity.ok(accountService.getAccount(id));
    }

    @GetMapping
    public ResponseEntity<PageResponse<AccountResponse>> listAccounts(
            @RequestParam(required = false) @Positive Long customerId,
            @RequestParam(required = false) AccountStatus status,
            @PageableDefault(size = 20, sort = "id", direction = Sort.Direction.ASC) Pageable pageable) {
        return ResponseEntity.ok(accountService.listAccounts(customerId, status, pageable));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<AccountResponse> changeStatus(@PathVariable @Positive Long id,
                                                        @Valid @RequestBody StatusChangeRequest request) {
        return ResponseEntity.ok(accountService.changeStatus(id, request));
    }

    @PostMapping("/{id}/deposit")
    public ResponseEntity<LedgerEntryResponse> deposit(@PathVariable @Positive Long id,
                                                       @Valid @RequestBody MoneyRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(accountService.deposit(id, request));
    }

    @PostMapping("/{id}/withdraw")
    public ResponseEntity<LedgerEntryResponse> withdraw(@PathVariable @Positive Long id,
                                                        @Valid @RequestBody MoneyRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(accountService.withdraw(id, request));
    }

    @GetMapping("/{id}/entries")
    public ResponseEntity<PageResponse<LedgerEntryResponse>> getEntries(
            @PathVariable @Positive Long id,
            @PageableDefault(size = 20, sort = "id", direction = Sort.Direction.DESC) Pageable pageable) {
        return ResponseEntity.ok(accountService.getEntries(id, pageable));
    }
}
