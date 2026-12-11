package com.banking.account.entity;

/**
 * Account lifecycle:
 * ACTIVE <-> FROZEN, ACTIVE/FROZEN -> CLOSED (only with zero balance). CLOSED is final.
 */
public enum AccountStatus {
    ACTIVE,
    FROZEN,
    CLOSED;

    public boolean canChangeTo(AccountStatus target) {
        return switch (this) {
            case ACTIVE -> target == FROZEN || target == CLOSED;
            case FROZEN -> target == ACTIVE || target == CLOSED;
            case CLOSED -> false;
        };
    }
}
