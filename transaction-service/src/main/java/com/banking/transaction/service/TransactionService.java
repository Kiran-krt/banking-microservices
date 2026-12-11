package com.banking.transaction.service;

import com.banking.transaction.dto.CashRequest;
import com.banking.transaction.dto.MonthlySummary;
import com.banking.transaction.dto.PageResponse;
import com.banking.transaction.dto.TransactionResponse;
import com.banking.transaction.dto.TransferRequest;
import com.banking.transaction.entity.TransactionStatus;
import com.banking.transaction.entity.TransactionType;
import org.springframework.data.domain.Pageable;

import java.util.List;

public interface TransactionService {

    TransactionResult transfer(TransferRequest request, String idempotencyKey, String initiatedBy);

    TransactionResult deposit(CashRequest request, String idempotencyKey, String initiatedBy);

    TransactionResult withdraw(CashRequest request, String idempotencyKey, String initiatedBy);

    TransactionResponse getById(Long id);

    PageResponse<TransactionResponse> list(Long accountId, Long customerId, TransactionType type,
                                           TransactionStatus status, Pageable pageable);

    List<MonthlySummary> monthlySummary(int months);
}
