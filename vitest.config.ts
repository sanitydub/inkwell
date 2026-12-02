import { defineConfig } from 'vitest/config';

// Tests live in tests/. Unit tests import code from src/lib directly; API tests start the built
// app (npm run build) with a throwaway database and talk to it over HTTP, the way the browser does.
export default defineConfig({
	test: {
		include: ['tests/**/*.test.ts'],
		globalSetup: ['tests/setup/server.ts'],
		// API test files share one server, so run them one after another.
		fileParallelism: false,
		testTimeout: 20_000
	}
});
