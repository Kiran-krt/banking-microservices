import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from './ConfirmDialog';
import { Pagination } from './Pagination';
import { DataSourceBadge } from './DataSourceBadge';
import { ErrorAlert } from './ErrorAlert';
import { ApiError } from '../../services/api';

describe('ConfirmDialog', () => {
  const setup = (busy = false) => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        show
        title="Delete customer"
        message="Are you sure?"
        confirmLabel="Delete"
        variant="danger"
        busy={busy}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    return { onConfirm, onCancel, user: userEvent.setup() };
  };

  it('renders an accessible dialog with focus on Cancel', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Delete customer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('calls onConfirm and onCancel', async () => {
    const { onConfirm, onCancel, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('closes on Escape', async () => {
    const { onCancel, user } = setup();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('disables buttons while busy', () => {
    setup(true);
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('renders nothing when hidden', () => {
    render(<ConfirmDialog show={false} title="x" message="y" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Pagination', () => {
  it('shows the range and changes page', async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={1} totalPages={3} totalElements={25} size={10} onPageChange={onPageChange} />);
    expect(screen.getByText('Showing 11-20 of 25')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('aria-current', 'page');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await user.click(screen.getByRole('button', { name: '3' }));
    expect(onPageChange.mock.calls).toEqual([[2], [0], [2]]);
  });

  it('disables Previous on the first page and Next on the last', () => {
    const { rerender } = render(
      <Pagination page={0} totalPages={2} totalElements={15} size={10} onPageChange={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    rerender(<Pagination page={1} totalPages={2} totalElements={15} size={10} onPageChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('renders nothing when there are no results', () => {
    const { container } = render(
      <Pagination page={0} totalPages={0} totalElements={0} size={10} onPageChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('DataSourceBadge and ErrorAlert', () => {
  it('labels live and sample data clearly', () => {
    render(
      <>
        <DataSourceBadge source="live" />
        <DataSourceBadge source="sample" />
      </>,
    );
    expect(screen.getByText('Live data')).toBeInTheDocument();
    expect(screen.getByText('Sample data')).toBeInTheDocument();
  });

  it('shows the reference ID and a retry button', async () => {
    const onRetry = vi.fn();
    render(<ErrorAlert error={new ApiError(500, 'Server problem', {}, 'abc-123')} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Server problem');
    expect(screen.getByText('Reference ID: abc-123')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /Retry/ }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
