import classNames from 'classnames';
import type { ReactNode } from 'react';

export interface StatTileProps {
  value: ReactNode;
  /** Already-translated label -- design-system components never call useLanguage()/own copy (see README.md); callers pass `t(key)` themselves. */
  label: string;
  className?: string;
  labelClassName?: string;
  /** Optional leading icon (a lucide-react element), shown in a small badge above the value. Rendered with no explicit color of its own, so it inherits whatever tone `className` sets (e.g. `text-success-emphasis`) via `currentColor`, the same way the value number already does. */
  icon?: ReactNode;
  /** Optional small trend chart (e.g. ReportCharts.tsx's `Sparkline`), rendered below the label. Purely supplementary -- `value`/`label` stay the accessible content, additive to `icon` and not a breaking change for any existing caller. */
  trend?: ReactNode;
}

/**
 * Small value/label stat tile, promoted from its original local/unexported
 * home in web/src/app/documents/page.jsx (candidate document checklist
 * counts) for reuse across the Admin/MPS/Management dashboards (MPS-801/
 * 802/803), which need the same tile three times over. Callers there and
 * here both pass an already-translated `label`, unlike the original which
 * took a `labelKey` and called `useLanguage()` itself -- fixed during this
 * promotion to match every other design-system component's convention.
 */
// text-text-secondary, not the previous hardcoded text-black: this tile is
// used inside admin dashboards, which now support a dark theme (see
// StaffShell's theme toggle) -- a hardcoded black label would stay black
// (near-invisible) against a dark card. text-text-secondary is also the
// same "muted supporting text" token CardDescription already uses, matching
// this label's role under a big stat number.
// On phones the icon sits beside the number (not above it) with less padding,
// so a two-per-row grid of tiles stays short; wider screens keep the centred
// stacked tile.
export function StatTile({ value, label, className, labelClassName = 'text-text-secondary', icon, trend }: StatTileProps) {
  return (
    <div className={classNames('flex flex-1 flex-wrap items-center gap-x-2.5 rounded-xl border border-black/5 p-3 text-start transition-shadow hover:shadow-sm sm:block sm:p-4 sm:text-center', className)}>
      {icon ? (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-current/10 sm:mx-auto sm:mb-1.5 [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="text-2xl font-bold tracking-tight sm:text-3xl">{value}</div>
        <div className={classNames('mt-0.5 text-xs font-medium', labelClassName)}>{label}</div>
      </div>
      {trend ? <div className="mt-2 basis-full">{trend}</div> : null}
    </div>
  );
}
