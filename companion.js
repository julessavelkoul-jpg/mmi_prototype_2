// The sketch runs in instance mode so it does not clash with game.js / WebGazer.

(function () {
    'use strict';

    const PET_IMAGE_PATH = 'assets/PetBody.png';
    const PET_CLOSED_EYES_IMAGE_PATH = 'assets/PetClosedEyes.png';
    const BLINK_DURATION = 200; // ms
    const BLINK_MIN_INTERVAL = 2000; // ms
    const BLINK_MAX_INTERVAL = 5000; // ms

    // The emotions the pet can express. Each value matches the file name of
    // its overlay image: assets/Pet<Emotion>.png.
    const PET_EMOTIONS = ['Confused', 'Content', 'Sad', 'Happy', 'Sound'];

    // The emotion currently drawn on top of the pet body. Must be one of
    // PET_EMOTIONS, or null to draw the body without an emotion overlay.
    // Change it via setPetEmotion(), e.g. from game.js.
    let currentEmotion = 'Content';

    // State: while true the pet looks straight out at the user, shows the Sad overlay
    // and waits for a double click. See requestPetAttention().
    let seekingAttention = false;
    let emotionBeforeAttention = null;
    let onPetted = null;

    // True while the smoothed gaze point lies within the bounding box around
    // the drawn pet image. Updated every frame in draw() by checkGazeOverPet().
    let petLookedAt = false;

    // Central pupil positions in the pet image's own pixel space
    // (2360 x 1640). They mark the centres of the body's blank white eyes.
    const PUPILS = [
        { x: 998, y: 683 }, // left eye
        { x: 1280, y: 683 }, // right eye
    ];

    // Pupil radius in image pixels.
    const PUPIL_RADIUS = 30;

    // How far (in image pixels) a pupil may wander from its central
    // position while following the smoothed gaze position.
    const PUPIL_MAX_OFFSET = 40;

    // How far (in canvas pixels) the bounding box used for the "is the user
    // looking at the pet" check extends beyond the drawn pet image on every
    // side. Set to 0 to require the gaze to be exactly on the drawn image.
    const PET_LOOK_BOX_PADDING = 50;

    // Smoothed gaze position relative to the canvas, or null before
    // webgazer has produced its first smoothed sample.
    // let gazeCanvasX = null;
    // let gazeCanvasY = null;

    new p5(function (p) {
        let petImage = null;

        // Emotion overlay images, keyed by emotion name (loaded in setup).
        const emotionImages = {};

        let closedEyesImage = null;
        let nextBlinkAt = p.random(BLINK_MIN_INTERVAL, BLINK_MAX_INTERVAL);

        // The existing #companionCanvas element the sketch draws on. Looked
        // up once here because both setup and the per-frame gaze tracking
        // below need it (this script is loaded after the canvas element in
        // game.html, so the element exists already).
        const canvasElement = document.getElementById('companionCanvas');

        p.setup = async function () {
            // Attach the sketch to the existing #companionCanvas element
            // instead of letting p5 create a new canvas.
            let companionCanvas = p.createCanvas(canvasElement.width, canvasElement.height, canvasElement);
            companionCanvas.parent("gridScreen");

            // p5 2.x: loadImage returns a Promise, so await it in setup.
            // The draw loop only starts once setup has finished.
            petImage = await p.loadImage(PET_IMAGE_PATH);
            // Load the closed eyes image for blinking
            closedEyesImage = await p.loadImage(PET_CLOSED_EYES_IMAGE_PATH);

            // Load every emotion overlay; they share the body's dimensions,
            // so each can be drawn on top of it with the same transform.
            await Promise.all(PET_EMOTIONS.map(async (emotion) => {
                emotionImages[emotion] = await p.loadImage(`assets/Pet${emotion}.png`);
            }));
        };

        p.draw = function () {
            // Clear the background every frame before redrawing the image.
            
            p.clear();

            if (!petImage) {
                return;
            }

            // Scale the pet to fill the canvas. The canvas now matches the
            // image's aspect ratio, so it fills the canvas without distortion
            // (the fit logic also compensates for height rounding).
            const scale = Math.min(p.width / petImage.width, p.height / petImage.height);
            const drawWidth = petImage.width * scale;
            const drawHeight = petImage.height * scale;
            const drawX = (p.width - drawWidth) / 2;
            const drawY = p.height - drawHeight;

            // Check whether the smoothed gaze is within the bounding box
            // around the drawn image and update petLookedAt accordingly.
            checkGazeOverPet(drawX, drawY, drawWidth, drawHeight);

            p.image(petImage, drawX, drawY, drawWidth, drawHeight);

            // Track the smoothed gaze position, then draw the pupils on the
            // body's blank white eyes, following it. They are drawn before
            // the emotion overlay so an expression's own eye lines sit on
            // top of them.
            //updateGazePosition();
            
            // Blink at random intervals: hide the pupils and show the closed eyes.
            const now = p.millis();
            if (now >= nextBlinkAt + BLINK_DURATION) {
                nextBlinkAt = now + p.random(BLINK_MIN_INTERVAL, BLINK_MAX_INTERVAL);
            }
            const blinking = now >= nextBlinkAt;

            if (!blinking) {
                drawPupils(drawX, drawY, scale);
            }

            // Draw the currently selected emotion overlay on top of the body.
            // The overlays are transparent and share the body's dimensions, so
            // they are drawn with the exact same rect to stay registered.
            const emotionImage = currentEmotion ? emotionImages[currentEmotion] : null;
            if (emotionImage) {
                p.image(emotionImage, drawX, drawY, drawWidth, drawHeight);
            }

            // Drawn last so the closed eyes cover the emotion's open eye lines.
            if (blinking) {
                p.image(closedEyesImage, drawX, drawY, drawWidth, drawHeight);
            }
        };

        // Draw one black pupil per eye. Both pupils share a single gaze
        // offset computed from the midpoint between the two eyes and applied
        // identically to each of them, so they always stay at the same
        // height (each eye following the smoothed gaze position on its own
        // would give the two pupils different vertical offsets, e.g. when
        // the gaze point is off to one side). The offset never moves further
        // than PUPIL_MAX_OFFSET (given in image pixels, so it scales together
        // with the pet) away from the eyes' central position.
        function drawPupils(drawX, drawY, scale) {
            if (!seekingAttention && (smoothed_gaze_x === null || smoothed_gaze_y === null)) {
                return;
            }

            p.noStroke();
            p.fill(0);

            const rect = canvasElement.getBoundingClientRect();
            const lookat_x = smoothed_gaze_x - rect.left;
            const lookat_y = smoothed_gaze_y - rect.top;

            // Midpoint between both eyes, converted from image space to
            // canvas space with the same transform as the pet image.
            const midX = drawX + ((PUPILS[0].x + PUPILS[1].x) / 2) * scale;
            const midY = drawY + ((PUPILS[0].y + PUPILS[1].y) / 2) * scale;

            // Shift the pupils towards the smoothed gaze position, clamped
            // to the maximum offset so they stay near the eyes' central
            // position.
            let offsetX = 0;
            let offsetY = 0;
            const dx = lookat_x - midX;
            const dy = lookat_y - midY;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (!seekingAttention && distance > 0) {
                const applied = Math.min(distance, PUPIL_MAX_OFFSET * scale) / distance;
                offsetX = dx * applied;
                offsetY = dy * applied;
            }

            for (const pupil of PUPILS) {
                // Central pupil position converted from image space to
                // canvas space with the same transform as the pet image.
                const centerX = drawX + pupil.x * scale;
                const centerY = drawY + pupil.y * scale;

                p.circle(centerX + offsetX, centerY + offsetY, PUPIL_RADIUS * 2 * scale);
            }
        }

        // Check whether the smoothed gaze point lies within the bounding box
        // around the drawn pet image and set petLookedAt to true when it does
        // and to false otherwise. The gaze arrives in page coordinates (like
        // in drawPupils), so it is first translated into canvas space with the
        // canvas' bounding rect, then compared against the drawn image's rect
        // extended by PET_LOOK_BOX_PADDING on every side.
        function checkGazeOverPet(drawX, drawY, drawWidth, drawHeight) {
            if (smoothed_gaze_x === null || smoothed_gaze_y === null) {
                petLookedAt = false;
                return;
            }

            const rect = canvasElement.getBoundingClientRect();
            const gazeX = smoothed_gaze_x - rect.left;
            const gazeY = smoothed_gaze_y - rect.top;

            petLookedAt = gazeX >= drawX - PET_LOOK_BOX_PADDING &&
                gazeX <= drawX + drawWidth + PET_LOOK_BOX_PADDING &&
                gazeY >= drawY - PET_LOOK_BOX_PADDING &&
                gazeY <= drawY + drawHeight + PET_LOOK_BOX_PADDING;
        }


    });

    // Change the emotion shown on top of the pet body. Accepts one of the
    // values in PET_EMOTIONS, or null to show no emotion. E.g. from game.js:
    //   setPetEmotion('Happy');
    window.setPetEmotion = function (emotion) {
        if (emotion === null || PET_EMOTIONS.includes(emotion)) {
            currentEmotion = emotion;
        } else {
            console.warn(`Unknown pet emotion: ${emotion}. Expected one of: ${PET_EMOTIONS.join(', ')}, or null.`);
        }
    };

    // Make the pet ask for attention
    window.requestPetAttention = function (callback) {
        seekingAttention = true;
        emotionBeforeAttention = currentEmotion;
        currentEmotion = 'Sad';
        onPetted = callback;
    };

    // The canvas sits behind the page (z-index -10) and never receives mouse
    // events itself, so listen on the document and check whether the double
    // click landed on the canvas.
    document.addEventListener('dblclick', (event) => {
        if (!seekingAttention) {
            return;
        }
        const rect = document.getElementById('companionCanvas').getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) {
            return;
        }
        seekingAttention = false;
        currentEmotion = emotionBeforeAttention;
        if (onPetted) {
            onPetted();
        }
    });

    // Also expose the valid emotion names for callers.
    window.PET_EMOTIONS = PET_EMOTIONS;
})();
