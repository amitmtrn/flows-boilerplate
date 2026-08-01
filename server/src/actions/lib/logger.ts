/**
 * Winston logger.
 *
 * `src/actions/lib/` is the documented exception to the four-primitive rule (see ARCHITECTURE.md):
 * it holds non-action modules that actions depend on. A logger is a singleton, not a step in a
 * pipeline, so it cannot be an action.
 *
 * Human-readable output locally; single-line JSON in production so log shippers can parse it.
 */
import winston from 'winston';

const SENSITIVE_KEYS = /^(authorization|password|token|secret|apikey|api_key|privatekey|private_key)$/i;

/**
 * Replaces sensitive values on a CLONE, so live objects referenced in a log payload are never
 * mutated. Mutating the `info` object in place (rather than returning a new one) keeps Winston's
 * Symbol-keyed properties intact for the downstream formatters.
 */
function redact(value: unknown, depth = 0): unknown {
    if (depth > 6 || value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));

    const result: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
        result[key] = SENSITIVE_KEYS.test(key) ? '[redacted]' : redact(nested, depth + 1);
    }
    return result;
}

const redactFormat = winston.format((info) => {
    for (const key of Object.keys(info)) {
        (info as any)[key] = redact((info as any)[key]);
    }
    return info;
});

const isProduction = process.env.NODE_ENV === 'production';

const developmentFormat = winston.format.combine(
    winston.format.timestamp({ format: 'HH:mm:ss' }),
    redactFormat(),
    winston.format.colorize(),
    winston.format.printf(({ level, message, timestamp, ...meta }) => {
        const text = typeof message === 'object' ? JSON.stringify(message) : message;
        const rest = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
        return `${timestamp} [${level}] ${text}${rest}`;
    }),
);

const productionFormat = winston.format.combine(
    winston.format.timestamp(),
    redactFormat(),
    winston.format.json(),
);

export const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
    format: isProduction ? productionFormat : developmentFormat,
    transports: [new winston.transports.Console()],
});

export default logger;
