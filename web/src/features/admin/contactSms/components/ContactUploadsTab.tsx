import { useRef, useState, type FormEvent } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { useLanguage } from '../../../../contexts/LanguageContext';
import { Badge, Button, Card, DataTable, Dialog, DialogContent, EmptyState, Input, Pagination, Select, ValidationMessage, type DataTableColumn } from '../../../../design-system';
import type { ContactImport, ContactImportRow, ImportRowStatus } from '../../../../lib/admin-contact-sms-client';
import { formatDate, formatNumber } from '../../../../../../shared/i18n/locale';
import type { TranslationKey } from '../../../../../../shared/i18n/translations';
import { staffActorLabel } from '../../../../../../shared/staffActors/staffActor';
import { QueryStateView } from '../../bulkCalls/components/QueryStateView';
import { useContactGroups, useContactImports, useImportRows, useUploadContacts } from '../hooks/useContactSms';
import { contactSmsErrorMessage } from './ContactGroupsTab';

const NEW_GROUP = '__new__';

export const ROW_ERROR_KEYS: Record<NonNullable<ContactImportRow['errorCode']>, TranslationKey> = {
  mobile_number_missing: 'adminContactSmsErrorMissing',
  mobile_number_invalid: 'adminContactSmsErrorInvalid',
  duplicate_mobile_number: 'adminContactSmsErrorDuplicate',
};

/**
 * Uploads: add an Excel or CSV file's numbers to the contact book and into a
 * group -- an existing one or a new one named here -- then the recent uploads,
 * each with its row report (which rows were left out and why).
 */
export function ContactUploadsTab({ onOpenGroup }: { onOpenGroup: (id: string) => void }) {
  const { t, language } = useLanguage();
  const groups = useContactGroups();
  const imports = useContactImports();
  const upload = useUploadContacts();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [groupChoice, setGroupChoice] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [uploaded, setUploaded] = useState<ContactImport | null>(null);
  const [report, setReport] = useState<ContactImport | null>(null);
  const number = (value: number) => formatNumber(value, language);

  const choosingNew = groupChoice === NEW_GROUP || (groups.isSuccess && (groups.data ?? []).length === 0);
  const groupReady = choosingNew ? newGroupName.trim() !== '' : groupChoice !== '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!file || !groupReady) return;
    setUploaded(null);
    upload.mutate(
      { file, group: choosingNew ? { groupName: newGroupName.trim() } : { groupId: groupChoice } },
      {
        onSuccess: (result) => {
          setUploaded(result);
          setFile(null);
          setNewGroupName('');
          if (fileInput.current) fileInput.current.value = '';
        },
      }
    );
  };

  const columns: DataTableColumn<ContactImport>[] = [
    { key: 'file', header: t('adminContactSmsColumnFile'), render: (item) => <span className="font-medium text-text-primary">{item.sourceFilename}</span> },
    {
      key: 'group',
      header: t('adminContactSmsColumnGroup'),
      render: (item) =>
        item.group.id ? (
          <button type="button" onClick={() => onOpenGroup(item.group.id as string)} className="text-brand hover:underline">
            {item.group.name}
          </button>
        ) : (
          <span className="text-text-tertiary">{item.group.name}</span>
        ),
    },
    { key: 'valid', header: t('adminContactSmsColumnValid'), render: (item) => number(item.validRows) },
    { key: 'invalid', header: t('adminContactSmsColumnInvalid'), render: (item) => number(item.invalidRows) },
    { key: 'new', header: t('adminContactSmsColumnNew'), render: (item) => number(item.newContacts) },
    { key: 'by', header: t('adminContactSmsColumnBy'), render: (item) => (item.createdBy ? staffActorLabel(item.createdBy, t) : '—') },
    { key: 'at', header: t('adminContactSmsColumnUploaded'), render: (item) => formatDate(item.createdAt, language, { dateStyle: 'medium', timeStyle: 'short' }) },
    {
      key: 'report',
      header: t('adminContactSmsColumnActions'),
      render: (item) => (
        <Button size="sm" variant="outline" onClick={() => setReport(item)}>
          {t('adminContactSmsViewReport')}
        </Button>
      ),
    },
  ];

  return (
    <>
      <Card className="mb-5 p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-subtle text-brand">
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-semibold text-text-primary">{t('adminContactSmsUploadTitle')}</h2>
            <p className="text-xs text-text-secondary">{t('adminContactSmsUploadDescription')}</p>
          </div>
        </div>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="block text-sm text-text-primary">
              <span className="mb-1.5 block font-medium">{t('adminContactSmsFileLabel')}</span>
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                className="block w-full rounded-lg border border-border bg-background p-2 text-sm file:me-3 file:rounded-md file:border-0 file:bg-brand-subtle file:px-3 file:py-1.5 file:font-medium file:text-brand"
              />
            </label>
            <Select
              label={t('adminContactSmsGroupLabel')}
              value={choosingNew ? NEW_GROUP : groupChoice}
              onChange={(event) => setGroupChoice(event.target.value)}
              options={[
                ...((groups.data ?? []).length > 0 ? [{ value: '', label: t('adminContactSmsChooseGroup') }] : []),
                ...(groups.data ?? []).map((group) => ({ value: group.id, label: group.name })),
                { value: NEW_GROUP, label: t('adminContactSmsNewGroupOption') },
              ]}
            />
            {choosingNew ? (
              <Input
                label={t('adminContactSmsGroupNameLabel')}
                placeholder={t('adminContactSmsGroupNamePlaceholder')}
                value={newGroupName}
                maxLength={80}
                onChange={(event) => setNewGroupName(event.target.value)}
              />
            ) : null}
          </div>
          <p className="text-xs text-text-secondary">{t('adminContactSmsColumnsHint')}</p>
          <Button type="submit" disabled={!file || !groupReady} loading={upload.isPending}>
            <Upload className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t('adminContactSmsUploadAction')}
          </Button>
          {upload.error ? <ValidationMessage tone="error">{contactSmsErrorMessage(upload.error, t)}</ValidationMessage> : null}
          {uploaded ? (
            <p role="status" className="text-sm text-text-primary">
              {t('adminContactSmsUploaded')} <strong>{uploaded.sourceFilename}</strong> → {uploaded.group.name}: {number(uploaded.validRows)}{' '}
              {t('adminContactSmsColumnValid').toLowerCase()} ({number(uploaded.newContacts)} {t('adminContactSmsColumnNew').toLowerCase()}),{' '}
              {number(uploaded.invalidRows)} {t('adminContactSmsColumnInvalid').toLowerCase()}
            </p>
          ) : null}
        </form>
      </Card>

      <h2 className="mb-3 px-1 font-semibold text-text-primary">{t('adminContactSmsListsTitle')}</h2>
      <QueryStateView query={imports}>
        {(imports.data ?? []).length === 0 ? (
          <EmptyState title={t('adminContactSmsNoListsTitle')} description={t('adminContactSmsNoListsDescription')} />
        ) : (
          <Card noPadding className="min-w-0 overflow-hidden">
            <DataTable columns={columns} rows={imports.data ?? []} getRowId={(item) => item.id} />
          </Card>
        )}
      </QueryStateView>

      <ImportReportDialog item={report} onClose={() => setReport(null)} />
    </>
  );
}

/** One upload's rows, left-out ones first shown, with why. */
function ImportReportDialog({ item, onClose }: { item: ContactImport | null; onClose: () => void }) {
  const { t, language } = useLanguage();
  const [status, setStatus] = useState<ImportRowStatus | ''>('invalid');
  const [page, setPage] = useState(1);
  const rows = useImportRows(item?.id ?? null, status, page);

  const columns: DataTableColumn<ContactImportRow>[] = [
    { key: 'row', header: t('adminContactSmsColumnRow'), render: (row) => formatNumber(row.rowNumber, language) },
    { key: 'mobile', header: t('adminContactSmsColumnMobile'), render: (row) => <span dir="ltr">{row.mobileNumber || '—'}</span> },
    { key: 'name', header: t('adminContactSmsColumnName'), render: (row) => row.fullName ?? '—' },
    {
      key: 'status',
      header: t('adminContactSmsColumnStatus'),
      render: (row) =>
        row.status === 'valid' ? (
          <Badge tone="success">{t('adminContactSmsStatusValid')}</Badge>
        ) : (
          <Badge tone="danger">{row.errorCode ? t(ROW_ERROR_KEYS[row.errorCode]) : t('adminContactSmsStatusInvalid')}</Badge>
        ),
    },
  ];

  return (
    <Dialog open={item !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent title={item?.sourceFilename ?? ''} description={t('adminContactSmsReportDescription')} closeLabel={t('dsClose')}>
        <div className="mb-3 sm:w-56">
          <Select
            label={t('adminContactSmsColumnStatus')}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ImportRowStatus | '');
              setPage(1);
            }}
            options={[
              { value: 'invalid', label: t('adminContactSmsStatusInvalid') },
              { value: 'valid', label: t('adminContactSmsStatusValid') },
              { value: '', label: t('adminContactSmsShowAll') },
            ]}
          />
        </div>
        <QueryStateView query={rows}>
          {(rows.data?.rows ?? []).length === 0 ? (
            <EmptyState title={t('adminContactSmsNoContactsTitle')} description={t('adminContactSmsNoContactsDescription')} />
          ) : (
            <div className="max-h-[50vh] overflow-auto">
              <DataTable columns={columns} rows={rows.data?.rows ?? []} getRowId={(row) => String(row.rowNumber)} />
            </div>
          )}
          {rows.data && rows.data.pagination.totalPages > 1 ? (
            <div className="mt-3">
              <Pagination page={rows.data.pagination.page} pageCount={rows.data.pagination.totalPages} onPageChange={setPage} previousLabel={t('dsPreviousPage')} nextLabel={t('dsNextPage')} />
            </div>
          ) : null}
        </QueryStateView>
      </DialogContent>
    </Dialog>
  );
}
