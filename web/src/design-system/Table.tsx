// Re-uses @lshay/ui's shadcn table primitives (already an installed
// dependency, already themed via our CSS variables) rather than hand-rolling
// table markup. Its outer `overflow-auto` wrapper is the small-screen
// strategy AGENTS.md asks for ("controlled scrolling").
import classNames from 'classnames';
import {
  Table as TableRoot,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@lshay/ui/components/default/table';
import { Fragment, type ReactNode } from 'react';

export { TableBody, TableCell, TableHead, TableHeader, TableRoot, TableRow };

export interface DataTableColumn<T> {
  key: string;
  /** Already-translated column header. */
  header: string;
  render: (row: T) => ReactNode;
  headerClassName?: string;
  cellClassName?: string;
  /**
   * Where the cell goes in the phone `list` layout: `title` (top left),
   * `aside` (right), `meta` (small line under the title) or `hidden`.
   * Ignored by the default `cards` layout.
   */
  phone?: 'title' | 'aside' | 'meta' | 'hidden';
  /**
   * In the phone `cards` layout, shows the cell across the whole card with no
   * "column:" label, e.g. for a row of action buttons.
   */
  phoneFullWidth?: boolean;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string | number;
  /** Rendered instead of the table when `rows` is empty, e.g. an EmptyState. */
  emptyState?: ReactNode;
  /**
   * How rows look on phones: `cards` (default) stacks every column as
   * "column: value" lines; `list` is a dense one-tap row built from the
   * columns' `phone` roles, for long lists people scan for one entry.
   */
  phoneLayout?: 'cards' | 'list';
  /** Makes the complete row an accessible keyboard/click target. */
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  /** Extra classes for a row, e.g. to shade rows that belong together. */
  rowClassName?: (row: T, index: number) => string | undefined;
  /**
   * A full-width line shown above a row when it returns content, e.g. the
   * heading of a group of rows. It takes the row's `rowClassName`, so the two
   * look like one block.
   */
  rowHeader?: (row: T, index: number) => ReactNode;
}

// A tinted, small-caps header row -- the "modern SaaS table" treatment
// referenced by this redesign's Admindek/Tailboard sources -- reads better
// than the browser-default header row shadcn's table.mjs ships with. Set
// here, once, so every one of the 8 admin list pages built on DataTable
// picks it up automatically (Phase 2 of the admin portal redesign: "restyle
// shared chrome once, apply consistently").
const HEADER_ROW_CLASSNAME = 'bg-surface-sunken/60 hover:bg-surface-sunken/60';
const HEADER_CELL_CLASSNAME = 'text-xs font-semibold uppercase tracking-wide text-text-secondary';

/**
 * Generic data table: columns + rows in, a table (or empty state) out. On
 * phones (`data-table-cards` in global.css) each row shows as a card of
 * "column: value" lines instead of a sideways-scrolling table, using each
 * cell's `data-label`; the first column is the card's title.
 */
export function DataTable<T>({ columns, rows, getRowId, emptyState, phoneLayout = 'cards', onRowClick, rowLabel, rowClassName, rowHeader }: DataTableProps<T>) {
  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <TableRoot className={phoneLayout === 'list' ? 'data-table-list' : 'data-table-cards'}>
      <TableHeader>
        <TableRow className={HEADER_ROW_CLASSNAME}>
          {columns.map((column) => (
            <TableHead key={column.key} className={classNames(HEADER_CELL_CLASSNAME, column.headerClassName)}>
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => {
          const header = rowHeader?.(row, index);
          return (
            <Fragment key={getRowId(row)}>
              {header ? (
                <TableRow className={classNames('data-table-row-header', rowClassName?.(row, index)) || undefined}>
                  <TableCell colSpan={columns.length} data-label="">
                    {header}
                  </TableCell>
                </TableRow>
              ) : null}
              <TableRow
                role={onRowClick ? 'link' : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={onRowClick ? rowLabel?.(row) : undefined}
                className={classNames(
                  onRowClick && 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  rowClassName?.(row, index)
                ) || undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  onRowClick(row);
                } : undefined}
              >
                {columns.map((column) => {
                  const content = column.render(row);
                  // A cell with nothing in it is not shown as an empty "label:" line on phones.
                  const empty = content === null || content === undefined || content === false;
                  return (
                    <TableCell key={column.key} className={column.cellClassName} data-label={column.header} data-phone={column.phone} data-phone-full={column.phoneFullWidth ? '' : undefined} data-empty={empty ? '' : undefined}>
                      {content}
                    </TableCell>
                  );
                })}
              </TableRow>
            </Fragment>
          );
        })}
      </TableBody>
    </TableRoot>
  );
}
