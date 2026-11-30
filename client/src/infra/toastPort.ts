/** The `toast` port: sonner + i18n. Actions pass a translation KEY, never display text. */
import { toast } from 'sonner';
import i18n from '@/i18n/config';
import type { Ports } from './unsafe';

export function createToastPort(): Ports['toast'] {
  return {
    show(key, tone = 'info', params) {
      const message = String(i18n.t(key, { ...params }));
      if (tone === 'success') toast.success(message);
      else if (tone === 'error') toast.error(message);
      else toast(message);
    },
  };
}
