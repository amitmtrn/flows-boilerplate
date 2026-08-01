import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SpinnerProps {
  className?: string;
  label?: string;
}

export function Spinner({ className, label }: SpinnerProps) {
  return (
    <Loader2
      role="status"
      aria-label={label ?? 'Loading'}
      className={cn('h-4 w-4 animate-spin', className)}
    />
  );
}
