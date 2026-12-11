import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CustomerForm } from './CustomerForm';
import type { CustomerRequest } from '../../types/customer';

function renderForm(props: Partial<Parameters<typeof CustomerForm>[0]> = {}) {
  const onSubmit = vi.fn<(values: CustomerRequest) => void>();
  render(
    <MemoryRouter>
      <CustomerForm submitLabel="Register customer" cancelTo="/customers" submitting={false} onSubmit={onSubmit} {...props} />
    </MemoryRouter>,
  );
  return { onSubmit, user: userEvent.setup() };
}

describe('CustomerForm', () => {
  it('shows all required-field errors on submit and does not submit', async () => {
    const { onSubmit, user } = renderForm();
    await user.click(screen.getByRole('button', { name: 'Register customer' }));

    expect(screen.getByText('First name is required')).toBeInTheDocument();
    expect(screen.getByText('Last name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Phone number is required')).toBeInTheDocument();
    expect(screen.getByText('Date of birth is required')).toBeInTheDocument();
    expect(screen.getByLabelText(/First name/)).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('validates a field when it loses focus', async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText(/Email/), 'not-an-email');
    await user.tab();
    expect(screen.getByText('Email must be valid')).toBeInTheDocument();
    expect(screen.queryByText('First name is required')).not.toBeInTheDocument();
  });

  it('rejects an invalid phone number', async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText(/Phone number/), '12345');
    await user.tab();
    expect(screen.getByText(/10-15 digits/, { selector: '.invalid-feedback' })).toBeInTheDocument();
  });

  it('submits valid values', async () => {
    const { onSubmit, user } = renderForm();
    await user.type(screen.getByLabelText(/First name/), 'Kiran');
    await user.type(screen.getByLabelText(/Last name/), 'Thorat');
    await user.type(screen.getByLabelText(/Email/), 'kiran@example.com');
    await user.type(screen.getByLabelText(/Phone number/), '+919876543210');
    await user.type(screen.getByLabelText(/Date of birth/), '1995-05-20');
    await user.selectOptions(screen.getByLabelText('Status'), 'INACTIVE');
    await user.type(screen.getByLabelText('Address'), 'Pune');
    await user.click(screen.getByRole('button', { name: 'Register customer' }));

    expect(onSubmit).toHaveBeenCalledWith({
      firstName: 'Kiran',
      lastName: 'Thorat',
      email: 'kiran@example.com',
      phoneNumber: '+919876543210',
      dateOfBirth: '1995-05-20',
      address: 'Pune',
      status: 'INACTIVE',
    });
  });

  it('shows field errors returned by the backend', () => {
    renderForm({ serverErrors: { email: 'Email already registered at bank' } });
    expect(screen.getByText('Email already registered at bank')).toBeInTheDocument();
  });

  it('pre-fills initial values for editing', () => {
    renderForm({
      initialValues: {
        firstName: 'Asha',
        lastName: 'Patil',
        email: 'asha@example.com',
        phoneNumber: '9876543210',
        dateOfBirth: '1990-01-01',
        address: '',
        status: 'BLOCKED',
      },
    });
    expect(screen.getByLabelText(/First name/)).toHaveValue('Asha');
    expect(screen.getByLabelText('Status')).toHaveValue('BLOCKED');
  });

  it('disables inputs and shows progress while submitting', () => {
    renderForm({ submitting: true });
    expect(screen.getByLabelText(/First name/)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
  });
});
