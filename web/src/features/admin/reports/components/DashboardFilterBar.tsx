import { useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Card, Select } from '../../../../design-system';
import { useCountries, useCrafts, useProjects } from '../../candidates/hooks/useReferenceData';
import type { DashboardFilters } from '../../../../../../shared/adminReports/types';
import type { TFn } from './ReportTables';
import { RegisteredDateRangeInputs } from '../../shared/RegisteredDateRangeInputs';

/** Country/project/craft and registered (import batch) date-range filter row, scoping every dashboard section to matching candidates -- reuses the exact reference-data hooks and Select pattern CandidateListWorkspace.tsx's own filter row already established, not a second implementation. Shared across every admin dashboard (Admin/MPS/...) that accepts the same filter vocabulary, not duplicated per dashboard. */
export function DashboardFilterBar({
  filters,
  onChange,
  t,
}: {
  filters: DashboardFilters;
  onChange: (patch: Partial<DashboardFilters>) => void;
  t: TFn;
}) {
  const countriesQuery = useCountries();
  const projectsQuery = useProjects();
  const craftsQuery = useCrafts();
  const hasActiveFilters = Boolean(filters.countryCode || filters.projectCode || filters.craftCode || filters.registeredFrom || filters.registeredTo);
  // Phones start with the filters folded so the dashboard itself is on screen;
  // wider screens always show them.
  const [open, setOpen] = useState(false);

  return (
    <Card noPadding className="mb-4 p-4 sm:p-6">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="dashboard-filters"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-2 text-sm font-semibold text-brand sm:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {t(open ? 'adminDashboardHideFilters' : 'adminDashboardShowFilters')}
        </span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      <div id="dashboard-filters" className={`${open ? 'mt-4 grid' : 'hidden'} grid-cols-1 gap-4 sm:mt-0 sm:grid sm:grid-cols-2 lg:grid-cols-5`}>
        <Select
          label={t('adminCandidateListFilterCountryLabel')}
          value={filters.countryCode ?? ''}
          onChange={(event) => onChange({ countryCode: event.target.value || undefined })}
          options={[
            { value: '', label: t('adminCandidateListFilterAllCountries') },
            ...(countriesQuery.data ?? []).map((item) => ({ value: item.code, label: item.name })),
          ]}
        />
        <Select
          label={t('adminCandidateListFilterProjectLabel')}
          value={filters.projectCode ?? ''}
          onChange={(event) => onChange({ projectCode: event.target.value || undefined })}
          options={[
            { value: '', label: t('adminCandidateListFilterAllProjects') },
            ...(projectsQuery.data ?? []).map((item) => ({ value: item.code, label: item.name })),
          ]}
        />
        <Select
          label={t('adminCandidateListFilterCraftLabel')}
          value={filters.craftCode ?? ''}
          onChange={(event) => onChange({ craftCode: event.target.value || undefined })}
          options={[
            { value: '', label: t('adminCandidateListFilterAllCrafts') },
            ...(craftsQuery.data ?? []).map((item) => ({ value: item.code, label: item.name })),
          ]}
        />
        <RegisteredDateRangeInputs value={filters} onChange={onChange} t={t} />
      </div>
      {hasActiveFilters ? (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => onChange({ countryCode: undefined, projectCode: undefined, craftCode: undefined, registeredFrom: undefined, registeredTo: undefined })}
            className="text-sm font-medium text-brand hover:underline"
          >
            {t('adminCandidateListClearFilters')}
          </button>
        </div>
      ) : null}
    </Card>
  );
}
