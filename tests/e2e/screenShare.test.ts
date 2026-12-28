import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { expect, test as base, type Page } from '@playwright/test';
import { signalingPort, webPort } from '../../playwright.config.ts';

const test = base.extend({
  baseURL: async ({}, use, info) => use(`http://localhost:${webPort(info.parallelIndex)}`),
});

let signaling: ChildProcess;

async function startSignaling() {
  signaling = spawn(process.execPath, ['server/src/index.ts'], {
    // No STUN: both browsers are on this machine, and the test must not need the internet.
    env: { ...process.env, PORT: String(signalingPort(test.info().parallelIndex)), STUN_URLS: '', DEMO_CONTROLS: 'true' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await once(signaling.stdout!, 'data'); // the "ready" line
}

test.beforeEach(startSignaling);
test.afterEach(() => void signaling.kill());

async function share(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Share my screen' }).click();
  await expect(page.getByTestId('signaling')).toContainText('online');
  await expect(page.getByTestId('room-code')).toHaveText(/^[A-Z2-9]{6}$/);
  return (await page.getByTestId('room-code').textContent())!;
}

async function join(page: Page, code: string) {
  await page.goto('/');
  await page.getByLabel('Room code').fill(code);
  await page.getByRole('button', { name: 'Join room' }).click();
}

const framesShown = (page: Page) =>
  page.locator('video').evaluate((video: HTMLVideoElement) => video.getVideoPlaybackQuality().totalVideoFrames);

/** The real proof that a video plays: new frames keep arriving. */
async function expectPlaying(page: Page) {
  await expect(page.locator('video')).toBeVisible();
  const before = await framesShown(page);
  await expect.poll(() => framesShown(page)).toBeGreaterThan(before + 10);
}

// The two slowest tests come first, so the two workers run them side by side.
test('mesh cost: every viewer adds one more upload', async ({ context }) => {
  const sharer = await context.newPage();
  const code = await share(sharer);
  const kbps: number[] = [];
  for (let viewers = 1; viewers <= 3; viewers++) {
    const viewer = await context.newPage();
    await join(viewer, code);
    await expectPlaying(viewer);
    await sharer.waitForTimeout(3000); // let the bitrate settle, it is a one second reading
    const text = (await sharer.getByTestId('upload').textContent())!;
    kbps.push(parseFloat(text) * (text.includes('Mbps') ? 1000 : 1));
    console.log(`${viewers} viewer(s): total upload ${text} (SIMULATED test picture)`);
  }
  // Loose limits on purpose: the encoder decides the exact number, we only prove the growth.
  expect(kbps[1]).toBeGreaterThan(kbps[0] * 1.5);
  expect(kbps[2]).toBeGreaterThan(kbps[0] * 2);
});

test('a viewer whose browser crashes is cleaned up, with the signaling server dead', async ({ context }) => {
  const sharer = await context.newPage();
  const code = await share(sharer);
  const viewer = await context.newPage();
  await join(viewer, code);
  await expectPlaying(viewer);
  signaling.kill('SIGKILL');
  await expect(sharer.getByTestId('signaling')).toContainText('OFFLINE');

  // A crash sends no goodbye, so only silence on the connection can tell the sharer.
  const devtools = await context.newCDPSession(viewer);
  const crashed = Date.now();
  void devtools.send('Page.crash').catch(() => {}); // never answers: the page is gone

  await expect(sharer.getByTestId('viewer-count')).toHaveText('0/4');
  console.log(`viewer crashed, server dead: cleanup seen after ${Date.now() - crashed} ms`);
  await expect(sharer.getByTestId('events')).toContainText('vanished. Cleaned up');
});

test('FAILURE DEMO: video survives a dead signaling server, nobody new joins, cleanup works', async ({ context }) => {
  const sharer = await context.newPage();
  const code = await share(sharer);
  const staying = await context.newPage();
  await join(staying, code);
  await expectPlaying(staying);
  const leaving = await context.newPage();
  await join(leaving, code);
  await expectPlaying(leaving);

  // 1. Kill the real process from the UI.
  const exited = once(signaling, 'exit');
  await sharer.getByRole('button', { name: 'Kill signaling server' }).click();
  expect((await exited)[0]).toBe(1);
  await expect(sharer.getByTestId('signaling')).toContainText('OFFLINE');

  // 2. The video keeps playing.
  await expect(staying.getByTestId('signaling')).toContainText('OFFLINE');
  await expectPlaying(staying);

  // 3. Nobody new can join.
  const newcomer = await context.newPage();
  await join(newcomer, code);
  await expect(newcomer.getByRole('alert')).toContainText('Cannot join');
  await expect(newcomer.locator('video')).toHaveCount(0);

  // 4. A viewer leaves. The sharer notices without any server and cleans up.
  await leaving.getByRole('button', { name: 'Leave room' }).click();
  const left = Date.now();
  await expect(sharer.getByTestId('viewer-count')).toHaveText('1/4');
  console.log(`viewer pressed Leave, server dead: cleanup seen after ${Date.now() - left} ms`);
  await expect(sharer.getByTestId('events')).toContainText('Cleaned up');
  await expectPlaying(staying);

  // 5. The server returns with an empty memory. The browsers rebuild the room, and the
  // waiting newcomer gets in. The old video was never reconnected: its byte counter went on.
  await startSignaling();
  await expectPlaying(newcomer);
  await expect(sharer.getByTestId('viewer-count')).toHaveText('2/4');
  await expect(sharer.getByTestId('events')).toContainText(`Room ${code} reclaimed`);
  await expectPlaying(staying);
  await expect(staying.getByTestId('events')).toContainText('Joined room');
  expect(await staying.getByTestId('events').getByText('Offer received').count()).toBe(1);
});

test('shares to an early and a late viewer, with one connection each', async ({ context }) => {
  const sharer = await context.newPage();
  const code = await share(sharer);

  const early = await context.newPage();
  await join(early, code);
  await expectPlaying(early);

  const late = await context.newPage();
  await join(late, code);
  await expectPlaying(late);
  await expectPlaying(early);

  await expect(sharer.getByTestId('viewer-count')).toHaveText('2/4');
  await expect(sharer.getByTestId('peer')).toHaveCount(2);
  await expect(early.getByTestId('candidates')).toContainText(/(host|prflx) ↔ (host|prflx) \/ udp/);
  await expect(early.getByTestId('bitrate')).toHaveText(/bps/);
});

test("the browser's own stop button ends the room for everyone", async ({ context }) => {
  const sharer = await context.newPage();
  const code = await share(sharer);
  const viewer = await context.newPage();
  await join(viewer, code);
  await expectPlaying(viewer);

  // Playwright cannot click the browser's own bar, so fire the event that the bar causes.
  await sharer.locator('video').evaluate((video: HTMLVideoElement) => {
    (video.srcObject as MediaStream).getVideoTracks()[0].dispatchEvent(new Event('ended'));
  });

  await expect(sharer.getByText('You stopped sharing.')).toBeVisible();
  await expect(viewer.getByTestId('ended')).toHaveText('The sharer stopped sharing.');
});
