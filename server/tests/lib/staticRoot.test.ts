import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pickStaticRoot } from '@lib/staticRoot';

const SERVER = path.join(__dirname, '..', '..');
const REPO = path.join(SERVER, '..');

describe('pickStaticRoot', () => {
    const only = (...present: string[]) => (dir: string) => present.includes(dir);

    it('serves the built SPA when it has an index.html', () => {
        expect(pickStaticRoot(['spa', 'static'], only('spa', 'static'))).toBe('spa');
    });

    it('falls back to the placeholder when no client build exists', () => {
        expect(pickStaticRoot(['spa', 'static'], only('static'))).toBe('static');
    });

    it('returns the last candidate when nothing has an index.html', () => {
        expect(pickStaticRoot(['spa', 'static'], only())).toBe('static');
    });

    it('rejects an empty candidate list', () => {
        expect(() => pickStaticRoot([], only())).toThrow('at least one candidate');
    });

    it('resolves against real folders', () => {
        const base = fs.mkdtempSync(path.join(os.tmpdir(), 'static-root-'));
        try {
            const spa = path.join(base, 'spa');
            const placeholder = path.join(base, 'static');
            const hasIndex = (dir: string) => fs.existsSync(path.join(dir, 'index.html'));
            fs.mkdirSync(placeholder);
            fs.writeFileSync(path.join(placeholder, 'index.html'), 'placeholder');
            expect(pickStaticRoot([spa, placeholder], hasIndex)).toBe(placeholder);

            fs.mkdirSync(spa);
            expect(pickStaticRoot([spa, placeholder], hasIndex)).toBe(placeholder);

            fs.writeFileSync(path.join(spa, 'index.html'), 'spa');
            expect(pickStaticRoot([spa, placeholder], hasIndex)).toBe(spa);
        } finally {
            fs.rmSync(base, { recursive: true, force: true });
        }
    });
});

/** A build must never write into a tracked folder: these pin the wiring that guarantees it. */
describe('the build leaves tracked files alone', () => {
    const read = (...parts: string[]) => fs.readFileSync(path.join(REPO, ...parts), 'utf8');

    it('keeps the committed placeholder in server/static', () => {
        expect(read('server', 'static', 'index.html')).toContain('The client has not been built yet');
    });

    it('no client script builds into the server folder', () => {
        const scripts: Record<string, string> = JSON.parse(read('client', 'package.json')).scripts;
        for (const [name, command] of Object.entries(scripts)) {
            expect(`${name}: ${command}`).not.toMatch(/--outDir|\.\.\/server/);
        }
    });

    it('the root build copies the client build into the untracked server/dist/spa', () => {
        const build = read('scripts', 'build.mjs');
        expect(build).toContain("join(ROOT, 'client', 'dist')");
        expect(build).toContain("join(ROOT, 'server', 'dist', 'spa')");
        expect(build).not.toContain("'static'");
    });

    it('index.ts prefers the built SPA over the placeholder', () => {
        const entry = read('server', 'index.ts');
        expect(entry).toMatch(/pickStaticRoot\(\s*\[path\.join\(__dirname, 'spa'\), path\.join\(__dirname, 'static'\)\]/);
    });
});
