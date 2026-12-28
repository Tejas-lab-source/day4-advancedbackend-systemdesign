import { defineConfig } from '@playwright/test';

// Each worker gets its own page server and signaling port, so tests can run side by side
// even though every test kills its signaling server.
export const WORKERS = 2;
export const webPort = (worker: number) => 5180 + worker;
export const signalingPort = (worker: number) => 8180 + worker;

export default defineConfig({
  testDir: 'tests/e2e',
  workers: WORKERS,
  fullyParallel: true,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    viewport: { width: 1920, height: 1080 },
    launchOptions: {
      args: [
        // SIMULATED capture: Chrome skips the picker and shares a generated test picture.
        // Everything after getDisplayMedia (encoder, ICE, DTLS, SRTP) is real.
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    },
  },
  // Vite allows one preview per project unless told otherwise, and we need two.
  // Only the page (the production build). Each test starts its own signaling server, because it must be able to die.
  webServer: Array.from({ length: WORKERS }, (_, worker) => ({
    command: `npx vite preview web --port ${webPort(worker)} --bypass-lock`,
    env: { PORT: String(signalingPort(worker)) },
    url: `http://localhost:${webPort(worker)}`,
  })),
});
