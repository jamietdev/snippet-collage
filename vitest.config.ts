import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Tests run in headless Chromium, so IndexedDB, canvas and createImageBitmap
// are the real thing. `npm test` runs them once; `npx vitest` watches.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
})
