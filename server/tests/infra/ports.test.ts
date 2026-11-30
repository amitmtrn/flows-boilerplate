import { buildPorts } from '@infra/ports';

describe('buildPorts', () => {
    it('builds every port without a database', () => {
        const ports = buildPorts();
        expect(Object.keys(ports).sort()).toEqual(['clock', 'config', 'db', 'firebase', 'idempotency', 'ids', 'jobs', 'log', 'models']);
        expect(typeof ports.log.warn).toBe('function');
        expect(typeof ports.clock.date).toBe('function');
        expect(typeof ports.firebase.verifyIdToken).toBe('function');
        expect(typeof ports.config.port).toBe('function');
    });

    it('reports readyState 0 (disconnected)', () => {
        expect(buildPorts().db.readyState()).toBe(0);
    });

    it('compiles the Note, Account and Booking models', () => {
        const { models } = buildPorts();
        expect(models.Booking.modelName).toBe('Booking');
        expect(models.Note.modelName).toBe('Note');
        expect(models.Account.modelName).toBe('Account');
    });

    it('can be built twice without an OverwriteModelError and reuses the models', () => {
        const first = buildPorts();
        expect(() => buildPorts()).not.toThrow();
        expect(buildPorts().models.Note).toBe(first.models.Note);
    });

    it('generates distinct uuids and a real clock', () => {
        const { ids, clock } = buildPorts();
        expect(ids.uuid()).not.toBe(ids.uuid());
        expect(clock.date()).toBeInstanceOf(Date);
    });
});
