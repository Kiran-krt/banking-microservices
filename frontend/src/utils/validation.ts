import type { CustomerRequest } from '../types/customer';

/**
 * Client-side validation that mirrors dto/CustomerRequest.java exactly, so users get instant
 * feedback. The backend still validates every request (it is the source of truth).
 */
export type CustomerFormErrors = Partial<Record<keyof CustomerRequest, string>>;

// Same pattern as @Pattern(regexp = "^\\+?[0-9]{10,15}$") in CustomerRequest.java
export const PHONE_PATTERN = /^\+?[0-9]{10,15}$/;
// Practical email check (backend uses Hibernate @Email)
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LIMITS = { name: 100, email: 255, address: 500 } as const;

/** Today's date as yyyy-MM-dd in the user's local time zone. */
export function todayIso(now: Date = new Date()): string {
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function validateCustomer(values: CustomerRequest, now: Date = new Date()): CustomerFormErrors {
  const errors: CustomerFormErrors = {};
  const firstName = values.firstName?.trim() ?? '';
  const lastName = values.lastName?.trim() ?? '';
  const email = values.email?.trim() ?? '';
  const phone = values.phoneNumber?.trim() ?? '';
  const address = values.address?.trim() ?? '';

  if (!firstName) errors.firstName = 'First name is required';
  else if (firstName.length > LIMITS.name) errors.firstName = `First name must be at most ${LIMITS.name} characters`;

  if (!lastName) errors.lastName = 'Last name is required';
  else if (lastName.length > LIMITS.name) errors.lastName = `Last name must be at most ${LIMITS.name} characters`;

  if (!email) errors.email = 'Email is required';
  else if (email.length > LIMITS.email) errors.email = `Email must be at most ${LIMITS.email} characters`;
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'Email must be valid';

  if (!phone) errors.phoneNumber = 'Phone number is required';
  else if (!PHONE_PATTERN.test(phone))
    errors.phoneNumber = 'Phone number must be 10-15 digits, optionally starting with +';

  if (!values.dateOfBirth) errors.dateOfBirth = 'Date of birth is required';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth) || Number.isNaN(Date.parse(values.dateOfBirth)))
    errors.dateOfBirth = 'Date of birth must be a valid date';
  else if (values.dateOfBirth >= todayIso(now)) errors.dateOfBirth = 'Date of birth must be in the past';

  if (address.length > LIMITS.address) errors.address = `Address must be at most ${LIMITS.address} characters`;

  return errors;
}

export function hasErrors(errors: CustomerFormErrors): boolean {
  return Object.keys(errors).length > 0;
}
