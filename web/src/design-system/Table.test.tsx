import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DataTable, type DataTableColumn } from './Table';

interface Candidate {
  id: number;
  name: string;
  stage: string;
}

const columns: DataTableColumn<Candidate>[] = [
  { key: 'name', header: 'Candidate', render: (row) => row.name },
  { key: 'stage', header: 'Stage', render: (row) => row.stage },
];

const rows: Candidate[] = [
  { id: 1, name: 'Ahmed Khan', stage: 'Documents Uploaded' },
  { id: 2, name: 'علی حسن', stage: 'زیر التواء' },
];

describe('DataTable', () => {
  it('renders a semantic table with translated headers and every row', () => {
    render(<DataTable columns={columns} rows={rows} getRowId={(row) => row.id} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Candidate' })).toBeInTheDocument();
    expect(screen.getByText('Ahmed Khan')).toBeInTheDocument();
    expect(screen.getByText('علی حسن')).toBeInTheDocument();
  });

  it('adds the classes rowClassName gives each row', () => {
    render(<DataTable columns={columns} rows={rows} getRowId={(row) => row.id} rowClassName={(row) => (row.id === 1 ? 'bg-brand-subtle' : undefined)} />);
    expect(screen.getByText('Ahmed Khan').closest('tr')).toHaveClass('bg-brand-subtle');
    expect(screen.getByText('علی حسن').closest('tr')).not.toHaveAttribute('class', expect.stringContaining('bg-brand-subtle'));
  });

  // global.css turns rows into cards on phones and shows each value next to this label.
  it('labels every cell with its column header for the phone card layout', () => {
    render(<DataTable columns={columns} rows={rows} getRowId={(row) => row.id} />);
    expect(screen.getByRole('table')).toHaveClass('data-table-cards');
    expect(screen.getByText('Documents Uploaded').closest('td')).toHaveAttribute('data-label', 'Stage');
    expect(screen.getByText('Ahmed Khan').closest('td')).toHaveAttribute('data-label', 'Candidate');
  });

  it('uses the dense phone list when asked, tagging each cell with its phone role', () => {
    const listColumns: DataTableColumn<Candidate>[] = [
      { ...columns[0], phone: 'title' },
      { ...columns[1], phone: 'aside' },
    ];
    render(<DataTable columns={listColumns} rows={rows} getRowId={(row) => row.id} phoneLayout="list" />);
    expect(screen.getByRole('table')).toHaveClass('data-table-list');
    expect(screen.getByText('Ahmed Khan').closest('td')).toHaveAttribute('data-phone', 'title');
    expect(screen.getByText('Documents Uploaded').closest('td')).toHaveAttribute('data-phone', 'aside');
  });

  it('renders the empty state instead of the table when there are no rows', () => {
    render(
      <DataTable
        columns={columns}
        rows={[]}
        getRowId={(row) => row.id}
        emptyState={<p>No candidates found</p>}
      />
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('No candidates found')).toBeInTheDocument();
  });

  it('puts a header line above a row, shaded with the row, and marks empty cells', () => {
    const withEmpty: DataTableColumn<Candidate>[] = [
      columns[0],
      { key: 'blank', header: 'Blank', render: () => null },
    ];
    render(
      <DataTable
        columns={withEmpty}
        rows={rows}
        getRowId={(row) => row.id}
        rowClassName={() => 'bg-brand-subtle'}
        rowHeader={(row, index) => (index === 0 ? <p>Group of {row.name}</p> : null)}
      />
    );
    const header = screen.getByText(`Group of ${rows[0].name}`).closest('tr') as HTMLElement;
    expect(header).toHaveClass('data-table-row-header', 'bg-brand-subtle');
    expect(header.querySelector('td')).toHaveAttribute('colspan', '2');
    expect(screen.queryAllByText(/^Group of/)).toHaveLength(1);
    expect(screen.getByText(rows[0].name).closest('tr')?.querySelectorAll('td[data-empty]')).toHaveLength(1);
  });
});
