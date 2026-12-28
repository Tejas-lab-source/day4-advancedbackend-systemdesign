# WebRTC, from zero

## 1. The problem

You want to show your screen to a friend. The simple way: your browser sends the video to a server, and the server sends it to your friend.

It works, but there are two costs:

- **Delay.** You both sit in the same city, but the server is on another continent. Every picture travels there and back.
- **Money.** The server receives every byte and sends every byte again. Video is big, so the bill is big.

**Everyday example.** You want to talk to someone new. A common friend has their phone number. You do not want the friend to sit on the phone all day and repeat every sentence. You only want the number. After that, you call directly.

## 2. The simple idea

1. Both browsers connect to a small server.
2. The server passes a few short notes between them: what video they support, and which addresses to try.
3. The browsers find a path and connect to each other.
4. The video goes directly. The server is no longer needed for it.

**WebRTC** (Web Real-Time Communication) is the browser technology that does this. Passing the notes is called **signaling**.

## 3. How it works, step by step

There are two separate paths. Keep them apart in your head:

- **Signaling path:** small text messages through our server.
- **Media path:** the video itself, between the browsers. "Media" means video and audio.

```mermaid
sequenceDiagram
  participant S as Sharer
  participant G as Signaling server
  participant V as Viewer
  S->>G: create room
  G-->>S: room code ABC234
  V->>G: join ABC234
  G-->>S: a viewer joined
  S->>G: offer (SDP)
  G->>V: offer (SDP)
  V->>G: answer (SDP)
  G->>S: answer (SDP)
  S->>G: ICE candidates
  G->>V: ICE candidates
  V->>G: ICE candidates
  G->>S: ICE candidates
  Note over S,V: Both sides test the address pairs (ICE)
  S->>V: DTLS handshake, direct
  S->>V: encrypted video (SRTP), direct
  Note over G: The server can die now. The video does not care.
```

**Step 1: offer and answer.** The sharer writes an **offer**: "I will send one video, I can use these codecs". A **codec** is a way to compress video, such as VP8 or H.264. The viewer replies with an **answer**: "fine, I will receive it, with these ones". Both are plain text in a format called **SDP** (Session Description Protocol). SDP carries no video. It only describes it.

**Step 2: the NAT problem.** Your laptop has a private address such as `192.168.1.5`. The internet cannot reach it. Your router shares one public address between all your devices. This is **NAT** (Network Address Translation). The router lets data in only if it looks like a reply to something you sent out. So two people behind two routers have a problem: nobody can call first.

**Step 3: find addresses.** Each browser collects addresses where it may be reachable. One such address is a **candidate**. There are four types:

| Type | Meaning | Where it comes from |
| --- | --- | --- |
| `host` | an address of the device itself | the laptop |
| `srflx` (server reflexive) | your public address, seen from outside | a STUN server |
| `prflx` (peer reflexive) | a new address found during the tests | the other browser |
| `relay` | an address on a relay server | a TURN server |

- **STUN** is a tiny service. You ask "what is my public address?", and it answers. No video goes through it.
- **TURN** is a relay. When no direct path works, both sides send the video through it. It always costs bandwidth, so it is the last choice.

**Step 4: test the pairs.** **ICE** (Interactive Connectivity Establishment) takes every pair of addresses, one from each side, and sends small test packets. Both sides send at about the same time. Each router sees outgoing data first, so it lets the packets of the other side in. This is **NAT traversal**, also called hole punching. ICE then picks a pair that works, and it prefers a direct path over a relay.

Some routers use a new public port for each destination. This is called **symmetric NAT**. Then the address from STUN is often useless for the other browser. Some company firewalls block UDP completely. These are the cases where you need TURN.

**Trickle ICE** means we send each candidate as soon as we find it. We do not wait for the full list, so the connection starts faster.

**Step 5: encrypt.** The browsers do a **DTLS** handshake on the path they found. DTLS is TLS, the lock in "https", made for UDP. It creates secret keys. The video is then sent as **SRTP**, which is encrypted RTP. **RTP** is the standard packet format for live media. Together this is called **DTLS-SRTP**. It is always on. You cannot turn it off in a browser.

Each SDP contains a **fingerprint** (a hash) of the DTLS certificate. So each browser can check that it talks to the right partner. This also means you must trust the signaling server: an evil one could swap the fingerprints. That is why real apps use `wss://`, the encrypted WebSocket.

**Step 6: why UDP?** TCP promises that everything arrives, in order. If one packet is lost, all later data must wait for it. For a file this is right. For live video it is wrong: a late picture is useless, and you want the next one. **UDP** just sends packets, so WebRTC can choose. It asks again for a packet if there is still time, or it moves on. ICE can also use TCP or TURN over TLS, but only as a fallback.

## 4. How our code does it

**The server relays and does not look inside.** `server/src/signaling.ts`:

```ts
const from = seat.role === 'viewer' ? seat.viewerId : 'sharer';
const to = seat.role === 'viewer' ? 'sharer' : (message.to ?? '');
const target = seat.role === 'viewer' ? room.sharer : room.viewers.get(to);
```

A viewer can only talk to the sharer of its room. A message can be 64 KB at most. The allowed messages are listed in `shared/protocol.ts`, and none of them can carry video.

**One connection per viewer.** `web/src/rtc/sharerSession.ts`, function `callViewer`:

```ts
const pc = new RTCPeerConnection({ iceServers: this.iceServers });
for (const track of this.stream.getTracks()) pc.addTrack(track, this.stream);
await pc.setLocalDescription(); // creates the offer and starts gathering addresses
this.signal(viewerId, { kind: 'offer', sdp: pc.localDescription!.sdp });
```

This runs each time the server says "a viewer joined". So someone who joins ten minutes late follows exactly the same path.

**The viewer answers.** `web/src/rtc/viewerSession.ts`, function `answer`:

```ts
await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
await pc.setLocalDescription(); // creates the answer
```

**The stop button of the browser.** Chrome shows its own "Stop sharing" bar. We do not control it, but the video track tells us:

```ts
track.onended = () => this.stop();
```

**The connection inspector.** `web/src/rtc/stats.ts` reads `getStats()` every second. `getStats()` gives totals, not speed, so we subtract: `(bytes now - bytes before) * 8 / time`. Among many address pairs, it shows the one that ICE selected.

**Click first.** `getDisplayMedia()` opens the screen picker. Browsers allow it only after a real click, and only on `localhost` or HTTPS. That is why `App.tsx` starts sessions in click handlers.

## 5. What happens when things fail

| What fails | What you see | Why |
| --- | --- | --- |
| Signaling server dies | Video keeps playing. Nobody new can join. | Media path and signaling path are separate. A new viewer needs an introduction. |
| Viewer leaves, server alive | Sharer cleans up at once | The server says "left", and the connection closes too |
| Viewer leaves, server dead | Still at once (4 ms in our test) | `pc.close()` sends a DTLS goodbye directly to the other browser |
| Viewer crashes, server dead | Cleanup after about 10 seconds | Nobody says goodbye. ICE hears only silence. |
| Only a viewer's WebSocket breaks | Video keeps playing | The server says "lost", not "left". The sharer checks the real connection before closing it. |
| Sharer stops | Viewers see "The sharer stopped sharing" | Each connection is closed |
| No direct path and no TURN | Viewer gets an error that names TURN | ICE tried every pair and failed |

**Cleanup** matters because a forgotten connection keeps a video encoder and an upload running. `web/src/rtc/peer.ts` watches each connection itself. It never asks the signaling server, so it works when that server is dead.

**After a restart,** the server has an empty memory. The browsers repair it: the sharer sends its old room code, and viewers send their old id. The sharer sees that these viewers are still connected and does not touch their video. The code for this is in `rooms.ts` and in both session files.

## 6. What changes with many servers and many users

**More viewers.** We use a **mesh**: every browser connects directly to every browser it needs. For one sharer, **N viewers = N uploads**. In our test with a simulated picture, the total upload was 647 kbps for 1 viewer, 1.33 Mbps for 2, and 1.96 Mbps for 3. The laptop also compresses the video again for each viewer. Home upload is often much slower than download, so this hits a wall quickly.

The usual answer is a media server:

| | Mesh (ours) | SFU | MCU |
| --- | --- | --- | --- |
| Full name | none, just direct connections | Selective Forwarding Unit | Multipoint Control Unit |
| What the server does with media | nothing, no media server | forwards packets, does not re-compress | decodes, mixes into one video, encodes again |
| Uploads of the sharer | one per viewer | one (sometimes in 2 or 3 sizes, called **simulcast**) | one |
| Server cost | very low | mostly bandwidth | a lot of CPU |
| Good for | 2 to about 4 people | most group calls and webinars | old or weak clients that can handle only one stream |

An SFU ends the encryption on each side, so the SFU itself can see the media unless you add end-to-end encryption on top. A TURN server cannot see it. It only passes encrypted packets.

**More signaling servers.** Our rooms are in the memory of one process. With two servers, the sharer may be on server A and the viewer on server B. Two common fixes:

- Send everyone in the same room to the same server.
- Keep rooms in a shared store such as Redis, and pass messages between servers with publish/subscribe.

Signaling servers are light, because each viewer needs only a few KB. In our run the server relayed 27,639 bytes for 3 viewers. You can see this counter at `/health`.

**More countries.** Put TURN and SFU servers close to users. A relay on another continent adds delay to every packet.

**More safety.** You need login, secret room links, limits per user, `wss://`, and TURN passwords that expire after a short time.

## 7. When to use it, and when not

**Use it** for video calls, screen sharing, remote support, online tutoring, cloud games, and direct file transfer between browsers.

**Do not use it** when a few seconds of delay is fine, when thousands watch one stream and nobody talks back, or when you only send small text messages.

| | WebRTC | WebSocket | HLS / DASH | RTMP |
| --- | --- | --- | --- | --- |
| Goes through a server? | not always | always | always, usually a CDN | always |
| Usual transport | UDP | TCP | HTTP | TCP |
| Usual delay for video | below 1 second | not made for video | several seconds, less in low-latency modes | a few seconds |
| Many viewers | needs an SFU | needs many servers | very easy | not played by browsers today |
| Best for | live talk, both ways | chat, notifications, signaling | big broadcasts, films | sending a stream from OBS to a platform |

**HLS** and **DASH** cut video into small files and send them like normal web files. A **CDN** is a network of servers that keeps copies close to users. The delays here are typical ranges, not something we measured.

## 8. Common mistakes and wrong beliefs

- **"WebRTC needs no server."** You need signaling to start, STUN to find your address, and often TURN.
- **"STUN carries the video."** It does not. It only tells you your address. TURN carries video.
- **"If it works on my laptop, it works."** On one laptop, the path is always `host`. Test on two different networks, for example home Wi-Fi and a phone hotspot.
- **"WebRTC tells you how to do signaling."** It does not. We chose WebSocket. Even copy and paste by hand would work.
- **"Signaling is down, so the call is down."** Not for running calls. Our demo shows it.
- **"`disconnected` means it is over."** It can be a short Wi-Fi problem. Wait a little before you close. `failed` is serious.
- **Closing the video when the WebSocket closes.** Then a server restart cuts every call.
- **Forgetting `track.onended`.** The user presses the browser's stop button and your app still says "live".
- **Handling ICE candidates before the offer.** `addIceCandidate` fails if the remote description was never set. We rely on two things: WebSocket keeps the order, and we call `setRemoteDescription` right after creating the connection.
- **Leaving old connections open.** Each one keeps an encoder and an upload running.

## 9. Interview questions

**1. What does the signaling server do?**
It helps two browsers exchange the offer, the answer and the ICE candidates. It carries no media. After the connection is up, running video does not need it.

**2. STUN or TURN: what is the difference?**
STUN tells you your public address, and then it is out of the way. TURN relays all the media when no direct path works. STUN is cheap. TURN costs bandwidth.

**3. What is ICE?**
The process that finds a working path. It collects candidates on both sides, tests the pairs, and selects one that works, with direct paths first.

**4. Why does WebRTC prefer UDP?**
For live video, late data is useless. With TCP, one lost packet blocks everything behind it. With UDP, the application decides to resend or to skip.

**5. Is WebRTC encrypted?**
Yes, always. A DTLS handshake creates the keys and SRTP encrypts the media. The certificate fingerprints travel in the SDP, so signaling must be protected too.

**6. Mesh, SFU, MCU: when do you use which?**
Mesh for very small groups, because the upload grows with each viewer. SFU for most group calls, because each sender uploads once and the server only forwards. MCU mixes everything into one stream. It is easy for clients but heavy for the server.

**7. The signaling server crashes during a call. What happens?**
Running calls continue. New people cannot join, and calls that need new signaling, for example an ICE restart, cannot recover until it is back. Clients should reconnect and rebuild the room.

**8. How do you notice that a viewer is gone?**
A clean close sends a DTLS goodbye, so you know at once. After a crash you see only silence: ICE goes to `disconnected`, later to `failed`. Wait a few seconds, then close the connection to free the encoder and the upload.

## 10. Read this just before recording

1. Two paths: signaling through the server, video directly between browsers.
2. Offer and answer are text (SDP). They say which video and which codecs.
3. NAT hides laptops behind the router. That is why connecting is hard.
4. STUN tells me my public address. TURN carries the video if nothing else works.
5. ICE tests address pairs and picks one that works.
6. Video uses UDP, because a late picture is useless.
7. DTLS makes the keys, SRTP encrypts the video. Always on.
8. Mesh: N viewers = N uploads. For bigger groups use an SFU: one upload.
9. Server dead: running video continues, nobody new can join.
10. No TURN here, so some networks will not connect. Say it honestly.
