import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** The only way class names should be composed — merges Tailwind conflicts correctly. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
