import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Determinate progress bar. The native <progress> element carries the semantics (role, value)
 * and needs no inline width: its bar is styled through the vendor pseudo-elements.
 */
const Progress = React.forwardRef<HTMLProgressElement, React.ComponentProps<'progress'>>(
  ({ className, max = 100, ...props }, ref) => (
    <progress
      ref={ref}
      max={max}
      className={cn(
        'h-2 w-full appearance-none overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary [&::-webkit-progress-value]:transition-all',
        className,
      )}
      {...props}
    />
  ),
);
Progress.displayName = 'Progress';

export { Progress };
