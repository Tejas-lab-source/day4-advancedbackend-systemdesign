# Speech

**Full version: 227 words, about 1.5 minutes.**

When you share your screen, does the video have to go through a server? It can. But video is heavy. The server has to receive it and send it again. That costs money and adds delay.

WebRTC has a better idea. Think of a friend who gives you someone's phone number. After that, you call that person directly. Your friend does not stay on the line.

I built a small screen sharing app. I share my screen and get a room code. A viewer types the code, and my server passes a few short messages between us. Then the video goes straight to the other browser. Look at these numbers. A few kilobytes went through the server. The video did not.

Now let's break it. I kill the server. But look, the video is still playing. When a new person tries to join, it fails, because nobody can introduce them. And when a viewer leaves, my browser notices by itself and closes that connection.

There is a limit. Every viewer needs one more upload from my laptop. So big groups use a media server called an SFU. You upload once, and it sends copies to everyone. Some networks also block direct connections. Then you need a relay, called a TURN server.

My lesson: keep the introduction and the video separate, so one can fail without the other.

---

# 30-second version

**78 words.**

When I share my screen in this app, the video does not go through my server. The server only introduces the two browsers. Then they talk directly. This is called WebRTC.

Watch what happens when I kill the server. The video is still playing. But a new viewer cannot join, because nobody can introduce them.

The limit is my upload. Each viewer needs one more copy. For big groups, you need a media server that makes the copies.
