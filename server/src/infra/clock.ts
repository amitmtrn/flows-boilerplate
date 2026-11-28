/** Real clock. Exposed as the `clock` port so actions never read the time themselves. */
export const clock = {
    now: (): number => Date.now(),
    date: (): Date => new Date(),
    uptimeSeconds: (): number => Math.round(process.uptime()),
};
