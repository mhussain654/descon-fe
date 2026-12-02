import { Send } from 'lucide-react';
import type { ReactNode } from 'react';

/** The blue page header the Contact SMS pages share. */
export function ContactSmsHero({ eyebrow, title, subtitle, children }: { eyebrow: string; title: string; subtitle: string; children?: ReactNode }) {
  return (
    <div className="admin-page-hero relative mb-5 overflow-hidden rounded-2xl bg-brand shadow-md">
      <div aria-hidden="true" className="absolute -right-14 -top-20 h-52 w-52 rounded-full border-[28px] border-white/10" />
      <div className="relative flex flex-col gap-4 px-6 py-7 sm:flex-row sm:items-center sm:justify-between lg:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
            <Send className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 max-w-3xl">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-white/70">{eyebrow}</p>
            <h1 className="break-words text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h1>
            <p className="mt-1 text-sm leading-6 text-white/80">{subtitle}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
