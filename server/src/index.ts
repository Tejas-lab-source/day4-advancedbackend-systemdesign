import { loadConfig } from './config.ts';
import { log } from './log.ts';
import { createSignalingServer } from './signaling.ts';

const config = loadConfig(process.env);

const server = createSignalingServer(config, () => {
  log('DEMO: killing this process now. Running videos should not notice.');
  // A real exit: no goodbye messages, every socket just breaks.
  // The short wait only lets the log line above reach the terminal.
  setTimeout(() => process.exit(1), 50);
});

server.listen(config.port, config.host, () => {
  log(`signaling server ready on ${config.host}:${config.port} (relays offer, answer and ICE only)`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log(`${signal} received, shutting down`);
    process.exit(0);
  });
}
