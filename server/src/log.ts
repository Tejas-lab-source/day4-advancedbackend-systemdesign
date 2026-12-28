/** One tag on every line, so the story is easy to follow (and to grep). */
export function log(message: string): void {
  const time = new Date().toISOString().slice(11, 19);
  console.log(`[WEBRTC] ${time} ${message}`);
}
