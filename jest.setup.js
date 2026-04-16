/**
 * jest.setup.js
 *
 * Runs once after the Jest test framework is installed in each test environment.
 * Configured via setupFilesAfterFramework in jest.config.js.
 */

// ─── Global mock resets ───────────────────────────────────────────────────────

// Clear all mock call history and instances between tests so that assertions
// in one test don't leak into the next.
afterEach(() => {
  jest.clearAllMocks();
});

// ─── Suppress noisy console output during tests ───────────────────────────────

// API error handler and audit log helper both console.error on failures.
// Suppress these during test runs unless explicitly spied on.
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterAll(() => {
  console.error.mockRestore?.();
  console.warn.mockRestore?.();
});
