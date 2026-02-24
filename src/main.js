import './style.css'

const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

// --- Data: The Knowledge Base (Fallback & Manual Selection) ---
const skillsDatabase = {
    hockey: {
        crossover_bw: { name: "Backward Crossovers", query: "hockey backward crossovers tutorial", mistakes: [], correction: "" },
        crossover_fw: { name: "Forward Crossovers", query: "hockey forward crossovers tutorial", mistakes: [], correction: "" },
        hockey_stop: { name: "Hockey Stop", query: "how to hockey stop tutorial", mistakes: [], correction: "" },
        tight_turn: { name: "Tight Turn", query: "hockey tight turn technique", mistakes: [], correction: "" },
        slapshot: { name: "Slap Shot", query: "how to hockey slap shot tutorial", mistakes: [], correction: "" },
        wristshot: { name: "Wrist Shot", query: "hockey wrist shot technique", mistakes: [], correction: "" },
        snapshot: { name: "Snap Shot", query: "hockey snap shot tutorial", mistakes: [], correction: "" },
        backhand_shot: { name: "Backhand Shot", query: "hockey backhand shot technique", mistakes: [], correction: "" },
        toe_drag: { name: "Toe Drag", query: "hockey toe drag tutorial", mistakes: [], correction: "" },
        saucer_pass: { name: "Saucer Pass", query: "how to saucer pass hockey", mistakes: [], correction: "" }
    },
    figureskating: {
        waltzjump: { name: "Waltz Jump", query: "figure skating waltz jump tutorial", mistakes: [], correction: "" },
        salchow: { name: "Salchow Jump", query: "figure skating salchow jump tutorial", mistakes: [], correction: "" },
        toeloop: { name: "Toe Loop", query: "figure skating toe loop tutorial", mistakes: [], correction: "" },
        loop: { name: "Loop Jump", query: "figure skating loop jump tutorial", mistakes: [], correction: "" },
        flip: { name: "Flip Jump", query: "figure skating flip jump tutorial", mistakes: [], correction: "" },
        lutz: { name: "Lutz Jump", query: "figure skating lutz jump tutorial", mistakes: [], correction: "" },
        axel: { name: "Axel Jump", query: "how to axel jump figure skating", mistakes: [], correction: "" },
        scratchspin: { name: "Scratch Spin", query: "figure skating scratch spin tutorial", mistakes: [], correction: "" },
        sitspin: { name: "Sit Spin", query: "figure skating sit spin tutorial", mistakes: [], correction: "" },
        camelspin: { name: "Camel Spin", query: "figure skating camel spin tutorial", mistakes: [], correction: "" },
        layback: { name: "Layback Spin", query: "figure skating layback spin tutorial", mistakes: [], correction: "" },
        spiral: { name: "Spiral Sequence", query: "figure skating spiral technique", mistakes: [], correction: "" },
        twizzles: { name: "Twizzles", query: "figure skating twizzles tutorial", mistakes: [], correction: "" },
        spread_eagle: { name: "Spread Eagle", query: "figure skating spread eagle tutorial", mistakes: [], correction: "" }
    }
};


// --- DOM Elements ---
const liveVideo = document.getElementById('liveVideo');
const playbackVideo = document.getElementById('playbackVideo');
const captureCanvas = document.getElementById('captureCanvas');
const startCameraBtn = document.getElementById('startCameraBtn');
const cameraOverlay = document.getElementById('cameraOverlay');

const recordBtn = document.getElementById('recordBtn');
const stopBtn = document.getElementById('stopBtn');
const analyzeBtn = document.getElementById('analyzeBtn');
const deleteBtn = document.getElementById('deleteBtn');
const recordingIndicator = document.getElementById('recordingIndicator');


const videoUpload = document.getElementById('videoUpload');
const uploadBtn = document.getElementById('uploadBtn');


const sportSelect = document.getElementById('sportSelect');
const detectionStatus = document.getElementById('detectionStatus');
const confidenceBadge = document.getElementById('confidenceBadge');

const wrongSkillBtn = document.getElementById('wrongSkillBtn');
const manualOverrideContainer = document.getElementById('manualOverrideContainer');
const manualSkillSelect = document.getElementById('manualSkillSelect');


const analysisPanel = {
    placeholder: document.getElementById('analysisPlaceholder'),
    loading: document.getElementById('analysisLoading'),
    content: document.getElementById('analysisContent'),
    mistakes: document.getElementById('mistakesList'),
    correction: document.getElementById('correctionText'),
    link: document.getElementById('youtubeLink'),
    skillName: document.getElementById('detectedSkillName')
};


// --- State ---
let mediaRecorder;
let recordedChunks = [];
let stream = null;
let currentAnalysisSport = 'hockey';
let lastCapturedFrames = []; // Store frames for re-analysis


// --- Helper: Capture Frame ---
function captureFrame() {
    const context = captureCanvas.getContext('2d');
    captureCanvas.width = playbackVideo.videoWidth;
    captureCanvas.height = playbackVideo.videoHeight;
    context.drawImage(playbackVideo, 0, 0, captureCanvas.width, captureCanvas.height);
    // Get base64 string without header
    return captureCanvas.toDataURL('image/jpeg').split(',')[1];
}


// --- Helper: Call Gemini API ---
async function analyzeWithGemini(base64Images, sport, forcedSkillName = null) {
    const model = "gemini-2.5-flash-preview-09-2025";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    let prompt;


    if (forcedSkillName) {
        // Prompt for Manual Override (Custom feedback for known skill)
        prompt = `
            You are an expert ${sport} coach. The user is performing a **${forcedSkillName}**.
            Analyze this sequence of 3 frames from their practice video.
           
            **Task:**
            1. Observe their specific body mechanics (knees, edges, arms, head position) in these frames.
            2. Identify 3 specific mistakes **visible in these images** for a ${forcedSkillName}. Do not give generic advice.
            3. Provide a technical correction tailored to **this specific user's form**. **Use simple, beginner-friendly language. Avoid overly technical jargon.**
            4. Provide a search query.
           
            Respond ONLY with valid JSON in this exact format:
            {
                "name": "${forcedSkillName}",
                "mistakes": ["Specific Observation 1", "Specific Observation 2", "Specific Observation 3"],
                "correction": "Specific technical correction for this user",
                "query": "search query"
            }
        `;
    } else {
        // Prompt for Auto-Detection
        const knownSkills = Object.values(skillsDatabase[sport]).map(s => s.name).join(', ');
        prompt = `
            You are an expert ${sport} coach. Analyze this sequence of 3 frames from a user's practice video.
            The frames show the progression of a skill (Start, Middle, End).
           
            **Knowledge Base:** The user is likely performing one of these specific skills:
            ${knownSkills}
           
            **Analysis Task:**
            1. Match the visual movement in the frames to the closest skill from the list above.
            2. **CRITICAL:** Do not provide generic textbook advice. **Look closely at the user's body positions in the images.**
            3. Identify 3 specific mistakes or areas for improvement **visible in these specific frames** (e.g., "Your knee isn't bent enough in frame 2", "You are leaning too far forward").
            4. Provide a specific technical correction tailored to **this user's performance**. **Use simple, beginner-friendly language. Avoid overly technical jargon.**
            5. Provide a search query for finding tutorials.
           
            Respond ONLY with valid JSON in this exact format:
            {
                "name": "Skill Name (Must match one from list above if possible)",
                "mistakes": ["Specific observation 1", "Specific observation 2", "Specific observation 3"],
                "correction": "Tailored advice for this user",
                "query": "search query"
            }
        `;
    }


    // Construct parts with text prompt + all images
    const parts = [{ text: prompt }];
    base64Images.forEach(img => {
        parts.push({ inlineData: { mimeType: "image/jpeg", data: img } });
    });


    const payload = {
        contents: [{ parts: parts }]
    };


    // Retry logic (Exponential Backoff)
    const maxRetries = 3;
    let attempt = 0;

    while (attempt < maxRetries) {
        try {
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });


            if (!response.ok) {
                const errText = await response.text();
                console.warn("API Request Failed:", response.status, errText);
                throw new Error(`API Request Failed: ${response.status}`);
            }


            const data = await response.json();
            if (!data.candidates || data.candidates.length === 0) {
                throw new Error("No candidates in response");
            }

            const textResponse = data.candidates[0].content.parts[0].text;
            const jsonStr = textResponse.replace(/```json/g, '').replace(/```/g, '').trim();
            return JSON.parse(jsonStr);


        } catch (error) {
            attempt++;
            console.warn(`Attempt ${attempt} failed:`, error);
            if (attempt >= maxRetries) throw error;
            // Wait before retrying (1s, 2s, 4s)
            await new Promise(r => setTimeout(r, 1000 * Math.pow(2, attempt - 1)));
        }
    }
}


// --- Camera Handling ---
async function initCamera() {
    try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        liveVideo.srcObject = stream;
        cameraOverlay.classList.add('hidden');
        recordBtn.disabled = false;
    } catch (err) {
        console.error("Camera access denied:", err);
        alert("Please enable camera access to use GlideGuide.");
    }
}


// --- Recording Logic ---
function startRecording() {
    recordedChunks = [];

    const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    let selectedType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type)) || '';


    try {
        mediaRecorder = new MediaRecorder(stream, { mimeType: selectedType });
    } catch (e) {
        mediaRecorder = new MediaRecorder(stream);
    }


    mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
            recordedChunks.push(event.data);
        }
    };


    mediaRecorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType });
        const url = URL.createObjectURL(blob);

        liveVideo.classList.add('hidden');
        playbackVideo.src = url;
        playbackVideo.classList.remove('hidden');
        playbackVideo.controls = true;

        stopBtn.classList.add('hidden');
        recordingIndicator.classList.add('hidden');
        analyzeBtn.classList.remove('hidden');
        deleteBtn.classList.remove('hidden');
    };


    mediaRecorder.start();
    recordBtn.classList.add('hidden');
    uploadBtn.classList.add('hidden');
    stopBtn.classList.remove('hidden');
    recordingIndicator.classList.remove('hidden');
    resetAnalysisPanel();
}


function stopRecording() {
    mediaRecorder.stop();
}


// --- File Upload Logic ---
function handleUpload(event) {
    const file = event.target.files[0];
    if (!file) return;


    const url = URL.createObjectURL(file);
    playbackVideo.src = url;

    liveVideo.classList.add('hidden');
    cameraOverlay.classList.add('hidden');
    playbackVideo.classList.remove('hidden');
    playbackVideo.controls = true;


    recordBtn.classList.add('hidden');
    uploadBtn.classList.add('hidden');
    analyzeBtn.classList.remove('hidden');
    deleteBtn.classList.remove('hidden');

    resetAnalysisPanel();
}


function deleteVideo() {
    URL.revokeObjectURL(playbackVideo.src);
    playbackVideo.src = '';
    playbackVideo.classList.add('hidden');

    analyzeBtn.classList.add('hidden');
    deleteBtn.classList.add('hidden');

    videoUpload.value = '';
    uploadBtn.classList.remove('hidden');
    recordBtn.classList.remove('hidden');


    if (stream) {
        liveVideo.classList.remove('hidden');
    } else {
        liveVideo.classList.remove('hidden');
        cameraOverlay.classList.remove('hidden');
    }

    resetAnalysisPanel();
}


// --- Analysis Logic ---
function displayResults(data) {
    analysisPanel.skillName.innerText = data.name;
    analysisPanel.mistakes.innerHTML = data.mistakes
        .map(m => `<li>${m}</li>`).join('');

    analysisPanel.correction.innerText = data.correction;

    const query = encodeURIComponent(data.query);
    analysisPanel.link.href = `https://www.youtube.com/results?search_query=${query}`;
}


function populateManualSkills() {
    const skills = skillsDatabase[currentAnalysisSport];
    manualSkillSelect.innerHTML = '';

    for (const key in skills) {
        const option = document.createElement('option');
        option.value = key;
        option.textContent = skills[key].name;
        manualSkillSelect.appendChild(option);
    }
}


async function performAnalysis() {
    currentAnalysisSport = sportSelect.value;
    lastCapturedFrames = []; // Reset frames


    // UI State: Loading
    analysisPanel.placeholder.classList.add('hidden');
    analysisPanel.content.classList.add('hidden');
    analysisPanel.loading.classList.remove('hidden');
    manualOverrideContainer.classList.add('hidden');
    detectionStatus.innerText = "Initializing Multi-Frame Capture...";
    confidenceBadge.className = "hidden"; // Hide confidence badge initially


    // 1. Play Video
    playbackVideo.currentTime = 0;
    playbackVideo.play();
    populateManualSkills();


    const captureInterval = 800; // ms between captures
    const maxFrames = 3;
    let capturedCount = 0;


    // 2. Start Capture Interval
    const captureLoop = setInterval(async () => {
        // If video ends or we have enough frames
        if (playbackVideo.ended || playbackVideo.paused || capturedCount >= maxFrames) {
            clearInterval(captureLoop);

            if (lastCapturedFrames.length > 0) {
                await finalizeAnalysis(lastCapturedFrames);
            } else {
                // Emergency fallback
                const singleFrame = captureFrame();
                lastCapturedFrames.push(singleFrame);
                await finalizeAnalysis([singleFrame]);
            }
            return;
        }


        // Capture Frame
        detectionStatus.innerText = `Capturing frame ${capturedCount + 1}/${maxFrames}...`;
        lastCapturedFrames.push(captureFrame());
        capturedCount++;


    }, captureInterval);


    // 3. Finalize and Send to API
    async function finalizeAnalysis(frames) {
        detectionStatus.innerText = "Analyzing frame sequence...";

        try {
            // Call Real AI with Array of Frames
            const aiData = await analyzeWithGemini(frames, currentAnalysisSport);

            // Show results logic
            const onVideoEnded = () => {
                analysisPanel.loading.classList.add('hidden');
                analysisPanel.content.classList.remove('hidden');

                // Update UI to show High Confidence
                confidenceBadge.innerText = "AI Confidence: High";
                confidenceBadge.className = "bg-sky-100 text-sky-600 text-xs font-bold px-3 py-1.5 rounded-lg border border-sky-200 whitespace-nowrap";

                displayResults(aiData);
                playbackVideo.removeEventListener('ended', onVideoEnded);
            };


            if (playbackVideo.ended || playbackVideo.paused) {
                onVideoEnded();
            } else {
                playbackVideo.addEventListener('ended', onVideoEnded);
                detectionStatus.innerText = "Finalizing report...";
            }


        } catch (error) {
            console.warn("AI Analysis unavailable (API Key missing or invalid). Switching to offline mode.");
            detectionStatus.innerText = "AI Unavailable. Switching to offline database...";

            // Fallback to random skill from DB
            const skills = Object.keys(skillsDatabase[currentAnalysisSport]);
            const randomKey = skills[Math.floor(Math.random() * skills.length)];
            const dbSkill = skillsDatabase[currentAnalysisSport][randomKey];

            // Construct fallback data using REAL content from DB
            const fallbackData = {
                name: dbSkill.name + " (Demo Simulation)",
                mistakes: ["Offline Mode: Using generic feedback.", ...dbSkill.mistakes],
                correction: dbSkill.correction || "Check internet connection for custom AI feedback.",
                query: dbSkill.query
            };

            const onVideoEnded = () => {
                analysisPanel.loading.classList.add('hidden');
                analysisPanel.content.classList.remove('hidden');

                // Update UI to show Offline Mode
                confidenceBadge.innerText = "Offline Mode (Demo)";
                confidenceBadge.className = "bg-slate-700 text-gray-300 text-xs px-2 py-1 rounded border border-gray-600 ml-2 whitespace-nowrap";

                displayResults(fallbackData);
                playbackVideo.removeEventListener('ended', onVideoEnded);
            };

            if (playbackVideo.ended || playbackVideo.paused) onVideoEnded();
            else playbackVideo.addEventListener('ended', onVideoEnded);
        }
    }
}


function resetAnalysisPanel() {
    analysisPanel.content.classList.add('hidden');
    analysisPanel.loading.classList.add('hidden');
    analysisPanel.placeholder.classList.remove('hidden');
    manualOverrideContainer.classList.add('hidden');
}


// --- Event Listeners ---
startCameraBtn.addEventListener('click', initCamera);
recordBtn.addEventListener('click', startRecording);
stopBtn.addEventListener('click', stopRecording);
deleteBtn.addEventListener('click', deleteVideo);
analyzeBtn.addEventListener('click', performAnalysis);

uploadBtn.addEventListener('click', () => videoUpload.click());
videoUpload.addEventListener('change', handleUpload);


wrongSkillBtn.addEventListener('click', () => {
    manualOverrideContainer.classList.toggle('hidden');
});

// Handle Manual Override
manualSkillSelect.addEventListener('change', async (e) => {
    const skillKey = e.target.value;
    const skillName = skillsDatabase[currentAnalysisSport][skillKey].name; // Get display name

    // UI Update: Show loading specifically for re-analysis
    analysisPanel.content.classList.add('opacity-50'); // Dim existing results
    const originalText = confidenceBadge.innerText;
    confidenceBadge.innerText = "Re-analyzing for " + skillName + "...";
    confidenceBadge.className = "bg-blue-900/50 text-blue-400 text-xs px-2 py-1 rounded border border-blue-800 ml-2 whitespace-nowrap animate-pulse";
    confidenceBadge.classList.remove('hidden');


    try {
        // Try AI Re-analysis with the specific skill context
        if (lastCapturedFrames.length > 0) {
            // Pass the skillName as the 3rd argument to force specific analysis
            const aiData = await analyzeWithGemini(lastCapturedFrames, currentAnalysisSport, skillName);
            confidenceBadge.innerText = "AI Confidence: High (Manual Override)";
            confidenceBadge.className = "bg-sky-100 text-sky-600 text-xs font-bold px-3 py-1.5 rounded-lg border border-sky-200 whitespace-nowrap";
            displayResults(aiData);
        } else {
            throw new Error("No frames to analyze");
        }
    } catch (err) {
        // Fallback to DB if AI fails or no frames
        console.warn("Manual AI analysis failed, using DB fallback", err);
        const data = skillsDatabase[currentAnalysisSport][skillKey];
        const manualData = {
            name: data.name,
            mistakes: data.mistakes.length > 0 ? data.mistakes : ["Standard mistakes for this skill (Offline Mode)"],
            correction: data.correction || "Check online for video tutorials.",
            query: data.query
        };
        confidenceBadge.innerText = "Manual Selection (Database)";
        confidenceBadge.className = "bg-yellow-900/50 text-yellow-400 text-xs px-2 py-1 rounded border border-yellow-800 ml-2 whitespace-nowrap";
        displayResults(manualData);
    } finally {
        analysisPanel.content.classList.remove('opacity-50');
    }
});


// Initialize Snow
function createSnowflakes() {
    const snowContainer = document.createElement('div');
    snowContainer.id = 'snow-container';
    snowContainer.style.position = 'fixed';
    snowContainer.style.top = '0';
    snowContainer.style.left = '0';
    snowContainer.style.width = '100%';
    snowContainer.style.height = '100%';
    snowContainer.style.pointerEvents = 'none';
    snowContainer.style.zIndex = '0';
    document.body.prepend(snowContainer);


    const characters = ['❄', '❅', '❆', '•'];
    const numberOfSnowflakes = 50;


    for (let i = 0; i < numberOfSnowflakes; i++) {
        const snowflake = document.createElement('div');
        snowflake.classList.add('snowflake');
        snowflake.innerText = characters[Math.floor(Math.random() * characters.length)];

        // Random properties
        const left = Math.random() * 100 + 'vw';
        const animationDuration = Math.random() * 5 + 10 + 's'; // 10-15s
        const animationDelay = Math.random() * 10 + 's';
        const fontSize = Math.random() * 10 + 10 + 'px'; // 10-20px
        const opacity = Math.random() * 0.3 + 0.1; // 0.1 - 0.4


        snowflake.style.left = left;
        snowflake.style.animationDuration = animationDuration;
        snowflake.style.animationDelay = animationDelay;
        snowflake.style.fontSize = fontSize;
        snowflake.style.opacity = opacity;


        snowContainer.appendChild(snowflake);
    }
}
createSnowflakes();


recordBtn.disabled = true;
