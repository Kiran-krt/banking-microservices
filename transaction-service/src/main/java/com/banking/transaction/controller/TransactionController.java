package com.banking.transaction.controller;

import com.banking.transaction.config.SecurityConfig;
import com.banking.transaction.dto.CashRequest;
import com.banking.transaction.dto.MonthlySummary;
import com.banking.transaction.dto.PageResponse;
import com.banking.transaction.dto.TransactionResponse;
import com.banking.transaction.dto.TransferRequest;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.entity.TransactionType;
import com.banking.transaction.service.TransactionResult;
import com.banking.transaction.service.TransactionService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.security.Principal;
import java.util.List;

/**
 * Transaction API.
 *
 *   POST /api/v1/transactions/transfers     transfer between two accounts  (ADMIN)        -> 201 (200 on replay)
 *   POST /api/v1/transactions/deposits      deposit into one account       (ADMIN)        -> 201 (200 on replay)
 *   POST /api/v1/transactions/withdrawals   withdraw from one account      (ADMIN)        -> 201 (200 on replay)
 *   GET  /api/v1/transactions/{id}          one transaction                (READER/ADMIN)
 *   GET  /api/v1/transactions?accountId&customerId&type&status&page&size&sort   (READER/ADMIN)
 *   GET  /api/v1/transactions/summary?months=6   completed totals per month     (READER/ADMIN)
 *
 * Optional header "Idempotency-Key" on POST: sending the same key again returns the first result
 * instead of moving money twice.
 */
@RestController
@RequestMapping("/api/v1/transactions")
public class TransactionController {

    private final TransactionService transactionService;

    public TransactionController(TransactionService transactionService) {
        this.transactionService = transactionService;
    }

    @PostMapping("/transfers")
    public ResponseEntity<TransactionResponse> transfer(
            @Valid @RequestBody TransferRequest request,
            @RequestHeader(value = SecurityConfig.IDEMPOTENCY_HEADER, required = false) String idempotencyKey,
            Principal principal) {
        return created(transactionService.transfer(request, idempotencyKey, principal.getName()));
    }

    @PostMapping("/deposits")
    public ResponseEntity<TransactionResponse> deposit(
            @Valid @RequestBody CashRequest request,
            @RequestHeader(value = SecurityConfig.IDEMPOTENCY_HEADER, required = false) String idempotencyKey,
            Principal principal) {
        return created(transactionService.deposit(request, idempotencyKey, principal.getName()));
    }

    @PostMapping("/withdrawals")
    public ResponseEntity<TransactionResponse> withdraw(
            @Valid @RequestBody CashRequest request,
            @RequestHeader(value = SecurityConfig.IDEMPOTENCY_HEADER, required = false) String idempotencyKey,
            Principal principal) {
        return created(transactionService.withdraw(request, idempotencyKey, principal.getName()));
    }

    @GetMapping("/summary")
    public List<MonthlySummary> summary(
            @RequestParam(defaultValue = "6") @Min(value = 1, message = "months must be at least 1")
            @Max(value = 24, message = "months must be at most 24") int months) {
        return transactionService.monthlySummary(months);
    }

    @GetMapping("/{id}")
    public TransactionResponse getById(@PathVariable @Positive Long id) {
        return transactionService.getById(id);
    }

    @GetMapping
    public PageResponse<TransactionResponse> list(
            @RequestParam(required = false) @Positive Long accountId,
            @RequestParam(required = false) @Positive Long customerId,
            @RequestParam(required = false) TransactionType type,
            @RequestParam(required = false) TransactionStatus status,
            @PageableDefault(size = 20, sort = "id", direction = Sort.Direction.DESC) Pageable pageable) {
        return transactionService.list(accountId, customerId, type, status, pageable);
    }

    private static ResponseEntity<TransactionResponse> created(TransactionResult result) {
        TransactionResponse body = result.transaction();
        if (result.replayed()) {
            return ResponseEntity.ok(body);
        }
        return ResponseEntity.status(HttpStatus.CREATED)
                .location(URI.create("/api/v1/transactions/" + body.id()))
                .body(body);
    }
}
