/**
 * Jest configuration for ES Module Node.js backend tests.
 * Uses mongodb-memory-server so API tests run without needing an external MongoDB daemon.
 */
export default {
  testEnvironment: 'node',
  transform: {},
  testMatch: ['**/tests/**/*.test.js'],
  verbose: true,
};
