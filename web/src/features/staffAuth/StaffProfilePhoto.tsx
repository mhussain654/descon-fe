import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { staffProfileClient } from '../../lib/staff-profile-client';
import { resolveDocumentAccessUrl } from '../../lib/resolveDocumentAccessUrl';
import { useLanguage } from '../../contexts/LanguageContext';
import { useStaffAuth } from '../../contexts/StaffAuthContext';

const queryKey = ['staff-profile-photo'] as const;

function initial(email: string) {
  return email.trim().charAt(0).toUpperCase() || '?';
}

export function StaffProfilePhoto() {
  const { t } = useLanguage();
  const { session } = useStaffAuth();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const photo = useQuery({ queryKey, queryFn: async () => (await staffProfileClient.getOwnPhotoUrl()) ?? null });
  const upload = useMutation({
    mutationFn: (file: File) => staffProfileClient.setOwnPhoto(file),
    onSuccess: (photoUrl) => {
      queryClient.setQueryData(queryKey, photoUrl);
      window.dispatchEvent(new CustomEvent('staff-profile-photo-changed', { detail: photoUrl }));
    },
  });
  const remove = useMutation({
    mutationFn: () => staffProfileClient.removeOwnPhoto(),
    onSuccess: () => {
      queryClient.setQueryData(queryKey, null);
      window.dispatchEvent(new CustomEvent('staff-profile-photo-changed', { detail: null }));
    },
  });

  if (!session) return null;
  const resolvedPhoto = photo.data
    ? resolveDocumentAccessUrl(photo.data, import.meta.env.VITE_API_BASE_URL ?? '')
    : null;
  const busy = upload.isPending || remove.isPending;

  return (
    <div className="flex flex-wrap items-center gap-4">
      {resolvedPhoto ? (
        <img src={resolvedPhoto} alt={t('staffProfilePhotoAlt')} className="h-20 w-20 rounded-full object-cover" />
      ) : (
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-brand text-2xl font-semibold text-brand-on" aria-hidden="true">
          {initial(session.email)}
        </span>
      )}
      <div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-brand-on disabled:opacity-50">
            <Camera className="h-4 w-4" aria-hidden="true" />
            {t('staffProfilePhotoChange')}
          </button>
          {resolvedPhoto ? (
            <button type="button" disabled={busy} onClick={() => remove.mutate()} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-danger disabled:opacity-50">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('staffProfilePhotoRemove')}
            </button>
          ) : null}
        </div>
        <p className="mt-2 text-xs text-text-secondary">{t('staffProfilePhotoHelp')}</p>
        {(upload.isError || remove.isError || photo.isError) ? <p role="alert" className="mt-1 text-sm text-danger">{t('staffProfilePhotoError')}</p> : null}
      </div>
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={t('staffProfilePhotoInput')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload.mutate(file);
          event.target.value = '';
        }}
      />
    </div>
  );
}
