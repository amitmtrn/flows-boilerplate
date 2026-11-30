import type { ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/atoms/card';
import { AppShell } from '@/components/templates/AppShell';

interface BookingLayoutProps {
  title: string;
  formTitle: string;
  listTitle: string;
  form: ReactNode;
  list: ReactNode;
}

/** Template: layout only. Two slots (form, list) side by side on wide screens, stacked on narrow ones. */
export function BookingLayout({ title, formTitle, listTitle, form, list }: BookingLayoutProps) {
  return (
    <AppShell title={title}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{formTitle}</CardTitle>
          </CardHeader>
          <CardContent>{form}</CardContent>
        </Card>

        <section className="space-y-3" aria-label={listTitle}>
          <h2 className="text-lg font-semibold tracking-tight">{listTitle}</h2>
          {list}
        </section>
      </div>
    </AppShell>
  );
}
