import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** Warm: it needs the user, until they act. Late: the same, overdue. Work: NorthList is on it. */
export type EdgeTone = 'warm' | 'late' | 'work';

/**
 * A light that runs round a box (owner, 30 Nov 2026, mock `NEXTSTEP-mock/light.html`): `on`
 * while the step needs the user or the work runs, off once they act or it is done. The box (the
 * one child) keeps its own background; the halo sits behind it and the ring on its edge. Give
 * the radius here (`className`), the child takes it. The CSS is `.edge-light` in index.css.
 */
export function EdgeLight({
  tone,
  on,
  halo = true,
  className,
  children,
}: {
  tone: EdgeTone;
  on: boolean;
  /** Off for see-through glass, where the halo would shine through the box itself. */
  halo?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('edge-light', className)} data-tone={tone} data-lit={on ? '' : undefined}>
      {on && halo && <span aria-hidden="true" className="edge-light-halo" />}
      {children}
      {on && <span aria-hidden="true" className="edge-light-ring" />}
    </div>
  );
}
