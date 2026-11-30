/** Real clock. Exposed as the `clock` port so actions never read the time or set timers themselves. */
export const clock = {
    now: (): number => Date.now(),
    date: (): Date => new Date(),
    uptimeSeconds: (): number => Math.round(process.uptime()),
    /** Also used by @codeinkit/flows-hoa for the retry backoff when it is present on `unsafe.clock`. */
    sleep: (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); }),
    /** Calls `fn` every `ms` until the returned function is called. Never keeps the process alive. */
    every: (ms: number, fn: () => void): (() => void) => {
        const timer = setInterval(fn, ms);
        timer.unref();
        return () => clearInterval(timer);
    },
};
