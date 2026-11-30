import type { ReactNode } from 'react';
import { Badge } from '@/components/atoms/badge';
import { Card, CardContent } from '@/components/atoms/card';
import { Progress } from '@/components/atoms/progress';
import { cn } from '@/lib/utils';

interface BookingRowProps {
  /** Lets a flow find this row through the dom port (`data-flow-id`), e.g. to focus it. */
  flowId?: string;
  dateLabel: string;
  guestsLabel: string;
  note?: string | null;
  statusLabel: string;
  tone: 'pending' | 'held' | 'confirmed';
  /** 0..100 while a job runs for this row; omitted otherwise. */
  progress?: number;
  progressLabel?: string;
  action?: ReactNode;
}

const badgeVariant = { pending: 'outline', held: 'secondary', confirmed: 'default' } as const;

/**
 * Molecule: one booking, presentational only. Text arrives already translated and formatted;
 * the `action` slot lets the organism decide what the button does.
 */
export function BookingRow({ flowId, dateLabel, guestsLabel, note, statusLabel, tone, progress, progressLabel, action }: BookingRowProps) {
  return (
    <Card
      data-flow-id={flowId}
      tabIndex={-1}
      aria-busy={tone === 'pending' || progress !== undefined}
      className={cn('focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', tone === 'pending' && 'opacity-70')}
    >
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{dateLabel}</span>
              <Badge variant={badgeVariant[tone]}>{statusLabel}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{guestsLabel}</p>
            {note ? <p className="truncate text-sm text-muted-foreground">{note}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>

        {progress !== undefined ? (
          <div className="space-y-1">
            <Progress value={progress} aria-label={progressLabel} />
            {progressLabel ? <p className="text-xs text-muted-foreground">{progressLabel}</p> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
