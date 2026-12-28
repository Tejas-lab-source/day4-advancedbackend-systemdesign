🚀 Day 04/21 (Advanced Backend & System Design) — WebRTC → Screen Sharing

Problem:
Video is heavy. If my server receives every frame and sends it again, I pay for all of it and the viewer gets more delay.

Through a server:
Browser A ==video==> Server ==video==> Browser B

With WebRTC:
Browser A --few KB--> Server --few KB--> Browser B
Browser A ==========video==========> Browser B

The concept:
1. The server only introduces the browsers. It passes an offer, an answer and a list of addresses.
2. ICE tests those addresses and picks a path that works, direct if possible.
3. The video runs over UDP, because a late frame is useless. It is always encrypted.
4. In a mesh, 4 viewers = 4 uploads from my laptop. Bigger groups need a media server (SFU).
5. Some networks block direct paths. Then you need a TURN relay. My demo does not include one.

Definitions:
• Signaling: passing the first messages between two browsers
• SDP: the text that describes the video and codecs
• STUN: tells you your public address
• TURN: relays the media when no direct path works
• SFU: a server that gets one upload and forwards it to everyone

The Project:
A screen sharing app with room codes, up to 4 viewers, and a live panel with bitrate, packet loss and round trip time. Built with Node.js, TypeScript, WebSocket and React.

The best part is the failure demo. I kill the signaling server while people are watching:
✅ the video keeps playing
❌ nobody new can join
✅ when a viewer leaves, the sharer still cleans up
✅ when the server is back, the browsers rebuild the room

Real logs:
[WEBRTC] 20:35:14 room DCF636 viewer-7a2f2a joined (3/4 viewers)
[WEBRTC] 20:35:14 room DCF636 relay offer  sharer -> viewer-7a2f2a (4570 bytes)
[WEBRTC] 20:35:19 DEMO: killing this process now. Running videos should not notice.
[WEBRTC] 20:35:25 room DCF636 RECLAIMED by its sharer after a reconnect

💼 Open to Backend & Distributed Systems opportunities

Code -> https://github.com/Tejas-lab-source/day4-advancedbackend-systemdesign

#WebRTC #SystemDesign #BackendDevelopment #NodeJS #TypeScript #DistributedSystems
