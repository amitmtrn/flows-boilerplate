/** The `nav` port: react-router's data router, usable outside React (`router.navigate`). */
import type { Ports } from './unsafe';

export function createNavPort(navigate: (to: string | number) => unknown): Ports['nav'] {
  return {
    go: (path) => { void navigate(path); },
    back: () => { void navigate(-1); },
  };
}
