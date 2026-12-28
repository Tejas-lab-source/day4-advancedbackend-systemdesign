export interface Config {
  host: string;
  port: number;
  iceServers: RTCIceServer[];
  demoControls: boolean;
}

/** Reads settings from the environment. See .env.example for what each one means. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const iceServers: RTCIceServer[] = [];

  const stunUrls = (env.STUN_URLS ?? 'stun:stun.l.google.com:19302')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  if (stunUrls.length > 0) iceServers.push({ urls: stunUrls });

  if (env.TURN_URL) {
    iceServers.push({
      urls: env.TURN_URL,
      username: env.TURN_USERNAME ?? '',
      credential: env.TURN_CREDENTIAL ?? '',
    });
  }

  return {
    // Only this machine by default. Docker sets HOST=0.0.0.0 inside the container.
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORT ?? 8080),
    iceServers,
    demoControls: env.DEMO_CONTROLS !== 'false',
  };
}
