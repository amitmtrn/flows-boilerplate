/** Jest config: offline unit tests. Aliases mirror tsconfig.json `paths`. */
module.exports = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    roots: ['<rootDir>/tests'],
    testMatch: ['**/*.test.ts'],
    moduleNameMapper: {
        '^@actions/(.*)$': '<rootDir>/src/actions/$1',
        '^@infra/(.*)$': '<rootDir>/src/infra/$1',
        '^@lib/(.*)$': '<rootDir>/src/lib/$1',
        '^@type/(.*)$': '<rootDir>/src/types/$1',
    },
    transform: {
        '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tests/tsconfig.json', diagnostics: true }],
    },
    setupFiles: ['<rootDir>/tests/support/setupEnv.ts'],
};
