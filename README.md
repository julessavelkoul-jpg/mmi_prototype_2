# Gaze-Responsive Desktop Companion (mini research prototype)

A small web app for our HCI study. A participant does a counting task while a fox companion sits in the bottom-right corner. The fox blinks, glances around, and every now and then asks for attention. The participant double-clicks the fox to pet it.

Everything runs in the browser. Eye tracking uses [WebGazer.js](https://webgazer.cs.brown.edu/) with the webcam. **No video is recorded or uploaded.** Only the logged events (clicks, submissions, looking at / away from the pet or grid, nudges) are saved.

## How to run

The camera and image loading do not work when you just double-click `game.html`. Start a tiny local server instead:

1. Open a terminal in this folder.
2. Run: `python3 -m http.server 8000`
3. Open **http://localhost:8000/game.html** in Chrome (recommended).
   Allow camera access when the browser asks. Make sure the computer's sound is on.

---

Built with [p5.js](https://p5js.org/) and [WebGazer.js](https://webgazer.cs.brown.edu/).
