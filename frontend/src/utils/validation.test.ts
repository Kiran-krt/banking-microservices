import { describe, expect, it } from 'vitest';
import { hasErrors, todayIso, validateCustomer } from './validation';
import type { CustomerRequest } from '../types/customer';

const valid: CustomerRequest = {
  firstName: 'Kiran',
  lastName: 'Thorat',
  email: 'kiran@example.com',
  phoneNumber: '+919876543210',
  dateOfBirth: '1995-05-20',
  address: 'Pune',
  status: 'ACTIVE',
};

const NOW = new Date('2026-12-11T10:00:00');

describe('validateCustomer (mirrors CustomerRequest.java)', () => {
  it('accepts a valid customer', () => {
    expect(validateCustomer(valid, NOW)).toEqual({});
    expect(hasErrors(validateCustomer(valid, NOW))).toBe(false);
  });

  it('requires all mandatory fields', () => {
    const errors = validateCustomer(
      { firstName: ' ', lastName: '', email: '', phoneNumber: '', dateOfBirth: '' },
      NOW,
    );
    expect(errors).toEqual({
      firstName: 'First name is required',
      lastName: 'Last name is required',
      email: 'Email is required',
      phoneNumber: 'Phone number is required',
      dateOfBirth: 'Date of birth is required',
    });
  });

  it('enforces max lengths', () => {
    const errors = validateCustomer(
      { ...valid, firstName: 'a'.repeat(101), lastName: 'b'.repeat(101), address: 'c'.repeat(501) },
      NOW,
    );
    expect(errors.firstName).toMatch(/at most 100/);
    expect(errors.lastName).toMatch(/at most 100/);
    expect(errors.address).toMatch(/at most 500/);
  });

  it.each(['not-an-email', 'a@b', '@example.com', 'a b@example.com'])('rejects invalid email %s', (email) => {
    expect(validateCustomer({ ...valid, email }, NOW).email).toBe('Email must be valid');
  });

  it.each(['9876543210', '+919876543210', '123456789012345'])('accepts phone %s', (phoneNumber) => {
    expect(validateCustomer({ ...valid, phoneNumber }, NOW).phoneNumber).toBeUndefined();
  });

  it.each(['12345', '98765-43210', '+91 98765 43210', '1234567890123456', 'abcdefghij'])(
    'rejects phone %s (backend pattern ^\\+?[0-9]{10,15}$)',
    (phoneNumber) => {
      expect(validateCustomer({ ...valid, phoneNumber }, NOW).phoneNumber).toMatch(/10-15 digits/);
    },
  );

  it('requires date of birth in the past (@Past)', () => {
    expect(validateCustomer({ ...valid, dateOfBirth: '2026-12-11' }, NOW).dateOfBirth).toBe(
      'Date of birth must be in the past',
    );
    expect(validateCustomer({ ...valid, dateOfBirth: '2030-01-01' }, NOW).dateOfBirth).toBe(
      'Date of birth must be in the past',
    );
    expect(validateCustomer({ ...valid, dateOfBirth: '2026-12-10' }, NOW).dateOfBirth).toBeUndefined();
  });

  it('rejects malformed dates', () => {
    expect(validateCustomer({ ...valid, dateOfBirth: '20-05-1995' }, NOW).dateOfBirth).toMatch(/valid date/);
  });

  it('address is optional', () => {
    expect(validateCustomer({ ...valid, address: '' }, NOW).address).toBeUndefined();
    expect(validateCustomer({ ...valid, address: null }, NOW).address).toBeUndefined();
  });

  it('todayIso formats as yyyy-MM-dd', () => {
    expect(todayIso(NOW)).toBe('2026-12-11');
  });
});
