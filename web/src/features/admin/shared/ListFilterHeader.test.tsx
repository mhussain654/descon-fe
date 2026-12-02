import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ListFilterHeader } from './ListFilterHeader';

describe('ListFilterHeader', () => {
  it('shows the title, a Sort by control and the Advanced filters button', () => {
    const onSort = vi.fn();
    const onToggle = vi.fn();
    render(
      <ListFilterHeader
        title="Filters"
        description="Narrow the list"
        sort={{ label: 'Sort by', value: '', options: [{ value: '', label: 'Newest first' }, { value: 'created_at', label: 'Oldest first' }], onChange: onSort }}
        advanced={{ label: 'Advanced filters', open: false, onToggle, controls: 'more' }}
      />
    );

    expect(screen.getByRole('heading', { name: 'Filters' })).toBeInTheDocument();
    expect(screen.getByText('Narrow the list')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'created_at' } });
    expect(onSort).toHaveBeenCalledWith('created_at');

    const button = screen.getByRole('button', { name: 'Advanced filters' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('aria-controls', 'more');
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalled();
  });

  it('leaves out the controls a list does not have', () => {
    render(<ListFilterHeader title="Filters" />);

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
