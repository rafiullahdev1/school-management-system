/**
 * jest.config.js
 *
 * Uses next/jest to pick up Next.js's SWC transform, which handles:
 *   • The @/ module alias (mapped to the project root)
 *   • ESM → CJS transpilation
 *   • CSS/image mocks
 *
 * Run tests:
 *   npm test                 — all tests
 *   npm test -- --watch      — watch mode
 *   npm test -- --coverage   — coverage report
 *   npm test -- login        — filter by name
 */
const nextJest = require('next/jest');

const createJestConfig = nextJest({
  // Path to your Next.js app (where next.config.js lives)
  dir: './',
});

/** @type {import('jest').Config} */
const customConfig = {
  // Use Node.js environment — API routes don't need jsdom
  testEnvironment: 'node',

  // Explicit alias mapping (belt-and-suspenders alongside next/jest)
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },

  // Run this file after the test framework is installed in the environment
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],

  // Only pick up files under __tests__
  testMatch: ['**/__tests__/**/*.test.js'],

  // Coverage collection
  collectCoverageFrom: [
    'lib/**/*.js',
    'services/**/*.js',
    'middlewares/**/*.js',
    'models/**/*.js',
    // Exclude generated/config files
    '!lib/db.js',
    '!**/*.config.js',
    '!**/node_modules/**',
  ],

  // Show verbose output per test
  verbose: true,
};

module.exports = createJestConfig(customConfig);
