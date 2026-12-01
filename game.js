let clickCount = 0;
let onesClicked = 0;

let setupScreen;
let setupButton;
let participantNameInput;
let gazeResponsiveCheckbox;
let startScreen;
let pointsScreen;
let gridScreen;
let startButton;
let pointsContainer;
let gridContainer;

// Experiment setup variables (persisted in localStorage)
var gaze_responsive = false;
var participant_name = '';

var gaze_x;
var gaze_y;

// Smoothed gaze position: running average of the raw gaze samples over a
// 1 second window, drawn on screen as an overlayed red circle.
const GAZE_SMOOTHING_WINDOW_MS = 1000;
const GAZE_CIRCLE_DIAMETER_PX = 10;
const gaze_buffer = [];

// Play time after which the pet asks for attention (set to 5 * 60 * 1000 for 5 minutes).
const ATTENTION_INTERVAL_MS = 60 * 1000;

// Count-up timer: ms spent on the grid screen since the pet was last petted.
let playTimeMs = 0;
let petWaitingForAttention = false;

var smoothed_gaze_x;
var smoothed_gaze_y;
let gazeOverlay;

document.addEventListener('DOMContentLoaded', () => {
    setupScreen = document.getElementById('setupScreen');
    setupButton = document.getElementById('setupButton');
    participantNameInput = document.getElementById('participantName');
    gazeResponsiveCheckbox = document.getElementById('gazeResponsive');
    startScreen = document.getElementById('startScreen');
    pointsScreen = document.getElementById('pointsScreen');
    gridScreen = document.getElementById('gridScreen');
    startButton = document.getElementById('startButton');
    pointsContainer = document.getElementById('pointsContainer');
    gridContainer = document.getElementById('gridContainer');

    // Count up while the grid screen is shown. Once the interval is reached the
    // companion asks for attention, and the timer pauses until it has been petted.
    setInterval(() => {
        if (!gridScreen.classList.contains('active') || petWaitingForAttention) {
            return;
        }
        playTimeMs += 1000;
        if (playTimeMs >= ATTENTION_INTERVAL_MS) {
            petWaitingForAttention = true;
            requestPetAttention(() => {
                petWaitingForAttention = false;
                playTimeMs = 0;
            });
        }
    }, 1000); // Adjust the interval to control how often the timer updates (1000ms = 1 second)

    // Restore previously saved experiment setup from localStorage
    loadSetup();

    // Clear localStorage, save the experiment setup and show the start screen
    setupButton.addEventListener('click', () => {
        // Start each experiment session with an empty storage (old game logs etc.)
        localStorage.clear();

        gaze_responsive = gazeResponsiveCheckbox.checked;
        participant_name = participantNameInput.value.trim();
        localStorage.setItem('gaze_responsive', gaze_responsive);
        localStorage.setItem('participant_name', participant_name);

        setupScreen.classList.remove('active');
        startScreen.classList.add('active');
    });

    // Start the game
    startButton.addEventListener('click', () => {
        startScreen.classList.remove('active');
        pointsScreen.classList.add('active');
        startWebGazer();
        createPoints();
        webgazer.showVideo(true);
    });

    
});

// Load the experiment setup values from localStorage into the setup form
function loadSetup() {
    const savedGazeResponsive = localStorage.getItem('gaze_responsive');
    if (savedGazeResponsive !== null) {
        gaze_responsive = savedGazeResponsive === 'true';
    }

    const savedParticipantName = localStorage.getItem('participant_name');
    if (savedParticipantName !== null) {
        participant_name = savedParticipantName;
    }

    gazeResponsiveCheckbox.checked = gaze_responsive;
    participantNameInput.value = participant_name;
}


function startWebGazer() {
    webgazer.setGazeListener(function(data, elapsedTime) {
	if (data == null) {
		return;
	}
	gaze_x = data.x; //these x coordinates are relative to the viewport
	gaze_y = data.y; //these y coordinates are relative to the viewport
	updateSmoothedGaze(gaze_x, gaze_y);
    }).begin();
    webgazer.showPredictionPoints(false);
    ensureGazeOverlay();
}

// Update the 1 second moving average of the raw gaze position and redraw
// the overlay circle at the smoothed position.
function updateSmoothedGaze(x, y) {
    const now = performance.now();

    // Record the newest raw sample
    gaze_buffer.push({ x: x, y: y, t: now });

    // Drop samples that fell out of the 1 second smoothing window
    while (gaze_buffer.length > 0 && now - gaze_buffer[0].t > GAZE_SMOOTHING_WINDOW_MS) {
        gaze_buffer.shift();
    }

    // Average position over all samples inside the window
    let sumX = 0;
    let sumY = 0;
    for (const sample of gaze_buffer) {
        sumX += sample.x;
        sumY += sample.y;
    }
    smoothed_gaze_x = sumX / gaze_buffer.length;
    smoothed_gaze_y = sumY / gaze_buffer.length;

    drawGazeOverlay();
}

// Create the overlay circle once, fixed to the viewport so it sits on top
// of every screen. Pointer events are disabled so it never blocks clicks
// on the points or grid cells.
function ensureGazeOverlay() {
    if (gazeOverlay) {
        return;
    }
    gazeOverlay = document.createElement('div');
    gazeOverlay.style.position = 'fixed';
    gazeOverlay.style.width = GAZE_CIRCLE_DIAMETER_PX + 'px';
    gazeOverlay.style.height = GAZE_CIRCLE_DIAMETER_PX + 'px';
    gazeOverlay.style.backgroundColor = 'red';
    gazeOverlay.style.borderRadius = '50%';
    gazeOverlay.style.pointerEvents = 'none';
    gazeOverlay.style.zIndex = '9999';
    gazeOverlay.style.transform = 'translate(-50%, -50%)'; // centre the circle on the position
    gazeOverlay.style.display = 'none';
    document.body.appendChild(gazeOverlay);
}

// Move the overlay circle to the current smoothed gaze position
function drawGazeOverlay() {
    if (!gazeOverlay) {
        return;
    }
    gazeOverlay.style.display = 'block';
    gazeOverlay.style.left = smoothed_gaze_x + 'px';
    gazeOverlay.style.top = smoothed_gaze_y + 'px';
}

// --- Points screen: initial calibration for webgazer ---

// Create points for the points screen
function createPoints() {
    const points = [
        { top: '10%', left: '10%' }, // Top-left corner
        { top: '10%', left: '50%' }, // Top edge
        { top: '10%', right: '10%' }, // Top-right corner
        { top: '50%', left: '10%' }, // Left edge
        { top: '50%', left: '50%' }, // Center
        { top: '50%', right: '10%' }, // Right edge
        { bottom: '10%', left: '10%' }, // Bottom-left corner
        { bottom: '10%', left: '50%' }, // Bottom edge
        { bottom: '10%', right: '10%' } // Bottom-right corner
    ];

    points.forEach(point => {
        const pointElement = document.createElement('div');
        pointElement.className = 'point';
        Object.assign(pointElement.style, point);
        const pointClicks = {};

        pointElement.addEventListener('click', () => {
            const pointId = Object.keys(point).find(key => point[key] === pointElement.style[key]);
            pointClicks[pointId] = (pointClicks[pointId] || 0) + 1;
            if (pointClicks[pointId] === 5) {
                pointElement.style.backgroundColor = 'green';
            }
            clickCount++;
        });
        pointsContainer.appendChild(pointElement);
    });

    const skipButton = document.getElementById('skipButton');
    skipButton.addEventListener('click', () => {
        pointsScreen.classList.remove('active');
        gridScreen.classList.add('active');
        createGrid();
        webgazer.showVideo(false);
    });
}

// --- Grid screen: the experiment ---


let totalOnes;
let previous_timeStamp = 0;


function calculateTimeStamp(){
    // Pure on purpose: it must not touch previous_timeStamp. That variable
    // tracks the previous click's timestamp so the next click can log its
    // sinceLastClick gap; overwriting it here first would make every gap 0.
    return Math.floor((Date.now() - startTime));
}

// Create grid for the grid screen
function createGrid() {
    const gridSize = 10;
    const grid = [];
    startTime = Date.now();

    totalOnes = 0;

    // Restart the click-gap baseline so the first click on this grid
    // measures its sinceLastClick from the grid's creation time.
    previous_timeStamp = 0;

    // Initialize grid with random 1s and 0s
    for (let i = 0; i < gridSize; i++) {
        grid[i] = [];
        for (let j = 0; j < gridSize; j++) {
            grid[i][j] = Math.random() > 0.5 ? 1 : 0;
            if (grid[i][j] === 1) {
                totalOnes++;
            }
        }
    }

    // Clear the grid container
    gridContainer.innerHTML = '';

    // Render grid
    grid.forEach(row => {
        row.forEach(cell => {
            const cellElement = document.createElement('div');
            cellElement.className = `cell ${cell === 1 ? 'one' : ''}`;
            cellElement.textContent = cell;
            cellElement.addEventListener('click', () => {
                const t = calculateTimeStamp();
                // Time since the previous click (or since the grid was
                // created for the first click). This must be computed before
                // the current click's timestamp becomes the new baseline.
                const sinceLastClick = t - previous_timeStamp;
                previous_timeStamp = t;
                if (cell === 1) {
                    if (cellElement.classList.contains('highlighted'))
                    {
                        onesClicked--;
                    }
                    else
                    {
                        onesClicked++;
                    }
                    cellElement.classList.toggle('highlighted');
                    // Log click on 1
                    const logEntry = {
                        type: 'click',
                        sinceLastClick: sinceLastClick,
                        cellValue: cell,
                    };
                    localStorage.setItem('gameLog_' + t, JSON.stringify(logEntry));
                } else if (cell === 0) {
                    cellElement.classList.toggle('highlighted');
                    // Log click on 0
                    const logEntry = {
                        type: 'click',
                        sinceLastClick: sinceLastClick,
                        cellValue: cell,
                    };
                    localStorage.setItem('gameLog_' + t, JSON.stringify(logEntry));
                }
            });
            gridContainer.appendChild(cellElement);
        });
    });

    // Handle user input for total amount of 1s
    let submitTotalButton = document.getElementById('submitTotal');
    submitTotalButton.addEventListener('click', handleSubmitButton);
}

function handleSubmitButton()
{
        const userInput = parseInt(document.getElementById('totalOnes').value);
        // Log submitted count

        const t = calculateTimeStamp();

        const logEntry = {
            sinceLastClick: t - previous_timeStamp,
            type: 'submit',
            userOnes: userInput,
            totalOnes: totalOnes,
        };

        previous_timeStamp = t;

        localStorage.setItem('gameLog_' + t, JSON.stringify(logEntry));

        // Reset the totalOnes input
        document.getElementById('totalOnes').value = '';
        
        // Randomize the grid again
        let submitTotalButton = document.getElementById('submitTotal');
        submitTotalButton.removeEventListener('click',handleSubmitButton);
        createGrid();
}

// --- Finish screen: export logged data as CSV ---

let finishButton;
let downloadScreen;
let downloadCsvButton;
let backToGridButton;
let entryCount;

document.addEventListener('DOMContentLoaded', () => {
    finishButton = document.getElementById('finishButton');
    downloadScreen = document.getElementById('downloadScreen');
    downloadCsvButton = document.getElementById('downloadCsvButton');
    backToGridButton = document.getElementById('backToGridButton');
    entryCount = document.getElementById('entryCount');

    // Show how many entries are ready for download
    entryCount.textContent = `${getLogEntries().length} entries recorded`;

    // Switch to the download screen when the user finishes the game
    finishButton.addEventListener('click', () => {
        entryCount.textContent = `${getLogEntries().length} entries recorded`;
        gridScreen.classList.remove('active');
        downloadScreen.classList.add('active');
    });

    // Return from the download screen to the grid screen
    backToGridButton.addEventListener('click', () => {
        downloadScreen.classList.remove('active');
        gridScreen.classList.add('active');
    });

    downloadCsvButton.addEventListener('click', () =>
    {
        downloadCsv(getLogEntries());
    });
});

// Collect all entries logged to localStorage in chronological order
function getLogEntries() {
    const entries = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key.startsWith('gameLog_')) {
            continue;
        }
        try {
            const entry = JSON.parse(localStorage.getItem(key));
            entry.key = key;
            entries.push(entry);
        } catch (error) {
            // Skip entries that are not valid JSON
        }
    }
    entries.sort((a, b) => Number(a.key.split('_')[1]) - Number(b.key.split('_')[1]));
    return entries;
}

// Build a CSV string from the given log entries
function entriesToCsv(entries) {
    // Get settings from local storage
    participant_name = localStorage.getItem('participant_name');
    gaze_responsive = localStorage.getItem('gaze_responsive');

    const header = 'timestamp,participant_name,gaze_responsive,since_last_click,type,cell_value,userOnes,totalOnes';
    const rows = entries.map(entry => [
        entry.key.split('_')[1],
        participant_name,
        gaze_responsive,
        entry.sinceLastClick,
        entry.type,
        entry.cellValue ?? '',
        entry.userOnes ?? '',
        entry.totalOnes ?? ''
    ].join(','));
    return [header, ...rows].join('\n');
}

// Download all logged entries as a CSV file
function downloadCsv(entries) {
    const csv = entriesToCsv(entries);
    const blob = new Blob([csv], { type: 'text/csv' });
    const link = document.createElement('a');

    participant_name = localStorage.getItem('participant_name');

    link.href = URL.createObjectURL(blob);
    link.download = participant_name + '_' +  new Date().toISOString() + '_' + 'game_log.csv';
    link.click();
    URL.revokeObjectURL(link.href);
}
