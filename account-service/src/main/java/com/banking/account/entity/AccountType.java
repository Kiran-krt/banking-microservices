package com.banking.account.entity;

public enum AccountType {
    SAVINGS,
    CURRENT,
    /** Fixed deposit: opened with a minimum deposit, no withdrawals allowed */
    FIXED_DEPOSIT
}
