import react from '@vitejs/plugin-react';
import { createLogger, defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  // While the signaling server is down, browsers retry and Vite prints a stack trace each time.
  // The UI already shows this state, so keep the terminal readable for the demo.
  const logger = createLogger();
  const { error } = logger;
  logger.error = (message, options) => {
    if (!message.includes('ws proxy')) error(message, options);
  };

  return {
    plugins: [react()],
    customLogger: logger,
    server: {
      port: 5173,
      strictPort: true,
      // Same address for page and WebSocket, so it also works from another device or over HTTPS.
      proxy: { '/ws': { target: `ws://127.0.0.1:${env.PORT || 8080}`, ws: true } },
    },
  };
});
