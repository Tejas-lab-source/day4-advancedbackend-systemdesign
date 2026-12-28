# Day 04/21: WebRTC screen sharing

Two browsers send video directly to each other. The server only introduces them.

One person shares a screen and gets a 6-character room code. Up to 4 people join with the code and watch live. You can kill the server in the middle: the video keeps playing, but nobody new can join.

Part of my series **21 Days of Advanced Backend & System Design**.

<!-- ===== MY SCREENSHOTS AND VIDEO: replace the lines below ===== -->
> **Video:** _LinkedIn link goes here_
>
> **Screenshot 1:** _sharer with two viewers_ (save as `docs/images/sharer.png`)
>
> **Screenshot 2:** _signaling server dead, video still playing_ (save as `docs/images/failure.png`)
<!-- ===== END ===== -->

## Architecture

```mermaid
flowchart LR
  S["Sharer browser"]
  V1["Viewer 1"]
  V2["Viewer 2"]
  G["Signaling server<br/>Node.js + WebSocket"]
  T["STUN server<br/>'what is my public address?'"]

  S <-. "offer, answer, ICE (a few KB)" .-> G
  V1 <-. "offer, answer, ICE" .-> G
  V2 <-. "offer, answer, ICE" .-> G
  S -. "ask once" .-> T
  S == "encrypted video over UDP" ==> V1
  S == "a second, separate upload" ==> V2
```

Dotted lines are small text messages. Thick lines are the video. No thick line touches the server.

## Run it

Works the same on Windows, macOS and Linux. Use Chrome or Edge on a desktop.

**With Docker** (Docker Desktop, or Docker Engine with the Compose plugin):

```bash
docker compose up --build
```

**Without Docker** (Node.js 22.18+, 24 or 26):

```bash
npm install
```

```bash
npm start
```

Then open <http://localhost:5173>. No `.env` file is needed. To change a setting, copy `.env.example` to `.env`.

1. Click **Share my screen** and pick something that moves. <http://localhost:5173/clock.html> is a clock made for this. Open it in its own window and share that tab.
2. Open <http://localhost:5173> in a second window, type the room code, click **Join room**.

Health check of the signaling server: <http://localhost:8080/health>

### Watch from a second laptop

With Docker this already works. Without Docker, start with `npm run start:lan` instead of `npm start`.

Share from the laptop that runs the project, on `http://localhost:5173`. On the other laptop open `http://<ip-of-the-first-laptop>:5173`. Watching works over plain HTTP. Sharing does not: browsers allow screen capture only on localhost or HTTPS. Your firewall may ask you to allow the connection.

## Try the failure demo

1. Start sharing, and let two viewers join.
2. Click the red **Kill signaling server** button. The server process really exits. From a terminal, `docker compose kill signaling` does the same.
3. Look at the viewers: the server is **OFFLINE**, the video still plays.
4. Open a new window and try to join: it cannot.
5. In one viewer, click **Leave room**, or close it. The sharer removes that connection, with no server to tell it.
6. Bring the server back, in a second terminal:

```bash
npm run signaling
```

or, with Docker:

```bash
docker compose up -d signaling
```

The browsers rebuild the room by themselves, and the waiting viewer gets in. The old video is never interrupted.

## Tests

```bash
npm test
```

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

- `npm test`: room logic, message checks, stats math, and a real WebSocket relay. It also kills a real server process.
- `npm run test:e2e`: real Chromium windows with real WebRTC connections. Only the picture is **simulated**: Chrome shares a generated test picture instead of a screen. It runs the whole failure demo.
- GitHub Actions runs both, and checks that Docker Compose starts healthy.

## Measured numbers

From one run of `npm run test:e2e` in a Linux cloud container. All browsers were on one machine and the picture was **simulated**. Your numbers will be different.

| What | Result |
| --- | --- |
| Total upload with 1 / 2 / 3 viewers | 647 kbps / 1.33 Mbps / 1.96 Mbps |
| Server dead, viewer clicks Leave: sharer cleans up after | 4 ms |
| Server dead, viewer's tab crashes: sharer cleans up after | 10.4 s |

The crash takes about 10 seconds because nobody says goodbye. Chrome needs about 5 seconds of silence to report `disconnected`, then we wait 5 more in case it was only bad Wi-Fi.

## Folder structure

```text
shared/protocol.ts          every message on the WebSocket, and the check for bad input
server/src/
  index.ts                  starts the server, exits for the failure demo
  signaling.ts              WebSocket relay, heartbeat, /health
  rooms.ts                  who is in which room (no network code, easy to test)
  config.ts, log.ts         settings, [WEBRTC] log lines
web/src/rtc/
  sharerSession.ts          one RTCPeerConnection per viewer
  viewerSession.ts          one connection, receive only
  signalingClient.ts        WebSocket that reconnects by itself
  peer.ts                   notices a dead connection without the server
  stats.ts                  getStats() turned into a few numbers
  store.ts                  small bridge between the sessions and React
web/src/components/         the screens and the connection inspector
web/public/clock.html       a moving page to share
tests/unit, tests/e2e       tests
docs/                       CONCEPT, SPEECH, DEMO, LINKEDIN_POST
```

## Known limits

- **No TURN server is included.** STUN alone is not enough on some networks, for example strict company networks or some mobile networks. There the viewer will not connect. You can add your own TURN server in `.env`.
- **4 viewers at most.** In a mesh, every viewer costs one more upload and one more video encoding.
- **No login.** Anyone with the room code can join. After a server restart, someone who knows the code could also claim the room first.
- **Rooms live in memory** of one server. More servers would need shared state. See [docs/CONCEPT.md](docs/CONCEPT.md).
- **No ICE restart.** If a viewer changes network, they must join again.
- **No audio.** Desktop browsers share it differently, so it is left out.
- **The kill button is only for the demo.** Set `DEMO_CONTROLS=false` anywhere else.
- Phones can watch, but mobile browsers cannot share a screen.

## Docs

- [Learn the concept](docs/CONCEPT.md)
- [Speech for the video](docs/SPEECH.md)
- [Recording plan](docs/DEMO.md)
- [LinkedIn post](docs/LINKEDIN_POST.md)
