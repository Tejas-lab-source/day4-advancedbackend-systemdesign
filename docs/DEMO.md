# Recording plan

About 90 seconds. The words are in [SPEECH.md](SPEECH.md).

## Before recording

1. Do one full test run the same day.
2. Turn on "Do not disturb". Close private tabs. Set the screen to 1920x1080.
3. Start the project and leave the terminal visible or ready:

   ```bash
   npm start
   ```

   Open a **second terminal** in the project folder. Type `npm run signaling` there, but **do not press Enter**. If you use Docker, start with `docker compose up --build` and prepare `docker compose up -d signaling` instead.

4. Prepare these **separate Chrome windows**, not tabs. Chrome can pause a hidden video.
   - **Window A, left half:** <http://localhost:5173>. This is the sharer.
   - **Window B, right half:** <http://localhost:5173>. This is viewer 1.
   - **Window C, behind B:** the same page, for viewer 2.
   - **Window D, behind B:** the same page, for the person who comes too late.
   - **Window E:** <http://localhost:5173/clock.html>. This is what you share.
5. Choose light or dark mode in every window. If a half-width window feels too tight, set the browser zoom to 80%.
6. In window A, click **Share my screen**, open the **Chrome Tab** list, and pick "Clock to share". Chrome may jump to the clock window. Go back to window A.
7. Join with window B and window C. Wait 10 seconds, so the numbers settle.
8. In window D, type the room code but **do not click Join room** yet. Then start the recorder.

**Important:** never share the window that shows the app itself. You get an endless mirror.

## The plan

| Time | Click or show | Line of the speech |
| --- | --- | --- |
| 0:00 - 0:12 | Your face, or window A with the live clock | "When you share your screen, does the video have to go through a server? ..." |
| 0:12 - 0:22 | The architecture picture in the README | "WebRTC has a better idea. Think of a friend ..." |
| 0:22 - 0:32 | Window A: point at the room code. Window B: the same clock is moving. | "I built a small screen sharing app ..." |
| 0:32 - 0:40 | Window B: point at **Through the server** and **Browser to browser** | "Look at these numbers. A few kilobytes went through the server ..." |
| 0:40 - 0:47 | Window A: click **Kill signaling server**. The label turns red. | "Now let's break it. I kill the server." |
| 0:47 - 0:52 | Window B: the label is red, the clock still moves | "But look, the video is still playing." |
| 0:52 - 0:59 | Window D: click **Join room**. "Cannot join" appears. | "When a new person tries to join, it fails ..." |
| 0:59 - 1:06 | Window C: click **Leave room**. Window A: 2/4 becomes 1/4, "Cleaned up" appears. | "And when a viewer leaves, my browser notices by itself ..." |
| 1:06 - 1:22 | Window A: point at **Total upload** | "There is a limit. Every viewer needs one more upload ..." |
| 1:22 - 1:30 | Second terminal: press Enter. Window D gets the video after a few seconds. | "My lesson: keep the introduction and the video separate ..." |

The last step is a bonus: the server comes back, the browsers rebuild the room, and the waiting viewer gets in.

If you want to show logs, show the first terminal while the viewers join. Each viewer adds the lines `offer`, `answer` and `ice`. After the kill, there are no more log lines, because the process is dead.

For the 30-second version: record only the kill, the running video, and the failed join.

## If something goes wrong

| Problem | What to do |
| --- | --- |
| "Screen sharing was cancelled or not allowed" | Click again and pick a tab. On macOS: System Settings, Privacy & Security, Screen Recording, allow your browser, then restart the browser. |
| `EADDRINUSE` or "Port 5173 is already in use" | The project already runs in another terminal, or in Docker. Stop it with Ctrl+C or `docker compose down`. |
| The viewer video is frozen | Its window, or the shared window, is hidden or minimized. Make it visible. Share the clock as a Chrome tab. |
| Viewer stays on "Joining room" or gets a TURN message | Turn off the VPN and try again with both windows on the same laptop. |
| Joining from a second laptop fails | Check the firewall, and that both laptops use the same Wi-Fi. Guest Wi-Fi often blocks devices from each other. For the recording, use one laptop. |
| "No room with this code" | The sharer has stopped. Share again and use the new code. |
| Cleanup takes about 10 seconds | The viewer crashed or lost its network. Use the **Leave room** button for the video. |
| Bitrate is very low | Normal when the picture does not change. Use the clock page. |
| The server does not come back | Run `npm run signaling` in the project folder and read the error. The page reconnects within a few seconds. |
| You want a clean start | Stop everything with Ctrl+C, run `npm start`, reload all windows. |
