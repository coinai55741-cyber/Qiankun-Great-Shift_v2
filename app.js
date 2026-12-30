/* ==========================================================================
   阿黑的客字繪卷 客語排列遊戲 Logic System
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
    // State variables
    let questions = [];
    let currentQuestionIndex = 0;
    let selectedBlocks = []; 
    let remainingBlocks = []; 
    
    let correctCount = 0;
    let totalScore = 0;
    const QUESTION_SCORE = 18;        // 每題 18 分，五題共 90 分（毛筆另有 10 分，合計 100）
    const WRONG_PENALTY = 4.5;        // 答錯一次扣 4.5 分：18 → 13.5 → 9 → 4.5 → 0
    const MAX_WRONG_ATTEMPTS = 4;     // 第 4 次答錯時伯公自動協助過橋（此時該題分數剛好扣完，本題 0 分）
    const BRUSH_MAX_SCORE = 10;       // 毛筆書寫最高 10 分
    let questionScore = QUESTION_SCORE;
    let questionAttempts = 0;
    let questionRecords = [];
    let lastUserSequence = [];
    let storyStepIndex = 0;
    
    let gameStartTime = null;
    let questionStartTime = null;
    let totalElapsedSeconds = 0;
    let resultLocked = false;
    let resultElapsedMs = 0;
    let isAnswerSubmitted = false;
    let draggedBlockId = null;
    let wrongBreakX = null;
    let questionBaseSpeed = 2.0;
    let shouldAutoTransition = false;
    let flashTimer = 0;
    let openingCountdownActive = false;
    let openingCountdownStartedAt = 0;
    const openingCountdownDuration = 3600;
    let selectedDialectId = "1"; // Default 四縣腔
    let writingScore = 0;
    let writingResult = null;
    let brushStageStarted = false;
    let brushCompleted = false;

    // Audio Element & Controls
    const gameAudio = document.getElementById('game-audio');
    const playAudioBtn = document.getElementById('play-audio-btn');
    const soundwave = document.getElementById('soundwave');

    // 題庫（含音檔路徑）更新時改這個版本號，避免瀏覽器還拿著舊題庫
    const QUIZ_DATA_VERSION = '20261031-audio';
    const sfxPath = 'data/music/';
    const sfxVersion = '20261031-1';
    const sfx = {
        click: new Audio(`${sfxPath}S2_m2_click.mp3?v=${sfxVersion}`),
        wrong: new Audio(`${sfxPath}S2_m2_false.mp3?v=${sfxVersion}`),
        next: new Audio(`${sfxPath}S2_m2_next.mp3?v=${sfxVersion}`),
        splash: new Audio(`${sfxPath}S2_m3_splash.mp3?v=${sfxVersion}`),
        pass: new Audio(`${sfxPath}S2_m3_pass.mp3?v=${sfxVersion}`),      // 通過：阿黑平安過橋
        help: new Audio(`${sfxPath}S2_m3_help.mp3?v=${sfxVersion}`),      // 伯公協助：金橋閃光
        finish: new Audio(`${sfxPath}S2_m3_finish.mp3?v=${sfxVersion}`)   // 全部通關：進入結果頁
    };

    // 右上角喇叭按鈕（與 fukuchange 同款）只開關背景音樂；點擊、答對答錯等音效與題目語音不受影響。
    // 直接開硬碟上的 index.html（file://）時，頁面來源是「不透明」的：Chrome 的 location.origin 是 'file://'，
    // 但 postMessage 的 event.origin 卻是 'null'，兩者對不起來，所以要特別處理，否則毛筆頁的訊息會被擋掉。
    const isOpaqueOrigin = window.location.protocol === 'file:' || window.location.origin === 'null';
    const messageTargetOrigin = isOpaqueOrigin ? '*' : window.location.origin;
    const isSameOriginMessage = origin => origin === window.location.origin || (isOpaqueOrigin && origin === 'null');

    const BGM_VOLUME = 0.15;
    const BGM_DUCKED_VOLUME = 0.04;
    const soundToggleBtn = document.getElementById('sound-toggle');
    const soundToggleIcon = soundToggleBtn ? soundToggleBtn.querySelector('img') : null;
    let soundEnabled = true;
    try { soundEnabled = localStorage.getItem('kuro-sound') !== 'off'; } catch (e) { /* 無痕模式等情況就用預設開啟 */ }

    const bgm = new Audio(`${sfxPath}S2_m3_bgmloop.mp3?v=${sfxVersion}`);
    bgm.loop = true;
    bgm.volume = BGM_VOLUME;

    function ensureBgm() {
        if (soundEnabled && bgm.paused) bgm.play().catch(() => {});
    }

    // iPhone／iPad 的 Safari（含 LINE 內建瀏覽器）不允許網頁調整 audio.volume，永遠是最大聲，
    // 壓低背景音樂沒有效果、會蓋掉題目語音。這種裝置改成「語音播放時暫停背景音樂，播完再接著放」。
    const canSetVolume = (() => {
        try { const probe = new Audio(); probe.volume = 0.5; return probe.volume === 0.5; } catch (e) { return false; }
    })();

    // 題目語音播放時把背景音樂壓低，聽力才聽得清楚。
    let unlockingAudio = false;   // 解鎖用的靜音檔播放期間，不要觸發壓低背景音樂
    function setBgmDucked(ducked) {
        if (unlockingAudio) return;
        if (canSetVolume) bgm.volume = ducked ? BGM_DUCKED_VOLUME : BGM_VOLUME;
        else if (ducked) bgm.pause();
        else ensureBgm();
    }
    function duckBgmWhilePlaying(voice) {
        if (!voice) return;
        voice.addEventListener('play', () => setBgmDucked(true));
        voice.addEventListener('pause', () => setBgmDucked(false));
        voice.addEventListener('ended', () => setBgmDucked(false));
    }
    duckBgmWhilePlaying(gameAudio);

    function renderSoundToggle() {
        if (!soundToggleBtn) return;
        soundToggleBtn.setAttribute('aria-pressed', String(soundEnabled));
        soundToggleBtn.setAttribute('aria-label', soundEnabled
            ? '背景音樂，目前開啟，點擊關閉背景音樂'
            : '背景音樂，目前關閉，點擊開啟背景音樂');
        if (soundToggleIcon) soundToggleIcon.src = soundEnabled ? 'data/ui/sound-icon.svg' : 'data/ui/sound-off-icon.svg';
    }

    function setSoundEnabled(enabled) {
        soundEnabled = enabled;
        try { localStorage.setItem('kuro-sound', enabled ? 'on' : 'off'); } catch (e) { /* ignore */ }
        renderSoundToggle();
        if (enabled) ensureBgm();
        else bgm.pause();
    }

    function playSfx(name) {
        const audio = sfx[name];
        if (!audio) return;

        ensureBgm();
        audio.currentTime = 0;
        audio.volume = 0.75;
        audio.play().catch(() => {});
    }

    renderSoundToggle();
    if (soundToggleBtn) {
        soundToggleBtn.addEventListener('click', () => {
            if (soundEnabled) { playSfx('click'); setSoundEnabled(false); }
            else { setSoundEnabled(true); playSfx('click'); }
        });
    }
    // iOS Safari 規定每個 <audio> 都要先在「點擊」當下播放過一次，之後才能由程式自動播放。
    // 題目語音是倒數結束後才自動播的，沒解鎖就會被擋、只剩背景音樂；所以第一次點擊時
    // 先用一小段靜音檔在 gameAudio 上呼叫 play()，之後換成題目音檔就能自動播放。
    const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
    function unlockGameAudio() {
        if (gameAudio.getAttribute('src')) return;   // 已經載入題目就不必解鎖
        unlockingAudio = true;
        gameAudio.src = SILENT_WAV;
        const done = () => {
            setTimeout(() => {
                unlockingAudio = false;
                if (gameAudio.getAttribute('src') === SILENT_WAV) { gameAudio.removeAttribute('src'); gameAudio.load(); }
            }, 300);
        };
        const p = gameAudio.play();
        if (p && p.then) p.then(done, done); else done();
    }
    ['click', 'touchend'].forEach(type => {
        document.addEventListener(type, function unlockOnce() {
            document.removeEventListener('click', unlockOnce);
            document.removeEventListener('touchend', unlockOnce);
            unlockGameAudio();
        }, true);
    });

    // 瀏覽器要求先有使用者操作才能播放：第一次點擊／按鍵就開始背景音樂。
    ['pointerdown', 'keydown'].forEach(type => {
        document.addEventListener(type, function startBgmOnce() {
            document.removeEventListener(type, startBgmOnce);
            ensureBgm();
        });
    });
    
    // UI Elements
    const appHeader = document.querySelector('.app-header');
    const storyCard = document.getElementById('story-card');
    const storyCanvas = document.getElementById('story-canvas');
    const storyBackgroundImage = new Image();
    let storyBackgroundFailed = false;
    storyBackgroundImage.src = 'data/image/S2_m3_story_bg.webp?v=20261029-2';
    storyBackgroundImage.addEventListener('load', () => {
        if (storyCard && !storyCard.classList.contains('hidden')) drawStoryScene();
    });
    storyBackgroundImage.addEventListener('error', () => {
        storyBackgroundFailed = true;
        if (storyCard && !storyCard.classList.contains('hidden')) drawStoryScene();
    });
    const storySpeaker = document.getElementById('story-speaker');
    const storyLine = document.getElementById('story-line');
    const storyAvatarImg = document.getElementById('story-avatar-img');
    const storyCharacterLayer = document.querySelector('.story-character-layer');
    const storyStandingCharacters = document.querySelectorAll('[data-story-character]');
    const storyAudioVisualizer = document.getElementById('story-audio-visualizer');
    const storyBridgeAnimation = document.getElementById('story-bridge-animation');
    const storyNextBtn = document.getElementById('story-next-btn');
    const storySkipBtn = document.getElementById('story-skip-btn');
    const bokongAssist = document.getElementById('bokong-assist');
    const introCard = document.getElementById('intro-card');
    const startAdventureBtn = document.getElementById('start-adventure-btn');
    const gameCard = document.getElementById('game-card');
    const resultsCard = document.getElementById('results-card');
    const displayLevel = document.getElementById('display-level');
    const questionNumber = document.getElementById('question-number');
    const scoreDisplay = document.getElementById('score-display');
    const progressBar = document.getElementById('progress-bar');
    const questionCategory = document.getElementById('question-category');


    
    const hintBtn = document.getElementById('hint-btn');
    const hintText = document.getElementById('hint-text');
    const helpBgBtn = document.getElementById('help-bg-btn');
    
    const answerContainer = document.getElementById('answer-container');
    const candidatesContainer = document.getElementById('candidates-container');
    
    const clearBtn = document.getElementById('clear-btn');
    const submitBtn = document.getElementById('submit-btn');
    
    // Feedback Panel
    const feedbackPanel = document.getElementById('feedback-panel');
    const nextBtn = document.getElementById('next-btn');
    
    // Results Panel
    const resultScore = document.getElementById('result-score');
    const resultAccuracy = document.getElementById('result-accuracy');
    const resultTime = document.getElementById('result-time');
    const resultRank = document.getElementById('result-rank');
    const resultBackBtn = document.getElementById('result-back-btn');
    const restartBtn = document.getElementById('restart-btn');
    const resultSummary = document.getElementById('result-summary');
    const resultStageImage = document.getElementById('result-stage-image');
    const rankingSection = document.getElementById('ranking-section');
    const brushStageOverlay = document.getElementById('brush-stage-overlay');
    const brushStageFrame = document.getElementById('brush-stage-frame');
    const brushStageClose = document.getElementById('brush-stage-close');
    const brushStageTitle = document.getElementById('brush-stage-title');
    const brushStageSubtitle = document.getElementById('brush-stage-subtitle');

    // Speed buttons
    const speedButtons = document.querySelectorAll('.speed-btn');

    // ---------------------------------------------------------
    // 2D HTML5 Canvas Runner Game Engine
    // ---------------------------------------------------------
    const canvas = document.getElementById('runner-canvas');
    const ctx = canvas.getContext('2d');
    
    const runnerStageScale = 1.5;
    const baseCanvasWidth = 960;
    const baseCanvasHeight = 200;
    const canvasWidth = Math.round(baseCanvasWidth * runnerStageScale);
    const canvasHeight = Math.round(baseCanvasHeight * runnerStageScale);
    const rs = (value) => value * runnerStageScale;
    let runnerCanvasScale = 1;

    function resizeRunnerCanvasForDisplay() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const displayScale = Math.max(rect.width / canvasWidth, rect.height / canvasHeight);
        const pixelRatio = window.devicePixelRatio || 1;
        const nextScale = Math.min(4, Math.max(2, Math.ceil(displayScale * pixelRatio)));
        const nextWidth = Math.round(canvasWidth * nextScale);
        const nextHeight = Math.round(canvasHeight * nextScale);

        if (canvas.width !== nextWidth || canvas.height !== nextHeight || runnerCanvasScale !== nextScale) {
            canvas.width = nextWidth;
            canvas.height = nextHeight;
            runnerCanvasScale = nextScale;
        }

        ctx.setTransform(runnerCanvasScale, 0, 0, runnerCanvasScale, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
    }
    const groundY = rs(140);
    const riverY = rs(175);
    
    let scrollX = 0;
    let skyScrollX = 0;
    let mountainScrollX = 0;
    let forestScrollX = 0;
    
    let speedMultiplier = 1.0;
    const baseSpeed = rs(2.0); 
    let activeSpeed = baseSpeed;
    
    const getDogStartX = () => canvasWidth / 3;
    const getDogEntryX = () => getDogStartX() - rs(300);
    const getCliffTargetX = () => getDogStartX() + rs(50);
    let dogX = getDogStartX();
    let dogY = groundY;
    let dogState = 'running'; // 'running', 'crossing', 'falling', 'splashing', 'recovering'
    let dogFrame = 0;
    
    // Cliff settings are authored against a 960x200 base stage, then scaled for sharper drawing.
    let cliffX = rs(1200); 
    const bridgeGapScale = 0.84;
    const fallbackCliffWidth = rs(154);
    const getBridgeHeight = () => rs(22);
    const getBridgeLandingOverlap = () => rs(18);
    const getCliffWidth = () => isImageReady(runnerAssets.bridge)
        ? (runnerAssets.bridge.naturalWidth * (getBridgeHeight() / runnerAssets.bridge.naturalHeight) - rs(4)) * bridgeGapScale
        : fallbackCliffWidth;
    const getBridgeDrawX = () => cliffX - getBridgeLandingOverlap();
    const getBridgeDrawWidth = () => getCliffWidth() + getBridgeLandingOverlap() * 2;
    let hasCliffAppeared = false;
    let pendingBogongHelp = false;   // 已按求助伯公，等阿黑跑到岸邊才施法
    
    let animationFrameId = null;
    let isGamePaused = false;
    
    // Splash & sparkles particles
    let splashParticles = [];
    let sparkles = [];
    let speedLines = [];
    let bridgeAlpha = 0.0;

    // Bridge build sequence: 'wood' (correct), 'broken' (wrong), 'golden' (Bo-Gong help), null (no bridge)
    let bridgeKind = null;
    let bridgeChars = [];
    let bridgeBuildProgress = 1;
    let buildFrame = 0;
    let buildDuration = 18;
    let buildHold = 4;
    let pendingWrongCharCount = 0;
    let helpAfterRecovery = false;
    let isWetRecovery = false;
    let shakeFrames = 0;
    let splashFrames = 0;
    let nextCliffStartX = 0;
    let fastForward = false;
    const fastForwardSteps = 4;
    const skippableStates = ['building', 'crossing', 'falling', 'splashing', 'advancing', 'shaking'];
    const getCliffRushSpeed = () => rs(16) * speedMultiplier;
    const getDashSpeed = () => rs(9) * speedMultiplier;
    const getAdvanceSpeed = () => rs(16) * speedMultiplier;

    const runnerAssetPath = 'data/image/';
    const runnerAssetVersion = '20261031-webp1';
    const useRunnerImageLayers = true;
    const runnerAssets = {
        mountains: loadRunnerImage('S2_m3_yamaloop.webp'),
        village: loadRunnerImage('S2_m3_village.webp'),
        grass: loadRunnerImage('S2_m3_grass.webp'),
        floorLoop: loadRunnerImage('S2_m3_floorloop.webp'),
        floorLeft: loadRunnerImage('S2_m3_floorL.webp'),
        floorRight: loadRunnerImage('S2_m3_floorR.webp'),
        bridge: loadRunnerImage('S2_m3_bridgeA.webp'),
        brokenBridge: loadRunnerImage('S2_m3_bridgeB.webp'),
        kuroRun: loadRunnerImage('S2_m3_kuro_run_transparent.gif'),
        kuroRunFrames: [
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_00.png'),
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_01.png'),
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_02.png'),
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_03.png'),
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_04.png'),
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_05.png'),
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_06.png'),
            loadRunnerImage('kuro_high_frames_keyed/kuro_high_07.png')
        ],
        kuroFalling: loadRunnerImage('S2_m3_kuro_falling.webp'),
        kuroWet: loadRunnerImage('S2_m3_kuro_wet_shaking.webp'),
        kuroWetShakeFrames: [
            loadRunnerImage('S2_m3_kuro_wet_shake_frame01.webp'),
            loadRunnerImage('S2_m3_kuro_wet_shake_frame02.webp')
        ],
        bokong: loadRunnerImage('S2_m3_bokon1.webp')
    };



    const openingStory = [
        { speaker: '先生', text: '阿黑啊，你到小明家附近的田埂了吧？繪卷有沒有記到小明今天在發什麼牢騷呀？' },
        { speaker: '阿黑', text: '汪……先生，我第一次出任務，剛聽到小朋友在講客語，繪卷突然一亮，字就全變成字磚掉了一地，橋也斷了……我聽不太懂，不知道怎麼排回去。' },
        { speaker: '先生', text: '別急，剛上任都是這樣。我陪你聽，我們把字一個一個排回去。' },
        { speaker: '阿黑', text: '太好了！聲音還留在繪卷裡，我放給你聽！' },
        { speaker: '某聲音', text: '𠊎試著這題數學還難哦' },
        { speaker: '先生', text: '聽出來了，小明在抱怨數學。順序是：「𠊎」➔「試」➔「著」➔「這」➔「題」➔「數」➔「學」➔「還」➔「難」➔「哦」。' },
        { speaker: '字磚變化', text: '字磚排回正確順序，伯公的仙光把斷橋接了起來。' },
        { speaker: '阿黑', text: '呼！過來了！謝謝先生！伯公，小明抱怨數學的事已經印在繪卷上了，其他的我等一下帶回去給你讀！' },
        { speaker: '伯公', text: '好好好，這孩子總是怕數學。繼續吧，看看下一條路上還能幫伯公收集到什麼有趣的對話！' }
    ];
    const storyVoiceAudio = new Audio(`${sfxPath}S2_m3_story_voice.mp3?v=${sfxVersion}`);
    storyVoiceAudio.preload = 'auto';
    duckBgmWhilePlaying(storyVoiceAudio);
    storyVoiceAudio.addEventListener('ended', () => {
        if (storyAudioVisualizer) storyAudioVisualizer.classList.remove('is-playing');
    });

    const starResults = [
        { stars: 5, title: '傳音神犬', note: '最高星級，授予滿分且表現最出色的玩家。', comment: '你的耳朵比雷達還靈敏！繪卷紀錄得一字不漏，伯公讀完開心地哈哈大笑！' },
        { stars: 4, title: '伯公的得力金耳', note: '前 6%～20% 玩家。', comment: '表現得非常出色！伯公戴上老花眼鏡讀得津津有味呢！' },
        { stars: 3, title: '出擊的探聲犬', note: '前 21%～50% 玩家。', comment: '辛苦啦！這卷繪卷成功帶回了大家的聊天內容，伯公看得很開心喔！' },
        { stars: 2, title: '客話蒐集犬', note: '前 51%～80% 玩家。', comment: '哎呀，看來今天剛上任真的很緊張！伯公看著繪卷對你點點頭，阿黑的聽力可能還需要多磨練磨練！' },
        { stars: 1, title: '迷糊的小神犬', note: '後 20% 玩家。', comment: '這次的繪卷好多地方都空白了呢！下次出發前，一起先到自學專區聽聽音檔預習一下吧！' }
    ];

    const resultStageImages = {
        1: 'data/image/kuro_five_stages_v2/stage1_instructor_blank_scroll_no_leash_yellow_scarf.webp',
        2: 'data/image/kuro_five_stages_v2/stage2_wet_embarrassed.webp',
        3: 'data/image/kuro_five_stages_v2/stage3_rice_ridge_scroll.webp',
        4: 'data/image/kuro_five_stages_v2/stage4_bogong_pat.webp',
        5: 'data/image/kuro_five_stages_v2/stage5_bogong_golden_scroll_mouth_handoff.webp'
    };

    function loadRunnerImage(fileName) {
        const image = new Image();
        image.src = `${runnerAssetPath}${fileName}?v=${runnerAssetVersion}`;
        return image;
    }

    function isImageReady(image) {
        return image && image.complete && image.naturalWidth > 0;
    }

    function getScaledRunnerLayer(image, height, trimX = 0) {
        if (!isImageReady(image)) return null;

        const sourceX = trimX;
        const sourceWidth = image.naturalWidth - trimX * 2;
        const cacheKey = `${Math.round(height)}:${trimX}`;

        if (image._runnerLayerCache && image._runnerLayerCache.key === cacheKey) {
            return image._runnerLayerCache;
        }

        const layer = document.createElement('canvas');
        const scaledWidth = sourceWidth * (height / image.naturalHeight);
        layer.height = Math.ceil(height);
        layer.width = Math.ceil(scaledWidth);

        const layerCtx = layer.getContext('2d');
        layerCtx.imageSmoothingEnabled = true;
        layerCtx.imageSmoothingQuality = 'high';
        layerCtx.drawImage(
            image,
            sourceX,
            0,
            sourceWidth,
            image.naturalHeight,
            0,
            0,
            layer.width,
            layer.height
        );

        image._runnerLayerCache = {
            key: cacheKey,
            canvas: layer,
            width: scaledWidth,
            height: height
        };

        return image._runnerLayerCache;
    }

    function drawScrollingImage(image, y, height, scroll, speedScale = 1, trimX = 0) {
        if (!useRunnerImageLayers) return false;

        const layer = getScaledRunnerLayer(image, height, trimX);
        if (!layer) return false;

        const width = layer.width;
        const seamOverlap = 1;
        const offset = -((scroll * speedScale) % width);

        for (let x = offset - width; x < canvasWidth + width; x += width) {
            ctx.drawImage(
                layer.canvas,
                x,
                y,
                width + seamOverlap,
                height
            );
        }

        return true;
    }

    function drawTiledImageRange(image, startX, endX, y, height, anchorX = startX, trimX = 0) {
        if (!useRunnerImageLayers) return false;

        const layer = getScaledRunnerLayer(image, height, trimX);
        if (!layer) return false;

        const width = layer.width;
        const seamOverlap = 1;
        let x = anchorX;

        while (x > startX) {
            x -= width;
        }

        for (; x < endX; x += width) {
            ctx.drawImage(
                layer.canvas,
                x,
                y,
                width + seamOverlap,
                height
            );
        }

        return true;
    }

    function drawImageByHeight(image, x, y, height) {
        if (!isImageReady(image)) return 0;
        const width = image.naturalWidth * (height / image.naturalHeight);
        ctx.drawImage(image, x, y, width, height);
        return width;
    }

    // Helper to extract Hakka character cards excluding punctuation
    function getHakkaCharacters(text) {
        const punctuation = /[\s，。！？、；：""''（）【】《》—～·(),.!?_=\-\+\*\/&%\$#@~`<>\{\}\[\]\\\|]/g;
        return Array.from(text.replace(punctuation, ''));
    }

    // Helper to shuffle array (Fisher-Yates algorithm)
    function shuffleArray(array) {
        const arr = [...array];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    // Helper to build Chinese sentence with punctuation matching Hakka phrasing
    function getChineseSentenceWithPunctuation(q) {
        if (q.chinese_sentence) {
            return q.chinese_sentence;
        }
        const chPunctuationMap = {
            "q_listening_001": "好開心，這次考試我考一百分。",
            "q_listening_002": "太棒了，你這次一定很用功。",
            "q_listening_003": "我覺得這題數學好難喔。",
            "q_listening_004": "這一題我會，我教你。",
            "q_listening_005": "我可以幫忙做什麼？",
            "q_listening_006": "你來幫忙摺衣服。",
            "q_listening_007": "我們學校有客家山歌比賽。",
            "q_listening_008": "今天好熱，我一直流汗。",
            "q_listening_009": "主任今天穿得好漂亮喔！",
            "q_listening_010": "謝謝你借我橡皮擦。"
        };
        
        if (chPunctuationMap[q.question_id]) {
            return chPunctuationMap[q.question_id];
        }
        
        // Fallback dynamic mapping for new custom questions
        const punctuationRegex = /[\s，。！？、；：""''（）【】《》—～·(),.!?_=\-\+\*\/&%\$#@~`<>\{\}\[\]\\\|]/g;
        let hakkaClean = "";
        let punctuationList = [];
        
        for (let i = 0; i < q.hakka_hanji.length; i++) {
            const char = q.hakka_hanji[i];
            if (char.match(punctuationRegex)) {
                punctuationList.push({
                    afterCharIndex: Array.from(hakkaClean).length,
                    punctuation: char
                });
            } else {
                hakkaClean += char;
            }
        }
        
        let result = "";
        let currentChineseLength = 0;
        const totalChineseLength = Array.from(q.correct_sequence.join('')).length;
        const hakkaLength = Array.from(hakkaClean).length;
        
        for (let wIdx = 0; wIdx < q.correct_sequence.length; wIdx++) {
            const word = q.correct_sequence[wIdx];
            result += word;
            currentChineseLength += Array.from(word).length;
            
            const correspondingHakkaIndex = Math.floor(currentChineseLength * (hakkaLength / totalChineseLength));
            
            for (let pIdx = 0; pIdx < punctuationList.length; pIdx++) {
                const p = punctuationList[pIdx];
                if (p.afterCharIndex === correspondingHakkaIndex && !p.added) {
                    result += p.punctuation;
                    p.added = true;
                }
            }
        }
        
        punctuationList.forEach(p => {
            if (!p.added) {
                result += p.punctuation;
            }
        });
        
        return result;
    }

    // Questions bundled by data/quiz/build_offline_bundle.py (<= 8 characters only).
    function loadOfflineQuestions(dialectId) {
        const pick = () => (window.QUIZ_OFFLINE && window.QUIZ_OFFLINE[dialectId]) || [];
        if (window.QUIZ_OFFLINE) return Promise.resolve(pick());
        return new Promise(resolve => {
            const script = document.createElement('script');
            script.src = `data/quiz/questions_offline.js?v=${QUIZ_DATA_VERSION}`;
            script.onload = () => resolve(pick());
            script.onerror = () => {
                console.warn('無法載入離線題庫', script.src);
                resolve([]);
            };
            document.head.appendChild(script);
        });
    }

    // Single-layer parallax: the whole page scroll range maps onto the spare height of the background layer.
    function setupParallax() {
        const bg = document.getElementById('parallax-bg');
        const layer = bg && bg.firstElementChild;
        if (!layer) return;
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let queued = false;

        function update() {
            queued = false;
            if (reduceMotion.matches || getComputedStyle(bg).display === 'none') return;
            const root = document.documentElement;
            const range = Math.max(root.scrollHeight, document.body.scrollHeight) - window.innerHeight;
            const scrolled = window.scrollY || root.scrollTop || document.body.scrollTop || 0;
            const progress = range > 1 ? Math.min(1, Math.max(0, scrolled / range)) : 0.5; // page doesn't scroll: keep centred
            const spare = layer.offsetHeight - window.innerHeight;
            layer.style.setProperty('--parallax-y', `${(0.5 - progress) * spare}px`);
        }
        function queue() {
            if (queued) return;
            queued = true;
            requestAnimationFrame(update);
        }

        document.addEventListener('scroll', queue, { passive: true, capture: true });
        window.addEventListener('resize', queue);
        reduceMotion.addEventListener('change', queue);
        // Pages are switched by toggling .hidden: start each page at its own scroll position.
        const watcher = new MutationObserver(queue);
        ['intro-card', 'results-card'].forEach(id => {
            const el = document.getElementById(id);
            if (el) watcher.observe(el, { attributes: true, attributeFilter: ['class'] });
        });
        queue();
    }

    // 1. Initial Load
    const DIALECT_NAMES = { 1: '四縣腔', 2: '海陸腔', 3: '大埔腔', 4: '饒平腔', 5: '詔安腔', 6: '南四縣腔' };
    const LEVEL_COUNT = 5;          // 每個腔調有 5 個級別的題庫
    const MAX_HAKKA_CHARS = 8;      // 只出 8 個字以內的題目
    const QUESTIONS_PER_GAME = 5;

    // 載入該腔調 5 個級別的題庫，篩選字數、洗牌後取一場遊戲要用的題目
    async function loadSessionQuestions(dialectId) {
        const levels = await Promise.all(Array.from({ length: LEVEL_COUNT }, (_, i) =>
            fetch(`data/quiz/questions_dialect_${dialectId}_level_${i + 1}.json?v=${QUIZ_DATA_VERSION}`)
                .then(res => res.json())
                .catch(err => {
                    console.warn(`無法載入腔調 ${dialectId} 級別 ${i + 1}`, err);
                    return [];
                })
        ));
        let all = levels.flat();
        // Opened from disk (file://) the browser blocks fetch(): use the bundled copy instead.
        if (all.length === 0) all = await loadOfflineQuestions(dialectId);

        let pool = all.filter(q => q.hakka_char_count <= MAX_HAKKA_CHARS);
        if (pool.length === 0) {
            console.warn(`腔調 ${dialectId} 沒有 ${MAX_HAKKA_CHARS} 字元以下的題目，改用全部題目`);
            pool = all;
        }
        return shuffleArray(pool).slice(0, QUESTIONS_PER_GAME);
    }

    function init() {
        setupParallax();
        if (typeof questionsData === 'undefined') {
            console.error('無法載入題庫資料 questionsData');
            alert('遊戲內容加載失敗，請確認 questions_data.js 是否被正確載入。');
            return;
        }
        questions = questionsData;
        setupEventListeners();
        setupCanvasEngine();
        setupStoryScene();

        if (!startAdventureBtn || !introCard) {
            startGame();
            return;
        }

        // Wait for user to click Start Adventure button to start the game
        startAdventureBtn.addEventListener('click', async () => {
            playSfx('click');
            const dialectId = selectedDialectId;
            const originalBtnText = startAdventureBtn.innerHTML;
            startAdventureBtn.disabled = true;
            startAdventureBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 載入題庫中...';

            try {
                questions = await loadSessionQuestions(dialectId);
                const dialectBadge = document.querySelector('.badge-dialect');
                if (dialectBadge) dialectBadge.textContent = DIALECT_NAMES[dialectId];
                if (displayLevel) {
                    displayLevel.classList.remove('hidden');
                    if (questions.length > 0) displayLevel.textContent = questions[0].level + '級';
                }
            } catch (err) {
                console.error('動態載入客語題庫失敗，將載入預設第一課', err);
                questions = questionsData;
            }

            startAdventureBtn.disabled = false;
            startAdventureBtn.innerHTML = originalBtnText;
            introCard.classList.add('hidden');
            startGame();
        });
    }

    function setupStoryScene() {
        if (!storyCard) return;
        if (appHeader) appHeader.classList.remove('hidden');
        renderStoryStep();
        drawStoryScene();
        if (storyNextBtn) {
            storyNextBtn.addEventListener('click', () => {
                playSfx('click');
                storyStepIndex++;
                if (storyStepIndex >= openingStory.length) showIntroCard();
                else renderStoryStep();
            });
        }
        if (storySkipBtn) {
            storySkipBtn.addEventListener('click', () => {
                playSfx('click');
                showIntroCard();
            });
        }
    }

    const STORY_AVATARS = {
        '伯公': { src: 'data/image/S2_m3_bokon1.webp', className: 'avatar-bokong' },
        '阿黑': { src: 'data/image/S2_m3_kuro_sit.webp', className: 'avatar-kuro' },
        '先生': { src: 'data/image/S2_m3_p1.webp', className: 'avatar-guide' }
    };

    function renderStoryStep() {
        const step = openingStory[storyStepIndex] || openingStory[0];
        const isStoryAudioStep = step.speaker === '某聲音';
        const isBridgeStoryStep = step.speaker === '字磚變化';
        stopStoryVoice();
        stopStoryBridgeAnimation();
        if (storySpeaker) storySpeaker.textContent = step.speaker;
        if (storyLine) storyLine.textContent = step.text;
        const activeStoryCharacter = (isStoryAudioStep || isBridgeStoryStep)
            ? null
            : (STORY_AVATARS[step.speaker] ? step.speaker : '先生');
        if (storyCharacterLayer) storyCharacterLayer.classList.toggle('is-empty', !activeStoryCharacter);
        if (storyAvatarImg) {
            storyAvatarImg.hidden = !activeStoryCharacter;
            if (activeStoryCharacter) {
                storyAvatarImg.src = STORY_AVATARS[activeStoryCharacter].src;
                storyAvatarImg.alt = `${activeStoryCharacter}頭像`;
                storyAvatarImg.className = STORY_AVATARS[activeStoryCharacter].className;
            }
        }
        storyStandingCharacters.forEach((character) => {
            character.classList.toggle('is-active', Boolean(activeStoryCharacter) && character.dataset.storyCharacter === activeStoryCharacter);
            character.classList.toggle('is-dimmed', character.dataset.storyCharacter !== activeStoryCharacter);
        });
        if (storyAudioVisualizer) {
            storyAudioVisualizer.classList.toggle('hidden', !isStoryAudioStep);
            storyAudioVisualizer.classList.toggle('is-playing', isStoryAudioStep);
        }
        if (isStoryAudioStep) playStoryVoice();
        if (isBridgeStoryStep && storyBridgeAnimation) {
            storyBridgeAnimation.classList.remove('hidden');
            void storyBridgeAnimation.offsetWidth;
            storyBridgeAnimation.classList.add('is-playing');
        }
        if (storyNextBtn) {
            storyNextBtn.innerHTML = storyStepIndex >= openingStory.length - 1
                ? '進入任務說明'
                : '繼續 <i class="fa-solid fa-arrow-right"></i>';
        }
    }

    // 手機瀏覽器（尤其 iPhone）同一時間只讓一個聲音當主角：先暫停背景音樂再播示範音檔，
    // 播放被擋時畫面上的聲波仍可點一下重播。
    function playStoryVoice() {
        if (!canSetVolume) bgm.pause();
        if (storyAudioVisualizer) storyAudioVisualizer.classList.add('is-playing');
        const p = storyVoiceAudio.play();
        if (p && p.catch) p.catch((err) => {
            console.log('Story voice blocked or failed:', err);
            if (storyAudioVisualizer) storyAudioVisualizer.classList.remove('is-playing');
            ensureBgm();
        });
    }
    if (storyAudioVisualizer) {
        storyAudioVisualizer.addEventListener('click', () => {
            if (storyVoiceAudio.paused) { storyVoiceAudio.currentTime = 0; playStoryVoice(); }
        });
    }

    function showIntroCard() {
        stopStoryVoice();
        stopStoryBridgeAnimation();
        if (storyCard) storyCard.classList.add('hidden');
        if (appHeader) appHeader.classList.add('hidden');
        if (introCard) introCard.classList.remove('hidden');
    }

    function stopStoryVoice() {
        storyVoiceAudio.pause();
        storyVoiceAudio.currentTime = 0;
        if (storyAudioVisualizer) {
            storyAudioVisualizer.classList.remove('is-playing');
            storyAudioVisualizer.classList.add('hidden');
        }
    }

    function stopStoryBridgeAnimation() {
        if (!storyBridgeAnimation) return;
        storyBridgeAnimation.classList.remove('is-playing');
        storyBridgeAnimation.classList.add('hidden');
    }

    function drawStoryScene() {
        if (!storyCanvas) return;
        const storyCtx = storyCanvas.getContext('2d');
        const width = storyCanvas.width;
        const height = storyCanvas.height;
        storyCtx.clearRect(0, 0, width, height);

        if (storyBackgroundImage.complete && storyBackgroundImage.naturalWidth > 0) {
            const scale = Math.max(
                width / storyBackgroundImage.naturalWidth,
                height / storyBackgroundImage.naturalHeight
            );
            const drawWidth = storyBackgroundImage.naturalWidth * scale;
            const drawHeight = storyBackgroundImage.naturalHeight * scale;
            storyCtx.drawImage(
                storyBackgroundImage,
                (width - drawWidth) / 2,
                (height - drawHeight) / 2,
                drawWidth,
                drawHeight
            );
            return;
        }

        // 背景圖還在載入時不畫備用場景，避免重新整理時閃一下舊的 canvas 畫面。
        if (!storyBackgroundFailed) return;

        const wall = storyCtx.createLinearGradient(0, 0, 0, height);
        wall.addColorStop(0, '#fff0c8');
        wall.addColorStop(0.58, '#f8dfb0');
        wall.addColorStop(1, '#efcf97');
        storyCtx.fillStyle = wall;
        storyCtx.fillRect(0, 0, width, height);

        // Soft paper texture dots.
        storyCtx.save();
        storyCtx.globalAlpha = 0.12;
        storyCtx.fillStyle = '#b8874c';
        for (let i = 0; i < 140; i++) {
            const x = (i * 137) % width;
            const y = (i * 251) % height;
            storyCtx.beginPath();
            storyCtx.arc(x, y, 1.2 + (i % 3), 0, Math.PI * 2);
            storyCtx.fill();
        }
        storyCtx.restore();

        // Floor and rug.
        storyCtx.fillStyle = '#efcf98';
        storyCtx.fillRect(0, height * 0.76, width, height * 0.24);
        storyCtx.strokeStyle = 'rgba(156, 105, 50, .18)';
        storyCtx.lineWidth = 3;
        for (let x = -40; x < width; x += 84) {
            storyCtx.beginPath();
            storyCtx.moveTo(x, height * 0.76);
            storyCtx.lineTo(x + 42, height);
            storyCtx.stroke();
        }
        storyCtx.fillStyle = 'rgba(255,255,255,.34)';
        storyCtx.fillRect(width * 0.39, height * 0.78, width * 0.25, height * 0.08);

        // Open door and outdoor path.
        const doorX = width * 0.36;
        const doorY = height * 0.08;
        const doorW = width * 0.28;
        const doorH = height * 0.67;
        storyCtx.fillStyle = '#9b6b3e';
        storyCtx.fillRect(doorX - 18, doorY - 18, doorW + 36, doorH + 36);
        const outside = storyCtx.createLinearGradient(0, doorY, 0, doorY + doorH);
        outside.addColorStop(0, '#aee6ff');
        outside.addColorStop(0.55, '#d9edb5');
        outside.addColorStop(1, '#f6dd9c');
        storyCtx.fillStyle = outside;
        storyCtx.fillRect(doorX, doorY, doorW, doorH);
        storyCtx.fillStyle = 'rgba(116, 172, 121, .65)';
        for (let i = 0; i < 7; i++) {
            storyCtx.beginPath();
            storyCtx.ellipse(doorX + doorW * (0.1 + i * 0.14), doorY + doorH * (0.55 + (i % 2) * .04), 120, 42, 0, 0, Math.PI * 2);
            storyCtx.fill();
        }
        storyCtx.fillStyle = 'rgba(115, 156, 190, .38)';
        storyCtx.beginPath();
        storyCtx.moveTo(doorX, doorY + doorH * .45);
        storyCtx.quadraticCurveTo(doorX + doorW * .25, doorY + doorH * .25, doorX + doorW * .5, doorY + doorH * .42);
        storyCtx.quadraticCurveTo(doorX + doorW * .75, doorY + doorH * .25, doorX + doorW, doorY + doorH * .45);
        storyCtx.lineTo(doorX + doorW, doorY + doorH * .58);
        storyCtx.lineTo(doorX, doorY + doorH * .58);
        storyCtx.fill();
        storyCtx.strokeStyle = 'rgba(151, 104, 52, .35)';
        storyCtx.lineWidth = 8;
        storyCtx.beginPath();
        storyCtx.moveTo(doorX + doorW * .5, doorY + doorH);
        storyCtx.quadraticCurveTo(doorX + doorW * .46, doorY + doorH * .83, doorX + doorW * .5, doorY + doorH * .65);
        storyCtx.stroke();

        // Left shelf, bags, and cabinet.
        storyCtx.fillStyle = '#9c683b';
        storyCtx.fillRect(width * .04, height * .18, width * .23, 18);
        storyCtx.fillRect(width * .08, height * .2, 12, 80);
        storyCtx.fillRect(width * .22, height * .2, 12, 80);
        storyCtx.fillStyle = 'rgba(255,255,255,.45)';
        storyCtx.fillRect(width * .06, height * .58, width * .2, height * .18);
        storyCtx.strokeStyle = '#9c683b';
        storyCtx.lineWidth = 5;
        storyCtx.strokeRect(width * .06, height * .58, width * .2, height * .18);
        storyCtx.fillStyle = '#6b8fa3';
        storyCtx.fillRect(width * .16, height * .27, 44, 190);
        storyCtx.fillStyle = '#fff8e8';
        storyCtx.beginPath();
        storyCtx.roundRect(width * .08, height * .3, 76, 140, 18);
        storyCtx.fill();

        // Right wall props.
        storyCtx.fillStyle = '#c26848';
        storyCtx.fillRect(width * .73, height * .18, 78, 170);
        storyCtx.fillStyle = '#34251d';
        storyCtx.font = '42px "GenSekiGothic2TW", "GenSekiGothic TW", "GenSekiGothic", "GenSeki Gothic", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
        storyCtx.fillText('平', width * .745, height * .24);
        storyCtx.fillText('安', width * .745, height * .31);
        storyCtx.fillText('喜', width * .745, height * .38);
        storyCtx.fillText('樂', width * .745, height * .45);
        storyCtx.fillStyle = '#9c683b';
        storyCtx.fillRect(width * .79, height * .25, width * .17, 18);
        storyCtx.fillStyle = 'rgba(255,255,255,.48)';
        storyCtx.fillRect(width * .78, height * .61, width * .18, height * .12);
        storyCtx.strokeStyle = '#9c683b';
        storyCtx.strokeRect(width * .78, height * .61, width * .18, height * .12);
    }

    // 2. Event Listeners Setup
    function setupEventListeners() {
        // 按鈕：先播音效再執行動作
        const onButtonClick = (button, action, sfxName = 'click') => button.addEventListener('click', () => {
            playSfx(sfxName);
            action();
        });

        // Dialect Buttons Selection
        const dialectButtons = document.querySelectorAll('.dialect-btn');
        dialectButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                dialectButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                selectedDialectId = btn.dataset.value;
                playSfx('click');
            });
        });

        // Audio Controls
        onButtonClick(playAudioBtn, toggleAudio);
        gameAudio.addEventListener('play', onAudioPlay);
        gameAudio.addEventListener('pause', onAudioPause);
        gameAudio.addEventListener('ended', onAudioEnded);

        // Hint / 求助伯公 / 動作按鈕
        onButtonClick(hintBtn, toggleHint);
        onButtonClick(helpBgBtn, askPoKongForHelp);
        onButtonClick(clearBtn, clearSelection);
        onButtonClick(nextBtn, nextQuestion, 'next');
        onButtonClick(restartBtn, startGame);
        submitBtn.addEventListener('click', submitAnswer);

        if (resultBackBtn) {
            onButtonClick(resultBackBtn, () => {
                if (brushStageOverlay) brushStageOverlay.classList.add('hidden');
                resultsCard.classList.add('hidden');
                introCard.classList.remove('hidden');
                if (appHeader) appHeader.classList.add('hidden');
            });
        }

        if (brushStageClose) brushStageClose.addEventListener('click', closeFinishedBrushOverlay);
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !brushStageOverlay?.classList.contains('hidden')) closeFinishedBrushOverlay();
        });
        window.addEventListener('message', handleBrushMessage);

        // Speed Controls
        speedButtons.forEach(btn => {
            onButtonClick(btn, () => {
                speedButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                speedMultiplier = parseFloat(btn.dataset.speed);
                gameAudio.playbackRate = 1.0;   // 題目語音永遠維持 1 倍速
                activeSpeed = questionBaseSpeed * speedMultiplier;
            });
        });

        // 拖到空白處：作答區（接在最後面）與待選區（放回去）。字卡本身的拖放見 createBlockButton。
        [
            { container: answerContainer, toAnswer: true, accepts: (t) => t === answerContainer || t.classList.contains('empty-state') },
            { container: candidatesContainer, toAnswer: false, accepts: (t) => t === candidatesContainer }
        ].forEach(({ container, toAnswer, accepts }) => {
            container.addEventListener('dragover', (e) => {
                if (!isAnswerSubmitted) e.preventDefault();
            });
            container.addEventListener('drop', (e) => {
                if (isAnswerSubmitted) return;
                e.preventDefault();
                const draggedId = getDraggedId(e);
                if (draggedId !== null && accepts(e.target)) moveBlockToEnd(draggedId, toAnswer);
            });
        });

        setupTouchBlockDrag();

        // Tap the runner scene to fast-forward bridge / dash / splash animations
        canvas.addEventListener('pointerdown', () => {
            if (skippableStates.includes(dogState)) {
                fastForward = true;
            }
        });

        // Mobile lobby leaderboard popup (top-right "★ 排行榜"); content mirrors the lobby leaderboard.
        const rankToggle = document.getElementById('lobby-rank-toggle');
        const rankModal = document.getElementById('lobby-rank-modal');
        const rankDialog = document.getElementById('lobby-rank-dialog');
        let rankReturnFocus = null;
        function closeLobbyRank() {
            if (!rankModal || rankModal.classList.contains('hidden')) return;
            rankModal.classList.add('hidden');
            if (rankReturnFocus) rankReturnFocus.focus({ preventScroll: true });
        }
        function openLobbyRank() {
            if (!rankModal) return;
            const board = document.querySelector('.lobby-leaderboard');
            const summary = document.getElementById('lobby-rank-modal-summary');
            const list = document.getElementById('lobby-rank-modal-list');
            if (board && summary && list) {
                summary.innerHTML = board.querySelector('.lobby-rank-summary').innerHTML;
                list.innerHTML = '';
                board.querySelectorAll('ol li').forEach((li) => {
                    const row = li.cloneNode(true);
                    row.querySelector('.lobby-rank-place').classList.replace('lobby-rank-place', 'lobby-rank-modal-place');
                    row.querySelector('.lobby-rank-name').classList.replace('lobby-rank-name', 'lobby-rank-modal-name');
                    list.appendChild(row);
                });
            }
            rankReturnFocus = document.activeElement;
            rankModal.classList.remove('hidden');
            if (rankDialog) rankDialog.focus({ preventScroll: true });
        }
        if (rankToggle) rankToggle.addEventListener('click', () => { playSfx('click'); openLobbyRank(); });
        // Wide-desktop side card: its "排行榜" button opens the same popup.
        const rankLink = document.querySelector('.lobby-rank-link');
        if (rankLink) rankLink.addEventListener('click', () => { playSfx('click'); openLobbyRank(); });
        ['lobby-rank-close', 'lobby-rank-close-bottom'].forEach((id) => {
            const btn = document.getElementById(id);
            if (btn) btn.addEventListener('click', () => { playSfx('click'); closeLobbyRank(); });
        });
        if (rankModal) rankModal.addEventListener('click', (e) => { if (e.target === rankModal) closeLobbyRank(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLobbyRank(); });

        // Keyboard support (Space to play audio, Enter to submit/next)
        document.addEventListener('keydown', (e) => {
            if (e.code === 'Space' && !e.target.matches('button, input, textarea')) {
                e.preventDefault();
                toggleAudio();
            }
            if (e.code === 'Enter' && !submitBtn.disabled && !isAnswerSubmitted) {
                e.preventDefault();
                submitAnswer();
            } else if (e.code === 'Enter' && isAnswerSubmitted && !feedbackPanel.classList.contains('hidden')) {
                e.preventDefault();
                nextQuestion();
            }
        });
    }

    // 3. Start/Restart Game
    function startGame() {
        if (appHeader) appHeader.classList.remove('hidden');
        correctCount = 0;
        totalScore = 0;
        writingScore = 0;
        writingResult = null;
        brushStageStarted = false;
        brushCompleted = false;
        document.body.classList.remove('brush-stage-active');
        questionRecords = [];
        currentQuestionIndex = 0;
        totalElapsedSeconds = 0;
        resultLocked = false;
        resultElapsedMs = 0;
        if (brushStageOverlay) brushStageOverlay.classList.add('hidden');
        if (brushStageClose) brushStageClose.classList.add('hidden');
        if (brushStageFrame) brushStageFrame.removeAttribute('src');
        gameStartTime = new Date();
        
        resultsCard.classList.add('hidden');
        gameCard.classList.remove('hidden');
        if (introCard) introCard.classList.add('hidden');
        if (storyCard) storyCard.classList.add('hidden');
        gameCard.classList.remove('fade-out');
        
        shouldAutoTransition = false;
        flashTimer = 0;
        openingCountdownActive = false;
        openingCountdownStartedAt = 0;
        resetRunnerViewForGameStart();
        
        loadQuestion(currentQuestionIndex);
    }

    // 4. Load Question at Index
    function lockQuestionControlsForOpening(lock) {
        if (playAudioBtn) playAudioBtn.disabled = lock;
        if (helpBgBtn) helpBgBtn.disabled = lock;
        if (submitBtn) submitBtn.disabled = true;
        if (clearBtn) clearBtn.disabled = lock || selectedBlocks.length === 0;
        if (gameCard) gameCard.classList.toggle('opening-countdown', lock);
    }

    function playQuestionAudioOnceReady() {
        if (gameAudio._playListener) {
            gameAudio.removeEventListener('canplay', gameAudio._playListener);
            gameAudio._playListener = null;
        }
        if (gameAudio.paused) {
            if (!canSetVolume) bgm.pause();   // iPhone：先讓背景音樂讓出聲音
            gameAudio.play().catch(e => {
                ensureBgm();
                console.log("Autoplay blocked: user interaction required.", e);
                // 手機瀏覽器擋住自動播放時，讓播放鈕閃動提示「點這裡聽題目」
                if (playAudioBtn && !openingCountdownActive) playAudioBtn.classList.add('needs-tap');
            });
        }
    }

    function startOpeningCountdown() {
        openingCountdownActive = true;
        openingCountdownStartedAt = Date.now();
        dogX = getDogStartX();
        dogY = rs(-100);
        dogState = 'recovering';
        flashTimer = 70;
        lockQuestionControlsForOpening(true);

        setTimeout(() => {
            openingCountdownActive = false;
            dogX = getDogStartX();
            dogY = groundY;
            dogState = 'running';
            flashTimer = 0;
            lockQuestionControlsForOpening(false);
            playQuestionAudioOnceReady();
        }, openingCountdownDuration);
    }

    function loadQuestion(index) {
        if (index >= questions.length) {
            beginBrushStage();
            return;
        }

        const q = questions[index];
        isAnswerSubmitted = false;
        questionScore = QUESTION_SCORE;
        questionAttempts = 0;
        lastUserSequence = [];
        questionStartTime = new Date();
        shouldAutoTransition = false;
        flashTimer = 0;

        const inlineMsg = document.getElementById('inline-feedback-msg');
        if (inlineMsg) {
            inlineMsg.textContent = '';
            inlineMsg.classList.add('hidden');
        }

        if (bokongAssist) bokongAssist.classList.add('hidden');
        pendingBogongHelp = false;

        // Reset Canvas Position
        resetCanvasForQuestion(q);

        // Clear any previous play listener to avoid playing multiple files
        if (gameAudio._playListener) {
            gameAudio.removeEventListener('canplay', gameAudio._playListener);
        }

        // Stop any playing audio
        gameAudio.pause();
        gameAudio.src = q.audio_url;
        gameAudio.load();
        gameAudio.playbackRate = 1.0; // Keep audio at 1x speed

        // Update Text Info
        if (displayLevel) {
            displayLevel.textContent = q.level + '級';
            displayLevel.classList.remove('hidden');
        }
        if (questionCategory) {
            questionCategory.textContent = '';
        }
        questionNumber.textContent = `第 ${index + 1} / ${questions.length} 題`;
        scoreDisplay.textContent = `得分: ${totalScore}`;
        
        // Update Progress Bar
        const progressPercent = ((index + 1) / questions.length) * 100;
        progressBar.style.width = `${progressPercent}%`;

        // Reset Hint to Chinese translation sentence with punctuation
        hintText.textContent = getChineseSentenceWithPunctuation(q);
        hintText.classList.add('hidden');
        hintText.style.color = '';
        hintBtn.classList.remove('is-flipped', 'btn-secondary');
        hintBtn.classList.add('btn-primary');
        hintBtn.setAttribute('aria-pressed', 'false');
        hintBtn.innerHTML = `
            <span class="hint-card-face hint-card-front"><i class="fa-regular fa-lightbulb"></i> 顯示中文翻譯提示</span>
            <span class="hint-card-face hint-card-back">${hintText.textContent}</span>
        `;

        // Enable Po Kong Help skip button
        helpBgBtn.disabled = false;

        // Extract Hakka characters dynamically as block cards (or use pre-defined sequence from JSON)
        const hakkaChars = q.chinese_sentence ? (q.correct_sequence || getHakkaCharacters(q.hakka_hanji)) : getHakkaCharacters(q.hakka_hanji);
        const shuffledHakka = shuffleArray(hakkaChars);

        // Setup Blocks with Unique IDs (to handle identical strings properly)
        selectedBlocks = [];
        remainingBlocks = shuffledHakka.map((text, idx) => ({
            id: idx,
            text: text
        }));

        // Reset Panels
        feedbackPanel.classList.add('hidden');
        feedbackPanel.classList.remove('correct', 'incorrect');
        submitBtn.classList.remove('hidden');
        submitBtn.disabled = true;
        clearBtn.disabled = true;

        renderBlocks();
        
        // Auto play audio when ready. The first question waits for the opening countdown.
        gameAudio._playListener = function() {
            // While advancing, audio starts once Ah-Hei is back at the starting spot.
            if (openingCountdownActive || dogState === 'advancing') return;
            playQuestionAudioOnceReady();
        };
        gameAudio.addEventListener('canplay', gameAudio._playListener);

        if (index === 0) {
            startOpeningCountdown();
        }
    }

    // 5. Render Blocks to UI
    // 一張字卡：placed = 已放在作答區。點一下移動；滑鼠可拖放（HTML5 DnD），觸控拖曳由 setupTouchBlockDrag 處理。
    function createBlockButton(block, placed) {
        const btn = document.createElement('button');
        btn.className = placed ? 'word-block placed' : 'word-block';
        btn.textContent = block.text;
        btn.dataset.id = block.id;

        if (isAnswerSubmitted) {
            btn.style.cursor = 'default';
            if (!placed) btn.style.opacity = '0.5';
            return btn;
        }

        btn.addEventListener('click', () => (placed ? deselectBlock : selectBlock)(block.id));

        const clearMarks = () => btn.classList.remove('drag-over', 'insert-before', 'insert-after');
        const isOtherBlockDragged = () => draggedBlockId !== null && draggedBlockId !== block.id;
        const dropsAfter = (e) => {
            const rect = btn.getBoundingClientRect();
            return e.clientX - rect.left >= rect.width / 2;
        };

        btn.draggable = true;
        btn.addEventListener('dragstart', (e) => {
            draggedBlockId = block.id;
            btn.classList.add('dragging');
            e.dataTransfer.setData('text/plain', String(block.id));
        });
        btn.addEventListener('dragend', () => {
            btn.classList.remove('dragging');
            draggedBlockId = null;
            document.querySelectorAll('.word-block').forEach(el => el.classList.remove('drag-over', 'insert-before', 'insert-after'));
        });
        btn.addEventListener('dragenter', (e) => {
            e.preventDefault();
            if (isOtherBlockDragged()) btn.classList.add('drag-over');
        });
        btn.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (!isOtherBlockDragged()) return;
            const after = dropsAfter(e);
            btn.classList.toggle('insert-after', after);
            btn.classList.toggle('insert-before', !after);
        });
        btn.addEventListener('dragleave', clearMarks);
        btn.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const after = dropsAfter(e);
            clearMarks();
            const draggedId = getDraggedId(e);
            if (draggedId !== null && draggedId !== block.id) handleBlockDrop(draggedId, block.id, after);
        });
        return btn;
    }

    function renderBlocks() {
        answerContainer.innerHTML = '';
        candidatesContainer.innerHTML = '';

        if (selectedBlocks.length === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'empty-state';
            emptyEl.textContent = '從右側挑選字卡，依聽到的順序搭橋';
            answerContainer.appendChild(emptyEl);
        } else {
            selectedBlocks.forEach(block => answerContainer.appendChild(createBlockButton(block, true)));
        }
        remainingBlocks.forEach(block => candidatesContainer.appendChild(createBlockButton(block, false)));

        // Update Action Buttons States
        if (!isAnswerSubmitted) {
            clearBtn.disabled = selectedBlocks.length === 0;
            submitBtn.disabled = selectedBlocks.length === 0;
        }
    }

    // 6. Block Movements
    function selectBlock(id) {
        const index = remainingBlocks.findIndex(b => b.id === id);
        if (index > -1) {
            playSfx('click');
            const block = remainingBlocks[index];
            remainingBlocks.splice(index, 1);
            selectedBlocks.push(block);
            renderBlocks();
        }
    }

    // 手機／平板（觸控、手寫筆）沒有 HTML5 拖放，改用 Pointer Events 自己做：
    // 手指在字卡上移動超過一小段距離才算拖曳（單純點一下仍是選取），拖曳時有一張跟著手指的字卡，
    // 放開時依手指位置決定插入哪張字卡之前／之後，或放到作答區／待選區。滑鼠仍用原本的 HTML5 拖放。
    function setupTouchBlockDrag() {
        const DRAG_THRESHOLD = 8;
        let drag = null;   // { id, btn, pointerId, startX, startY, ghost, moved }

        function clearMarks() {
            document.querySelectorAll('.word-block').forEach(el => el.classList.remove('drag-over', 'insert-before', 'insert-after'));
            answerContainer.classList.remove('touch-drop-target');
            candidatesContainer.classList.remove('touch-drop-target');
        }

        function targetAt(x, y) {
            const el = document.elementFromPoint(x, y);
            if (!el) return null;
            const block = el.closest('.word-block');
            if (block && block.dataset.id !== undefined && Number(block.dataset.id) !== drag.id) {
                const rect = block.getBoundingClientRect();
                return { type: 'block', el: block, id: Number(block.dataset.id), after: x >= rect.left + rect.width / 2 };
            }
            if (answerContainer.contains(el)) return { type: 'answer', el: answerContainer };
            if (candidatesContainer.contains(el)) return { type: 'candidates', el: candidatesContainer };
            return null;
        }

        function endDrag(commit, x, y) {
            if (!drag) return;
            const d = drag;
            drag = null;
            if (d.ghost) d.ghost.remove();
            d.btn.classList.remove('dragging');
            try { d.btn.releasePointerCapture(d.pointerId); } catch (err) { /* 已釋放 */ }
            let target = null;
            if (commit && d.moved) {
                drag = d;   // targetAt 需要 drag.id
                target = targetAt(x, y);
                drag = null;
            }
            clearMarks();
            draggedBlockId = null;
            if (d.moved) {
                // 拖曳後瀏覽器可能補送一個 click，會被誤判成「點選字卡」，所以短時間內擋掉
                const blockClick = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
                document.addEventListener('click', blockClick, true);
                setTimeout(() => document.removeEventListener('click', blockClick, true), 350);
            }
            if (!target || isAnswerSubmitted) return;
            if (target.type === 'block') {
                handleBlockDrop(d.id, target.id, target.after);
            } else {
                moveBlockToEnd(d.id, target.type === 'answer');
            }
        }

        function onPointerDown(e) {
            if (e.pointerType === 'mouse' || isAnswerSubmitted || drag) return;
            const btn = e.target.closest('.word-block');
            if (!btn || btn.dataset.id === undefined) return;
            btn.draggable = false;   // 避免 iOS 長按啟動原生拖放，與這裡的自訂拖曳打架
            drag = { id: Number(btn.dataset.id), btn, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, ghost: null, moved: false };
            try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 部分瀏覽器不支援 */ }
        }

        function onPointerMove(e) {
            if (!drag || e.pointerId !== drag.pointerId) return;
            if (!drag.moved) {
                if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD) return;
                drag.moved = true;
                draggedBlockId = drag.id;
                const rect = drag.btn.getBoundingClientRect();
                const ghost = drag.btn.cloneNode(true);
                ghost.classList.add('touch-drag-ghost');
                ghost.style.width = rect.width + 'px';
                ghost.style.height = rect.height + 'px';
                document.body.appendChild(ghost);
                drag.ghost = ghost;
                drag.offsetX = drag.startX - rect.left;
                drag.offsetY = drag.startY - rect.top;
                drag.btn.classList.add('dragging');
            }
            e.preventDefault();
            drag.ghost.style.left = (e.clientX - drag.offsetX) + 'px';
            drag.ghost.style.top = (e.clientY - drag.offsetY) + 'px';
            clearMarks();
            const t = targetAt(e.clientX, e.clientY);
            if (!t) return;
            if (t.type === 'block') t.el.classList.add('drag-over', t.after ? 'insert-after' : 'insert-before');
            else t.el.classList.add('touch-drop-target');
        }

        function onPointerUp(e) {
            if (!drag || e.pointerId !== drag.pointerId) return;
            endDrag(true, e.clientX, e.clientY);
        }
        function onPointerCancel(e) {
            if (!drag || e.pointerId !== drag.pointerId) return;
            endDrag(false);
        }

        [answerContainer, candidatesContainer].forEach(container => {
            container.addEventListener('pointerdown', onPointerDown);
            container.addEventListener('pointermove', onPointerMove);
            container.addEventListener('pointerup', onPointerUp);
            container.addEventListener('pointercancel', onPointerCancel);
        });
    }

    // 從拖放事件取得被拖的字卡 id（dataTransfer 取不到時退回 draggedBlockId）；沒有則回傳 null
    function getDraggedId(e) {
        const text = e.dataTransfer.getData('text/plain');
        const id = text ? parseInt(text, 10) : draggedBlockId;
        return id === null || isNaN(id) ? null : id;
    }

    // 把字卡搬到「作答區」或「待選區」的最後面
    function moveBlockToEnd(id, toAnswer) {
        const from = toAnswer ? remainingBlocks : selectedBlocks;
        const to = toAnswer ? selectedBlocks : remainingBlocks;
        const index = from.findIndex(b => b.id === id);
        if (index === -1) return;
        to.push(...from.splice(index, 1));
        renderBlocks();
    }

    // 把字卡插到另一張字卡的前面或後面（兩個區域之間、區域內重排都可以）
    function handleBlockDrop(draggedId, targetId, dropAfter = false) {
        if (isAnswerSubmitted) return;
        const listOf = (id) => [selectedBlocks, remainingBlocks].find(list => list.some(b => b.id === id));
        const fromList = listOf(draggedId);
        const toList = listOf(targetId);
        if (!fromList || !toList) return;

        const [block] = fromList.splice(fromList.findIndex(b => b.id === draggedId), 1);
        toList.splice(toList.findIndex(b => b.id === targetId) + (dropAfter ? 1 : 0), 0, block);
        renderBlocks();
    }

    function deselectBlock(id) {
        const index = selectedBlocks.findIndex(b => b.id === id);
        if (index > -1) {
            playSfx('click');
            const block = selectedBlocks[index];
            selectedBlocks.splice(index, 1);
            remainingBlocks.push(block);
            renderBlocks();
        }
    }

    function clearSelection() {
        if (isAnswerSubmitted) return;
        remainingBlocks = [...remainingBlocks, ...selectedBlocks].sort((a, b) => a.id - b.id);
        selectedBlocks = [];
        renderBlocks();
    }

    // 7. Toggle Hint
    function toggleHint() {
        const isOpen = hintBtn.classList.toggle('is-flipped');
        hintBtn.setAttribute('aria-pressed', isOpen ? 'true' : 'false');
        hintText.classList.add('hidden');
        hintText.style.color = '';
        hintBtn.classList.toggle('btn-secondary', isOpen);
        hintBtn.classList.toggle('btn-primary', !isOpen);
    }

    // 8. Submit & Evaluate Answer
    // 作答（或求助）後：停掉題目語音、鎖住求助／搭建／重排按鈕
    function lockAnswerControls() {
        isAnswerSubmitted = true;
        gameAudio.pause();
        helpBgBtn.disabled = true;
        submitBtn.classList.add('hidden');
        clearBtn.disabled = true;
    }

    function submitAnswer() {
        if (isAnswerSubmitted || selectedBlocks.length === 0 || dogState === 'advancing') return;
        lockAnswerControls();

        const q = questions[currentQuestionIndex];
        
        // Calculate time spent on this question
        const now = new Date();
        const timeSpent = Math.round((now - questionStartTime) / 1000);
        totalElapsedSeconds += timeSpent;

        // Build User Sequence
        const userSequenceText = selectedBlocks.map(b => b.text);
        lastUserSequence = [...userSequenceText];
        
        // Evaluate against Hakka characters
        const currentCorrectHakkaSequence = getCorrectSequence(q);
        const isCorrect = checkSequenceMatch(userSequenceText, currentCorrectHakkaSequence);

        if (isCorrect) {
            playSfx('pass');   // 答對：發光的便橋鋪出來
            correctCount++;
            totalScore += questionScore;
            recordQuestionOutcome('correct', questionScore);
            scoreDisplay.textContent = `得分: ${totalScore}`;
            
            shouldAutoTransition = true;
            startBridgeBuild('wood');
        } else {
            playSfx('wrong');
            // Deduct score for wrong attempt
            questionAttempts++;
            questionScore = Math.max(0, questionScore - WRONG_PENALTY);
            
            // The break point depends on where the cliff ends up, so it is computed once the cliff has arrived.
            pendingWrongCharCount = selectedBlocks.length;
            startBridgeBuild('broken');
        }
    }

    function getCorrectSequence(q) {
        return q.chinese_sentence ? (q.correct_sequence || getHakkaCharacters(q.hakka_hanji)) : getHakkaCharacters(q.hakka_hanji);
    }

    function computeWrongBreakX() {
        const q = questions[currentQuestionIndex];
        const totalChars = (q ? getCorrectSequence(q).length : 0) || 1;

        if (pendingWrongCharCount < totalChars) {
            // If they didn't place all blocks, they fall off the end of their blocks
            return cliffX + (pendingWrongCharCount / totalChars) * getCliffWidth();
        }
        // If they placed all blocks but wrong order, fall from the broken bridge edge.
        const bridgeSourceWidth = isImageReady(runnerAssets.bridge) ? runnerAssets.bridge.naturalWidth : 805;
        const brokenBridgeSourceWidth = isImageReady(runnerAssets.brokenBridge) ? runnerAssets.brokenBridge.naturalWidth : bridgeSourceWidth / 2;
        return getBridgeDrawX() + getBridgeDrawWidth() * (brokenBridgeSourceWidth / bridgeSourceWidth);
    }

    // Rush the cliff into place (if answered early), reveal the bridge, then dash across.
    function startBridgeBuild(kind) {
        const q = questions[currentQuestionIndex];
        bridgeKind = kind;
        if (kind === 'golden') {
            playSfx('help');
            startBogongSpell();
        }
        bridgeChars = kind === 'golden' && q ? [...getCorrectSequence(q)] : [];
        bridgeBuildProgress = 0;
        bridgeAlpha = 0.8;
        buildFrame = 0;
        buildDuration = kind === 'golden' ? Math.max(18, bridgeChars.length * 6) : 18;
        buildHold = kind === 'golden' ? 8 : 4;          // 金橋鋪好就順勢衝過去，不要停頓
        wrongBreakX = null;
        flashTimer = 0;
        dogState = 'building';
    }

    let inlineFeedbackTimeout = null;

    function showInlineFeedback(text, color) {
        const inlineMsg = document.getElementById('inline-feedback-msg');
        if (!inlineMsg) return;

        inlineMsg.textContent = text;
        inlineMsg.style.color = color;
        inlineMsg.classList.remove('hidden');
        
        // Clear any existing timeout
        if (inlineFeedbackTimeout) {
            clearTimeout(inlineFeedbackTimeout);
        }
        
        // Hide after 2 seconds for normal wrong answers
        if (text.includes("答錯了")) {
            inlineFeedbackTimeout = setTimeout(() => {
                inlineMsg.classList.add('hidden');
            }, 2000);
        }
    }

    // Skip Mechanism (求助伯公)
    function askPoKongForHelp() {
        if (isAnswerSubmitted || dogState === 'advancing') return;
        lockAnswerControls();

        // This question score is 0
        questionScore = 0;
        lastUserSequence = selectedBlocks.map(b => b.text);
        recordQuestionOutcome('manual-help', 0);
        shouldAutoTransition = true;

        // 阿黑還沒跑到斷崖邊：照常跑到岸邊，伯公才現身施法、鋪橋（在 updateGamePhysics 的 running 段觸發）
        if (dogState === 'running' && !hasCliffAppeared) {
            pendingBogongHelp = true;
            return;
        }
        summonBogongBridge();
    }

    // 伯公現身，把正確答案鋪成金橋
    function summonBogongBridge() {
        pendingBogongHelp = false;
        if (bokongAssist) bokongAssist.classList.remove('hidden');
        startBridgeBuild('golden');
    }

    // Correct / help: keep running forward while the old cliff scrolls away and the next question loads.
    function startAdvance() {
        const keptCliffX = cliffX;
        const keptKind = bridgeKind;
        const keptChars = bridgeChars;

        currentQuestionIndex++;
        loadQuestion(currentQuestionIndex);
        if (currentQuestionIndex >= questions.length) return;

        nextCliffStartX = cliffX;
        cliffX = keptCliffX;
        hasCliffAppeared = true;
        bridgeKind = keptKind;
        bridgeChars = keptChars;
        bridgeBuildProgress = 1;
        dogState = 'advancing';
    }

    function recordQuestionOutcome(status, earnedScore) {
        const q = questions[currentQuestionIndex];
        if (!q || questionRecords[currentQuestionIndex]) return;
        const correctSequence = getCorrectSequence(q);
        questionRecords[currentQuestionIndex] = {
            index: currentQuestionIndex + 1,
            hakka: q.hakka_hanji || correctSequence.join(''),
            translation: getChineseSentenceWithPunctuation(q),
            audioUrl: q.audio_url,
            userSequence: [...lastUserSequence],
            correctSequence: [...correctSequence],
            score: earnedScore,
            wrongCount: questionAttempts,
            status
        };
    }

    function getStarResult(score, maxScore = 100) {
        const percent = maxScore > 0 ? (score / maxScore) * 100 : 0;
        if (percent >= 100) return starResults[0];
        if (percent >= 80) return starResults[1];
        if (percent >= 60) return starResults[2];
        if (percent >= 40) return starResults[3];
        return starResults[4];
    }

    // Check if arrays are equal
    function checkSequenceMatch(arr1, arr2) {
        return arr1.length === arr2.length && arr1.every((item, i) => item === arr2[i]);
    }

    // 9. Next Question
    function nextQuestion() {
        // Start transition out (camera pans fast, dog runs off right)
        dogState = 'transition_out';
        feedbackPanel.classList.add('hidden');
    }

    function formatScore(value) {
        return Number(value || 0).toFixed(2);
    }

    // Mock leaderboard for the results page.
    // Replace with the real ranking service later; scores are display strings.
    const leaderboardTop = [
        { rank: 1, name: '林O恩', score: '100.00', time: '00:00:05.00' },
        { rank: 2, name: '張O彤', score: '100.00', time: '00:00:09.00' },
        { rank: 3, name: '陳O宇', score: '100.00', time: '00:00:10.00' },
        { rank: 4, name: '李O澄', score: '100.00', time: '00:00:11.00' },
        { rank: 5, name: '黃O妍', score: '100.00', time: '00:00:12.00' },
        { rank: 6, name: '劉O安', score: '90', time: '00:00:08.00' },
        { rank: 7, name: '曾O晴', score: '90', time: '00:00:11.00' },
        { rank: 8, name: '羅O庭', score: '80', time: '00:00:07.00' },
        { rank: 9, name: '鍾O睿', score: '80', time: '00:00:10.00' },
        { rank: 10, name: '彭O萱', score: '70', time: '00:00:09.00' }
    ];
    const leaderboardStats = { myRank: 16, participants: 54, plays: 121 };

    function beginBrushStage() {
        if (brushStageStarted || !brushStageOverlay || !brushStageFrame) return;
        brushStageStarted = true;
        // Keep the runner scene alive (blurred by the overlay); only the question UI is hidden by CSS.
        dogState = 'brush_run';
        hasCliffAppeared = false;
        cliffX = canvasWidth * 20;
        bridgeKind = null;
        fastForward = false;
        dogX = getDogEntryX();
        dogY = groundY;
        shouldAutoTransition = false;
        document.body.classList.add('brush-stage-active');
        if (appHeader) appHeader.classList.add('hidden');
        if (bokongAssist) bokongAssist.classList.add('hidden');
        if (brushStageClose) brushStageClose.classList.add('hidden');
        if (brushStageTitle) brushStageTitle.textContent = '毛筆書寫';
        if (brushStageSubtitle) brushStageSubtitle.textContent = '寫出句子缺的客字後結算總成績';
        brushStageFrame.src = `brush-prototype/index.html?embedded=1&dialect=${encodeURIComponent(selectedDialectId)}&skip=${encodeURIComponent(JSON.stringify(questions.map(q => q.hakka_hanji)))}&session=${Date.now()}`;
        brushStageFrame.addEventListener('load', () => brushStageFrame.focus({ preventScroll: true }), { once: true });
        brushStageOverlay.classList.remove('hidden');
    }

    let brushFadeTimer = null;
    // Fade the brush overlay out (and in again when reopened) instead of cutting.
    function hideBrushOverlay() {
        if (!brushStageOverlay || brushStageOverlay.classList.contains('hidden')) return;
        brushStageOverlay.classList.add('is-leaving');
        clearTimeout(brushFadeTimer);
        brushFadeTimer = setTimeout(() => {
            brushStageOverlay.classList.add('hidden');
            brushStageOverlay.classList.remove('is-leaving');
        }, 520);
    }
    function showBrushOverlay() {
        clearTimeout(brushFadeTimer);
        brushStageOverlay.classList.remove('is-leaving', 'hidden');
    }

    function sendBrushSessionSummary(show = false) {
        if (!brushStageFrame?.contentWindow || !writingResult) return;
        brushStageFrame.contentWindow.postMessage({
            type: 'brush-session-summary',
            show,
            quizScore: Number((totalScore - writingScore).toFixed(2)),
            writingScore,
            totalScore: Number(totalScore.toFixed(2)),
            totalElapsedMs: resultElapsedMs,
            totalElapsedText: formatResultTime(resultElapsedMs)
        }, messageTargetOrigin);
    }

    function openBrushResult() {
        if (!brushCompleted || !brushStageOverlay) return;
        showBrushOverlay();
        brushStageFrame.focus({ preventScroll: true });
        sendBrushSessionSummary(true);
    }

    // 關閉毛筆視窗（按鈕、Esc 或毛筆頁要求）：毛筆寫完後才能關，關掉後焦點回到「查看／分享我的繪卷」
    function closeFinishedBrushOverlay() {
        if (!brushCompleted) return;
        hideBrushOverlay();
        document.getElementById('open-scroll-share-btn')?.focus({ preventScroll: true });
    }

    function handleBrushMessage(event) {
        if (!isSameOriginMessage(event.origin) || !brushStageFrame || event.source !== brushStageFrame.contentWindow) return;
        if (event.data?.type === 'brush-close-request') {
            closeFinishedBrushOverlay();
            return;
        }
        if (event.data?.type !== 'brush-complete') return;
        if (brushCompleted) return;
        brushCompleted = true;
        writingScore = Math.max(0, Math.min(BRUSH_MAX_SCORE, Number(Number(event.data.score || 0).toFixed(2))));
        writingResult = event.data;
        totalScore = Number((totalScore + writingScore).toFixed(2));
        hideBrushOverlay();
        if (brushStageClose) brushStageClose.classList.remove('hidden');
        if (brushStageTitle) brushStageTitle.textContent = '我的客字繪卷';
        if (brushStageSubtitle) brushStageSubtitle.textContent = '可下載或分享這次的毛筆作品';
        showResults();
        // Crossfade: the results card's own fadeIn runs while the brush panel fades out.
        sendBrushSessionSummary();
    }

    function formatResultTime(totalMs) {
        const safeMs = Math.max(0, Math.floor(totalMs || 0));
        const minutes = Math.floor(safeMs / 60000).toString().padStart(2, '0');
        const seconds = Math.floor((safeMs % 60000) / 1000).toString().padStart(2, '0');
        const centiseconds = Math.floor((safeMs % 1000) / 10).toString().padStart(2, '0');
        return `00:${minutes}:${seconds}.${centiseconds}`;
    }

    // 結果頁成績下方的「我的繪卷」：手寫字、紀念章名、改善提示與分享鈕
    function renderScrollBlock() {
        const block = document.getElementById('result-scroll-block');
        if (!block) return;
        block.classList.toggle('hidden', !writingResult);
        if (!writingResult) return;
        const { reviewImage, stampName, tips } = writingResult;
        const image = document.getElementById('result-scroll-image');
        image.hidden = !reviewImage;
        if (reviewImage) image.src = reviewImage;
        document.getElementById('result-scroll-stamp').textContent = stampName || '';
        document.getElementById('result-scroll-tips-title').hidden = !tips?.improve;
        document.getElementById('result-scroll-tips').replaceChildren(
            ...(tips?.items || []).map(text => Object.assign(document.createElement('li'), { textContent: text })));
    }
    document.getElementById('open-scroll-share-btn')?.addEventListener('click', openBrushResult);

    // 首頁「預習生字」：筆順動畫與例句（brush-prototype/words.html）
    const wordPreview = document.getElementById('word-preview-overlay');
    const wordPreviewFrame = document.getElementById('word-preview-frame');
    function closeWordPreview() {
        if (!wordPreview || wordPreview.classList.contains('hidden')) return;
        wordPreview.classList.add('hidden');
        wordPreviewFrame.removeAttribute('src');
        setBgmDucked(false);
        document.getElementById('word-preview-btn')?.focus({ preventScroll: true });
    }
    document.getElementById('word-preview-btn')?.addEventListener('click', () => {
        wordPreviewFrame.src = `brush-prototype/words.html?embedded=1&dialect=${encodeURIComponent(selectedDialectId)}`;
        wordPreview.classList.remove('hidden');
        document.getElementById('word-preview-close').focus({ preventScroll: true });
    });
    document.getElementById('word-preview-close')?.addEventListener('click', closeWordPreview);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeWordPreview(); });
    window.addEventListener('message', event => {
        if (!isSameOriginMessage(event.origin) || !wordPreviewFrame || event.source !== wordPreviewFrame.contentWindow) return;
        if (event.data?.type === 'preview-close-request') closeWordPreview();
        else if (event.data?.type === 'preview-audio') setBgmDucked(!!event.data.playing);
    });

    // 10. Show Results
    // 結果頁「題目回顧」的播放／暫停鈕：點一下播放這題音檔，再點暫停
    function createReviewAudioButton(audioUrl, idx) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'review-play-btn review-audio-icon-btn';
        let audio = null;
        const render = (playing) => {
            btn.classList.toggle('is-playing', playing);
            btn.innerHTML = playing
                ? '<i class="fa-solid fa-pause" aria-hidden="true"></i><span class="sr-only">暫停音檔</span>'
                : '<i class="fa-solid fa-play" aria-hidden="true"></i><span class="sr-only">播放音檔</span>';
            btn.setAttribute('aria-label', `${playing ? '暫停' : '播放'}第 ${idx + 1} 題音檔`);
        };
        render(false);
        btn.addEventListener('click', (event) => {
            event.preventDefault();
            if (!audio) {
                audio = new Audio(audioUrl);
                audio.addEventListener('ended', () => render(false));
                audio.addEventListener('pause', () => { if (!audio.ended) render(false); });
            }
            if (audio.paused) audio.play().then(() => render(true)).catch(err => console.error('播放音檔失敗:', err));
            else audio.pause();
        });
        return btn;
    }

    // 結果頁「題目回顧」的一題：作答紀錄、得分、狀態標籤與音檔按鈕
    function createReviewItem(q, idx) {
        const correctSequence = getCorrectSequence(q);
        const record = questionRecords[idx] || {
            index: idx + 1,
            hakka: q.hakka_hanji || correctSequence.join(''),
            translation: getChineseSentenceWithPunctuation(q),
            audioUrl: q.audio_url,
            userSequence: [],
            correctSequence,
            score: 0,
            wrongCount: 0,
            status: 'unanswered'
        };
        // 沒答對的題目（含錯滿次數由伯公自動協助、手動求助伯公）一律顯示「未通關」，不另外標示求助；
        // 手動求助的卡片只是標籤改用黃色（helped），錯滿次數的用紅色（failed）
        const isFailedByAttempts = record.wrongCount >= MAX_WRONG_ATTEMPTS && record.score <= 0;
        const isHelped = record.status === 'manual-help';
        const isPassed = !isFailedByAttempts && record.status === 'correct';

        let statusClass = 'status-pass';
        let statusText = '✓ 已通關';
        if (isFailedByAttempts || (!isPassed && record.status !== 'unanswered')) {
            statusClass = 'status-fail';
            statusText = '✘ 未通關';
        } else if (record.wrongCount > 0) {
            statusClass = 'status-wrong';
            statusText = `錯 ${record.wrongCount} 次`;
        }
        const resultClass = isHelped ? 'helped' : isPassed ? 'passed' : 'failed';

        const item = document.createElement('article');
        item.className = `review-item sentence-review-item simple-review-item ${resultClass}`;
        item.innerHTML = `
            <div class="review-card-head">
                <h4>第 ${idx + 1} 題</h4>
                <div class="review-badges">
                    <span>得分：${record.score} 分</span>
                    <em class="${statusClass}">${statusText}</em>
                </div>
            </div>
            <div class="review-sentence-body">
                <p class="review-hakka-line">${record.hakka}</p>
                <p class="review-translation-line">${record.translation}</p>
            </div>`;
        item.appendChild(createReviewAudioButton(record.audioUrl, idx));
        return item;
    }

    function showResults() {
        if (!resultLocked) {
            playSfx('finish');
            resultElapsedMs = gameStartTime ? Math.max(0, Date.now() - gameStartTime.getTime()) : 0;
            resultLocked = true;
        }
        dogState = 'idle';
        shouldAutoTransition = false;
        document.body.classList.remove('brush-stage-active');
        if (appHeader) appHeader.classList.add('hidden');
        gameCard.classList.add('hidden');
        resultsCard.classList.remove('hidden');
        if (bokongAssist) bokongAssist.classList.add('hidden');

        const elapsedMs = resultElapsedMs;
        totalElapsedSeconds = Math.round(elapsedMs / 1000);
        const elapsedText = formatResultTime(elapsedMs);
        const maxScore = 100;
        const completedText = `排字 ${questions.length} / ${questions.length} 題．毛筆已完成`;
        const star = getStarResult(totalScore, maxScore);

        resultScore.textContent = `${formatScore(totalScore)} / ${formatScore(maxScore)}`;
        resultAccuracy.textContent = completedText;
        resultTime.textContent = elapsedText;
        if (resultRank) resultRank.textContent = `第${leaderboardStats.myRank}名`;

        if (resultSummary) {
            const quizScore = Number((totalScore - writingScore).toFixed(2));
            resultSummary.innerHTML = `排字 ${formatScore(quizScore)} / ${QUESTION_SCORE * QUESTIONS_PER_GAME}．毛筆 ${formatScore(writingScore)} / ${BRUSH_MAX_SCORE}<br><strong>${star.title}</strong>`;
        }
        if (resultStageImage) {
            resultStageImage.src = resultStageImages[star.stars];
            resultStageImage.alt = `${star.stars} 星「${star.title}」通關圖片`;
        }

        if (rankingSection) {
            rankingSection.innerHTML = `
                <h2 id="result-ranking-title" tabindex="-1">排行榜</h2>
                <div class="result-rank-head"><span>排名</span><span>學員</span><span>分數</span><span>計時</span></div>
                <ol class="result-rank-list">
                    ${leaderboardTop.map(row => {
                        const medal = ['rank-first', 'rank-second', 'rank-third'][row.rank - 1] || '';
                        const place = row.rank <= 3
                            ? `<span class="result-rank-place"><img src="data/ui/icon_rank${row.rank}.png" alt="第 ${row.rank} 名${['金', '銀', '銅'][row.rank - 1]}牌"><span class="sr-only">第 ${row.rank} 名</span></span>`
                            : `<span class="result-rank-place"><b>${row.rank}</b></span>`;
                        return `<li${medal ? ` class="${medal}"` : ''}>${place}<span>${row.name}</span><b>${row.score}</b><time>${row.time}</time></li>`;
                    }).join('')}
                    <li class="result-rank-ellipsis" aria-hidden="true"><span>·</span><span>·</span><span>·</span></li>
                    <li class="mine"><span class="result-rank-place"><b>${leaderboardStats.myRank}</b></span><span>你</span><b>${formatScore(totalScore)}</b><time>${elapsedText}</time></li>
                </ol>
                <p class="rank-foot">目前共 <b>${leaderboardStats.participants}</b> 人參加，共玩 <b>${leaderboardStats.plays}</b> 次</p>
                <aside class="result-ranking-note">
                    <b>注意事項</b>
                    <ol>
                        <li>同分且作答時間相同時，依活動參加先後進行排序。</li>
                        <li>本遊戲獎項僅頒發第 1–6 名；第 7–10 名請再接再厲！</li>
                    </ol>
                </aside>`;
        }
        renderScrollBlock();

        const reviewList = document.getElementById('review-list');
        reviewList.innerHTML = '';
        questions.forEach((q, idx) => reviewList.appendChild(createReviewItem(q, idx)));
        document.querySelector('.result-summary-card')?.focus({ preventScroll: true });
    }

    // Audio Event Handlers
    function toggleAudio() {
        if (openingCountdownActive) return;
        if (gameAudio.paused) {
            if (!canSetVolume) bgm.pause();
            gameAudio.play().catch(e => {
                ensureBgm();
                console.error("播放音檔失敗:", e);
            });
        } else {
            gameAudio.pause();
        }
    }

    function onAudioPlay() {
        if (unlockingAudio) return;
        playAudioBtn.classList.remove('needs-tap');
        playAudioBtn.classList.add('playing');
        playAudioBtn.querySelector('.play-icon').classList.add('hidden');
        playAudioBtn.querySelector('.pause-icon').classList.remove('hidden');
        soundwave.classList.remove('hidden');
    }

    function onAudioPause() {
        if (unlockingAudio) return;
        playAudioBtn.classList.remove('playing');
        playAudioBtn.querySelector('.play-icon').classList.remove('hidden');
        playAudioBtn.querySelector('.pause-icon').classList.add('hidden');
    }

    function onAudioEnded() {
        onAudioPause();
    }

    // ---------------------------------------------------------
    // 2D Canvas Engine Support Functions
    // ---------------------------------------------------------
    function setupCanvasEngine() {
        resizeRunnerCanvasForDisplay();

        // Start animation frame loop
        if (animationFrameId) {
            cancelAnimationFrame(animationFrameId);
        }
        
        function loop() {
            resizeRunnerCanvasForDisplay();
            const steps = fastForward ? fastForwardSteps : 1;
            for (let i = 0; i < steps; i++) {
                updateGamePhysics();
            }
            drawGameGraphics();
            animationFrameId = requestAnimationFrame(loop);
        }
        
        loop();
    }

    function getQuestionCliffStartX(index = currentQuestionIndex) {
        const roadStarts = [rs(1040), rs(1140), rs(1260), rs(1100), rs(1320)];
        return roadStarts[index % roadStarts.length];
    }

    function resetRunnerViewForGameStart() {
        scrollX = 0;
        skyScrollX = 0;
        mountainScrollX = 0;
        forestScrollX = 0;
        dogX = getDogStartX();
        dogY = groundY;
        dogState = 'running';
        hasCliffAppeared = false;
        cliffX = getQuestionCliffStartX(0);
        wrongBreakX = null;
        bridgeKind = null;
        bridgeAlpha = 0.0;
        splashParticles = [];
        sparkles = [];
        speedLines = [];
        flashTimer = 0;
        fastForward = false;
        isWetRecovery = false;
        helpAfterRecovery = false;
    }

    function resetCanvasForQuestion(q) {
        hasCliffAppeared = false;
        cliffX = getQuestionCliffStartX(currentQuestionIndex); // Variable road length per question.
        if (dogState !== 'transition_in') {
            dogState = 'running';
        }
        bridgeKind = null;
        bridgeAlpha = 0.0;
        splashParticles = [];
        sparkles = [];
        wrongBreakX = null;
        isWetRecovery = false;
        helpAfterRecovery = false;
        
        // Keep runner speed steady; each question can have a different road length.
        questionBaseSpeed = rs(2.2);
        activeSpeed = questionBaseSpeed * speedMultiplier;
    }

    function updateGamePhysics() {
        if (isGamePaused) return;
        
        dogFrame++;
        
        // Decrement flash timer
        if (flashTimer > 0) {
            flashTimer--;
        }

        updateBogongSpell();
        
        // Update transparent bridge alpha pulsations
        if (bridgeKind === 'golden') {
            bridgeAlpha = 0.6 + Math.sin(dogFrame * 0.15) * 0.2;
        }
        
        // Handle physical movement based on dogState
        if (openingCountdownActive && dogState === 'running') {
            dogX += (getDogStartX() - dogX) * 0.1;
            dogY = groundY;
        }
        else if (dogState === 'running') {
            // Move cliff closer and scroll background layers ONLY before cliff appears
            if (!hasCliffAppeared) {
                const cliffTargetX = getCliffTargetX();
                const distanceToTarget = Math.max(0, cliffX - cliffTargetX);
                const approachSpeed = distanceToTarget < rs(95)
                    ? Math.max(rs(0.45), distanceToTarget * 0.18)
                    : activeSpeed;
                const step = Math.min(activeSpeed, approachSpeed, distanceToTarget);

                scrollX += step;
                skyScrollX += step * 0.05;
                mountainScrollX += step * 0.15;
                forestScrollX += step * 0.4;
                cliffX -= step;

                if (distanceToTarget <= rs(0.5) || step <= 0) {
                    cliffX = cliffTargetX;
                    hasCliffAppeared = true;
                }
            }
            
            // Ensure dog is in running position
            dogX += (getDogStartX() - dogX) * 0.1;
            dogY = groundY;

            if (pendingBogongHelp && hasCliffAppeared) summonBogongBridge();
        }
        else if (dogState === 'brush_run') {
            // Brush stage: the dog keeps trotting along an endless road behind the (blurred) writing panel.
            scrollRunnerLayers(rs(2.2) * speedMultiplier);
            dogX += (getDogStartX() - dogX) * 0.1;
            dogY = groundY;
        }
        else if (dogState === 'transition_out') {
            // Scroll background and ground very fast (camera pan effect)
            const transitionSpeed = 10 * speedMultiplier;
            scrollX += transitionSpeed;
            skyScrollX += transitionSpeed * 0.05;
            mountainScrollX += transitionSpeed * 0.15;
            forestScrollX += transitionSpeed * 0.4;
            
            // Move dog forward off-screen
            dogX += transitionSpeed * 1.2;
            dogY = groundY;
            
            // If dog is fully off-screen, load the next question
            if (dogX >= canvasWidth + rs(100)) {
                currentQuestionIndex++;
                loadQuestion(currentQuestionIndex);
                
                // If it's not the end of the game, prepare transition_in
                if (currentQuestionIndex < questions.length) {
                    dogX = getDogEntryX();
                    dogState = 'transition_in';
                }
            }
        }
        else if (dogState === 'transition_in') {
            // Let Ah-Hei enter first. Do not move the cliff or runway until the player can see the dog.
            dogX += Math.max(rs(7), (getDogStartX() - dogX) * 0.16);
            dogY = groundY;
            
            // If dog reaches running position, change state to running
            if (dogX >= getDogStartX() - rs(5)) {
                dogX = getDogStartX();
                dogState = 'running';
            }
        } 
        else if (dogState === 'building') {
            // Answered before the cliff arrived: rush the cliff into place first.
            if (!hasCliffAppeared) {
                const cliffTargetX = getCliffTargetX();
                const step = Math.min(getCliffRushSpeed(), Math.max(0, cliffX - cliffTargetX));
                scrollRunnerLayers(step);
                cliffX -= step;
                if (cliffX - cliffTargetX <= rs(0.5)) {
                    cliffX = cliffTargetX;
                    hasCliffAppeared = true;
                }
            }
            dogX += (getDogStartX() - dogX) * 0.1;
            dogY = groundY;

            // 金橋要等伯公的光柱打到橋面才開始出現
            const waitingForSpell = bridgeKind === 'golden' && !hasBogongSpellLanded();
            if (hasCliffAppeared && !waitingForSpell) {
                buildFrame++;
                bridgeBuildProgress = Math.min(1, buildFrame / buildDuration);

                // Sparkles at the growing edge of the bridge
                if (bridgeBuildProgress < 1 && buildFrame % 2 === 0) {
                    sparkles.push({
                        x: getBridgeDrawX() + getBridgeDrawWidth() * bridgeBuildProgress,
                        y: groundY - rs(4) + Math.random() * rs(12),
                        size: rs(2) + Math.random() * rs(3),
                        alpha: 1.0,
                        color: bridgeKind === 'golden' ? '#ffd166' : '#fff3c4'
                    });
                }

                if (buildFrame >= buildDuration + buildHold) {
                    if (bridgeKind === 'broken') wrongBreakX = computeWrongBreakX();
                    dogState = 'crossing';
                }
            }
        }
        else if (dogState === 'advancing') {
            // Camera keeps moving forward: old cliff scrolls away, Ah-Hei eases back to his start spot.
            const step = getAdvanceSpeed();
            scrollRunnerLayers(step);
            cliffX -= step;
            dogX += (getDogStartX() - dogX) * 0.12;
            dogY = groundY;
            spawnSpeedLines();

            if (cliffX + getCliffWidth() + rs(300) < 0) {
                cliffX = nextCliffStartX;
                hasCliffAppeared = false;
                bridgeKind = null;
                dogX = getDogStartX();
                dogState = 'running';
                playQuestionAudioOnceReady();
            }
        }
        else if (dogState === 'crossing') {
            // Dash across the bridge
            dogX += getDashSpeed();
            spawnSpeedLines();

            // Check if dog reached the wrong break point
            if (wrongBreakX !== null && dogX >= wrongBreakX) {
                dogState = 'falling';
                wrongBreakX = null; // Clear to prevent double trigger
            }
            // Otherwise, check if dog reached the other side (only if not falling)
            else if (wrongBreakX === null && dogX >= cliffX + getCliffWidth() + getBridgeLandingOverlap() + rs(12)) {
                if (shouldAutoTransition) {
                    startAdvance();
                } else {
                    dogState = 'running';
                    hasCliffAppeared = false;
                    bridgeKind = null;
                }
            }
        }
        else if (dogState === 'falling') {
            // Dog falls off the cliff into the river
            dogX += activeSpeed * 0.5;
            dogY += rs(6.5); // gravity pull

            if (dogY >= riverY) {
                dogY = riverY;
                dogState = 'splashing';
                splashFrames = 0;
                playSfx('splash');
                createSplash(dogX, riverY);
            }
        }
        else if (dogState === 'splashing') {
            // Splash particles updating
            updateSplash();
            splashFrames++;
            if (splashFrames >= 42) {
                handleAfterSplash();
            }
        }
        else if (dogState === 'recovering') {
            // Dog falls down from the sky vertically to groundY
            dogX = getDogStartX();
            dogY += (groundY - dogY) * 0.15;

            if (Math.abs(dogY - groundY) < 1) {
                dogY = groundY;
                if (isWetRecovery) {
                    dogState = 'shaking';
                    shakeFrames = 0;
                } else {
                    dogState = 'running';
                }
            }
        }
        else if (dogState === 'shaking') {
            // Ah-Hei shakes the river water off before running again
            dogX = getDogStartX();
            dogY = groundY;
            shakeFrames++;
            if (shakeFrames >= 36) {
                isWetRecovery = false;
                if (helpAfterRecovery) {
                    helpAfterRecovery = false;
                    startBridgeBuild('golden');
                } else {
                    dogState = 'running';
                }
            }
        }

        updateSpeedLines();
        if (!skippableStates.includes(dogState)) {
            fastForward = false;
        }
    }

    function scrollRunnerLayers(step) {
        scrollX += step;
        skyScrollX += step * 0.05;
        mountainScrollX += step * 0.15;
        forestScrollX += step * 0.4;
    }

    function handleAfterSplash() {
        splashParticles = [];
        dogState = 'recovering';
        dogX = getDogStartX();
        dogY = rs(-100);
        flashTimer = 0;
        isWetRecovery = true;
        bridgeKind = null;

        if (questionAttempts >= MAX_WRONG_ATTEMPTS) {
            // Auto-pass: fourth wrong attempt, Bo-Gong builds the bridge after Ah-Hei shakes off.
            recordQuestionOutcome('auto-help', 0);
            if (bokongAssist) bokongAssist.classList.remove('hidden');
            showInlineFeedback("伯公協助，本題 0 分。", 'var(--accent)');
            helpAfterRecovery = true;
            shouldAutoTransition = true;
            return;
        }

        // Normal incorrect retry
        showInlineFeedback("答錯了！字卡已還原請重新排列！", 'var(--danger)');
        isAnswerSubmitted = false;
        clearSelection();
        submitBtn.classList.remove('hidden');
        submitBtn.disabled = true;
        clearBtn.disabled = true;
        helpBgBtn.disabled = false;
    }

    function spawnSpeedLines() {
        if (dogFrame % 2 !== 0) return;
        speedLines.push({
            x: dogX - rs(30) - Math.random() * rs(20),
            y: dogY - rs(8) - Math.random() * rs(48),
            length: rs(30) + Math.random() * rs(50),
            alpha: 0.85
        });
    }

    function updateSpeedLines() {
        for (let i = speedLines.length - 1; i >= 0; i--) {
            const line = speedLines[i];
            line.x -= rs(7);
            line.alpha -= 0.06;
            if (line.alpha <= 0) speedLines.splice(i, 1);
        }
    }

    function drawSpeedLines() {
        if (speedLines.length === 0) return;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = rs(2.5);
        ctx.strokeStyle = '#ffffff';
        speedLines.forEach(line => {
            ctx.globalAlpha = line.alpha;
            ctx.beginPath();
            ctx.moveTo(line.x, line.y);
            ctx.lineTo(line.x - line.length, line.y);
            ctx.stroke();
        });
        ctx.restore();
    }

    function drawSkipHint() {
        if (!skippableStates.includes(dogState)) return;
        const label = fastForward ? '▸▸ 快轉中' : '點擊畫面快轉 ▸▸';
        ctx.save();
        ctx.font = `800 ${rs(6.5)}px "GenSekiGothic2TW", "GenSekiGothic TW", "GenSekiGothic", "GenSeki Gothic", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
        // Bottom-center: the canvas is cropped left/right (object-fit: cover) on narrow screens.
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const x = canvasWidth / 2;
        const y = canvasHeight - rs(16);
        const width = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(31, 26, 18, .5)';
        ctx.beginPath();
        ctx.roundRect(x - width / 2 - rs(5), y - rs(6), width + rs(10), rs(12), rs(6));
        ctx.fill();
        ctx.fillStyle = '#fffaf0';
        ctx.fillText(label, x, y + rs(.5));
        ctx.restore();
    }

    function drawGameGraphics() {
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);
        
        // 1. Draw Sky
        let grad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
        grad.addColorStop(0, '#8bdff1'); 
        grad.addColorStop(0.68, '#dff8e4'); 
        grad.addColorStop(1, '#d8f4ff'); 
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);

        const grassDrawn = drawScrollingImage(runnerAssets.grass, rs(96), rs(52), forestScrollX, 0.8, 1);
        if (!grassDrawn) {
            ctx.fillStyle = '#78b85a';
            ctx.fillRect(0, groundY - rs(12), canvasWidth, rs(16));
        }

        const mountainsDrawn = drawScrollingImage(runnerAssets.mountains, rs(18), rs(92), mountainScrollX, 0.45);
        if (!mountainsDrawn) {
            ctx.fillStyle = '#8fbf73';
            ctx.beginPath();
            for (let i = 0; i <= canvasWidth; i += rs(20)) {
                let relativeScroll = (mountainScrollX + i) % (canvasWidth * 1.5);
                let y = groundY - rs(45) + Math.sin(relativeScroll * 0.004) * rs(25) + Math.cos(relativeScroll * 0.008) * rs(10);
                if (i === 0) ctx.moveTo(i, y);
                else ctx.lineTo(i, y);
            }
            ctx.lineTo(canvasWidth, groundY);
            ctx.lineTo(0, groundY);
            ctx.fill();
        }

        const villageDrawn = drawScrollingImage(runnerAssets.village, rs(48), rs(88), forestScrollX, 0.65);
        if (!villageDrawn) {
            ctx.fillStyle = '#71a858';
            ctx.beginPath();
            for (let i = 0; i <= canvasWidth; i += rs(15)) {
                let relativeScroll = (forestScrollX + i) % (canvasWidth * 1.5);
                let y = groundY - rs(15) + Math.sin(relativeScroll * 0.008) * rs(12);
                if (i === 0) ctx.moveTo(i, y);
                else ctx.lineTo(i, y);
            }
            ctx.lineTo(canvasWidth, groundY);
            ctx.lineTo(0, groundY);
            ctx.fill();
        }

        // 4. Draw River bed
        ctx.fillStyle = '#dee0a3';
        ctx.fillRect(0, groundY, canvasWidth, canvasHeight - groundY);
        
        // Draw wavy river water
        ctx.fillStyle = '#6daaf1';
        ctx.beginPath();
        for (let i = 0; i <= canvasWidth; i += rs(25)) {
            let relativeScroll = (scrollX + i) % (canvasWidth * 1.5);
            let y = riverY + Math.sin(relativeScroll * 0.03 + dogFrame * 0.08) * rs(6);
            if (i === 0) ctx.moveTo(i, y);
            else ctx.lineTo(i, y);
        }
        ctx.lineTo(canvasWidth, canvasHeight);
        ctx.lineTo(0, canvasHeight);
        ctx.fill();
        
        // 5. Draw flat image ground.
        const groundTop = groundY - rs(8);
        const groundHeight = canvasHeight - groundTop + rs(8);
        const cliffInnerOverlap = 0;
        const groundJoinOverlap = 0;
        const floorLoopToFloorROverlap = 1;
        const cliffYOffset = 0;
        const leftCliffImage = runnerAssets.floorRight;
        const rightCliffImage = runnerAssets.floorLeft;
        const cliffHeight = groundHeight;
        const leftCliffWidth = isImageReady(leftCliffImage)
            ? leftCliffImage.naturalWidth * (cliffHeight / leftCliffImage.naturalHeight)
            : 0;
        const rightCliffWidth = isImageReady(rightCliffImage)
            ? rightCliffImage.naturalWidth * (cliffHeight / rightCliffImage.naturalHeight)
            : 0;
        const cliffDrawTop = groundTop + cliffYOffset;
        const leftCliffX = cliffX - leftCliffWidth + cliffInnerOverlap;
        const currentCliffWidth = getCliffWidth();
        const rightCliffX = (cliffX + currentCliffWidth) - cliffInnerOverlap;
        const leftGroundEndX = leftCliffX + floorLoopToFloorROverlap;
        const rightGroundStartX = rightCliffX + rightCliffWidth - groundJoinOverlap;

        if (hasCliffAppeared || cliffX < canvasWidth) {
            // Left platform
            if (cliffX > 0) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(0, groundTop, Math.max(0, leftGroundEndX), groundHeight);
                ctx.clip();
                if (!drawTiledImageRange(runnerAssets.floorLoop, 0, leftGroundEndX, groundTop, groundHeight, leftGroundEndX, 0)) {
                    ctx.fillStyle = '#c97820';
                    ctx.fillRect(0, groundY, cliffX, riverY - groundY - rs(4));
                    ctx.fillStyle = '#76aa25';
                    ctx.fillRect(0, groundY - rs(4), cliffX, rs(10));
                }
                ctx.restore();
            }
            
            // Right platform
            let rightStart = cliffX + currentCliffWidth;
            if (rightStart < canvasWidth) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(rightGroundStartX, groundTop, Math.max(0, canvasWidth - rightGroundStartX), groundHeight);
                ctx.clip();
                if (!drawTiledImageRange(runnerAssets.floorLoop, rightGroundStartX, canvasWidth, groundTop, groundHeight, rightGroundStartX, 0)) {
                    ctx.fillStyle = '#c97820';
                    ctx.fillRect(rightStart, groundY, canvasWidth - rightStart, riverY - groundY - rs(4));
                    ctx.fillStyle = '#76aa25';
                    ctx.fillRect(rightStart, groundY - rs(4), canvasWidth - rightStart, rs(10));
                }
                ctx.restore();
            }
            
            if (leftCliffWidth > 0) {
                drawImageByHeight(leftCliffImage, leftCliffX, cliffDrawTop, cliffHeight);
            }
            if (rightCliffWidth > 0) {
                drawImageByHeight(rightCliffImage, rightCliffX, cliffDrawTop, cliffHeight);
            }
        } else {
            // Normal solid ground
            if (!drawScrollingImage(runnerAssets.floorLoop, groundTop, groundHeight, scrollX, 1, 0)) {
                ctx.fillStyle = '#c97820';
                ctx.fillRect(0, groundY, canvasWidth, riverY - groundY - rs(4));
                ctx.fillStyle = '#76aa25';
                ctx.fillRect(0, groundY - rs(4), canvasWidth, rs(10));
            }
        }
        
        // 6. Draw Bridge
        drawBridge();
        
        // 7. Draw Sparkles & particles
        drawSparkles();
        drawSplashParticles();
        drawBogongSpell();

        // 8. Draw Dog (阿黑)
        drawSpeedLines();
        drawDog(dogX, dogY, dogState, dogFrame);
        drawSkipHint();
        drawOpeningCountdown();
    }

    function drawOpeningCountdown() {
        if (!openingCountdownActive) return;
        const elapsed = Date.now() - openingCountdownStartedAt;
        const remaining = Math.max(0, openingCountdownDuration - elapsed);
        const label = remaining > 2600 ? '3' : remaining > 1700 ? '2' : remaining > 800 ? '1' : '開始';
        const pulse = 1 + Math.sin(dogFrame * 0.16) * 0.04;

        ctx.save();
        ctx.fillStyle = 'rgba(12, 37, 31, .28)';
        ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        ctx.translate(canvasWidth / 2, rs(74));
        ctx.scale(pulse, pulse);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${label === '開始' ? rs(48) : rs(68)}px "GenSekiGothic2TW", "GenSekiGothic TW", "GenSekiGothic", "GenSeki Gothic", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
        ctx.lineWidth = rs(8);
        ctx.strokeStyle = 'rgba(255, 255, 255, .95)';
        ctx.fillStyle = '#0f7d5c';
        ctx.strokeText(label, 0, 0);
        ctx.fillText(label, 0, 0);
        ctx.font = `800 ${rs(18)}px "GenSekiGothic2TW", "GenSekiGothic TW", "GenSekiGothic", "GenSeki Gothic", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
        ctx.lineWidth = rs(4);
        ctx.fillStyle = '#fff8c5';
        ctx.strokeStyle = 'rgba(79, 59, 44, .78)';
        ctx.strokeText('阿黑準備出發', 0, rs(54));
        ctx.fillText('阿黑準備出發', 0, rs(54));
        ctx.restore();
    }

    function getKuroPoseSprite(state, frame) {
        if (state === 'falling' && isImageReady(runnerAssets.kuroFalling)) {
            return { image: runnerAssets.kuroFalling, widthFraction: 0.73, bottomFraction: 0.815 };
        }
        if (state === 'shaking') {
            const shakeFrames = runnerAssets.kuroWetShakeFrames.filter(isImageReady);
            if (shakeFrames.length > 0) {
                return { image: shakeFrames[Math.floor(frame / 5) % shakeFrames.length], widthFraction: 0.72, bottomFraction: 0.82 };
            }
        }
        if (state === 'recovering' && isWetRecovery && isImageReady(runnerAssets.kuroWet)) {
            return { image: runnerAssets.kuroWet, widthFraction: 0.75, bottomFraction: 0.837 };
        }
        return null;
    }

    // Animated Dog Drawing Function
    function drawDog(x, y, state, frame) {
        if (state === 'splashing') return;

        ctx.save();
        
        // Apply flashing effect if active
        if (flashTimer > 0) {
            if (Math.floor(flashTimer / 5) % 2 === 0) {
                ctx.globalAlpha = 0.2;
            }
        }

        // Pose sprites (1024px canvases) are drawn so Ah-Hei matches the run-frame size.
        const poseSprite = getKuroPoseSprite(state, frame);
        if (poseSprite) {
            const drawSize = rs(96) * (0.49 / poseSprite.widthFraction);
            ctx.translate(x, y);
            if (state === 'falling') ctx.rotate(0.25);
            ctx.drawImage(poseSprite.image, -drawSize * 0.5, -drawSize * poseSprite.bottomFraction + rs(2), drawSize, drawSize);
            ctx.restore();
            return;
        }

        const kuroFrames = runnerAssets.kuroRunFrames || [];
        const readyKuroFrames = kuroFrames.filter(isImageReady);
        const isDashing = state === 'crossing' || state === 'advancing';
        const kuroImage = readyKuroFrames.length > 0
            ? readyKuroFrames[Math.floor(frame / (isDashing ? 3 : 6)) % readyKuroFrames.length]
            : runnerAssets.kuroRun;

        if (isImageReady(kuroImage) && state !== 'splashing') {
            const sourceWidth = kuroImage.naturalWidth || 512;
            const sourceHeight = kuroImage.naturalHeight || 512;
            const runnerHeight = rs(96);
            const runnerWidth = runnerHeight * (sourceWidth / sourceHeight);
            const runBob = (state === 'running' || state === 'crossing' || state === 'advancing' || state === 'building' || state === 'transition_out' || state === 'transition_in')
                ? Math.sin(frame * 0.22) * rs(2)
                : 0;

            ctx.translate(x, y + runBob);

            if (state === 'falling') {
                ctx.translate(0, rs(-10));
                ctx.rotate(frame * 0.1);
            }

            ctx.drawImage(kuroImage, -runnerWidth * 0.5, -runnerHeight + rs(29), runnerWidth, runnerHeight);
            ctx.restore();
            return;
        }
        
        ctx.translate(x, y);
        
        if (state === 'falling') {
            ctx.translate(0, rs(-10));
            ctx.rotate(frame * 0.1);
        }
        
        const furColor = '#1a1a1a'; 
        const bellyColor = '#333333'; 
        const earColor = '#111111';
        const noseColor = '#6b4d35'; 
        const tongueColor = '#ff6b6b';
        
        let frontLegAngle = 0;
        let backLegAngle = 0;
        
        if (state === 'running' || state === 'transition_out' || state === 'transition_in') {
            frontLegAngle = Math.sin(frame * 0.18) * 0.65;
            backLegAngle = -Math.sin(frame * 0.18) * 0.65;
        } else if (state === 'crossing') {
            frontLegAngle = Math.sin(frame * 0.28) * 0.75;
            backLegAngle = -Math.sin(frame * 0.28) * 0.75;
        } else if (state === 'falling') {
            frontLegAngle = 0.9;
            backLegAngle = -0.9;
        } else if (state === 'recovering') {
            frontLegAngle = Math.sin(frame * 0.22) * 0.4;
            backLegAngle = -Math.sin(frame * 0.22) * 0.4;
        }
        
        if (state !== 'splashing') {
            // Draw Tail
            ctx.save();
            ctx.translate(-20, -16);
            let tailWag = Math.sin(frame * 0.25) * 0.25;
            if (state === 'crossing' || state === 'transition_out') tailWag = Math.sin(frame * 0.5) * 0.4;
            ctx.rotate(-0.6 + tailWag);
            ctx.fillStyle = furColor;
            ctx.beginPath();
            ctx.ellipse(0, 0, 10, 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            
            // Draw Back Legs (drawn behind)
            drawLeg(-12, -2, backLegAngle, furColor);
            drawLeg(10, -2, frontLegAngle, furColor);
            
            // Draw Body
            ctx.fillStyle = furColor;
            ctx.beginPath();
            ctx.ellipse(0, -12, 22, 12, 0, 0, Math.PI * 2);
            ctx.fill();
            
            // Belly patch
            ctx.fillStyle = bellyColor;
            ctx.beginPath();
            ctx.ellipse(1, -9, 13, 8, 0, 0, Math.PI * 2);
            ctx.fill();
            
            // Draw Front Legs (drawn in front)
            drawLeg(-10, -2, -backLegAngle, furColor);
            drawLeg(12, -2, -frontLegAngle, furColor);
            
            // Draw Neck
            ctx.fillStyle = furColor;
            ctx.save();
            ctx.translate(14, -20);
            ctx.rotate(0.3);
            ctx.beginPath();
            ctx.ellipse(0, 0, 8, 12, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            
            // Draw Head
            ctx.save();
            ctx.translate(22, -26);
            ctx.fillStyle = furColor;
            ctx.beginPath();
            ctx.arc(0, 0, 10, 0, Math.PI * 2);
            ctx.fill();
            
            // Snout
            ctx.fillStyle = furColor;
            ctx.beginPath();
            ctx.ellipse(8, 2, 6, 4, 0.1, 0, Math.PI * 2);
            ctx.fill();
            
            // Nose tip
            ctx.fillStyle = noseColor;
            ctx.beginPath();
            ctx.arc(13, 1, 2, 0, Math.PI * 2);
            ctx.fill();
            
            // Eye
            ctx.fillStyle = 'white';
            ctx.beginPath();
            ctx.arc(4, -3, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'black';
            ctx.beginPath();
            ctx.arc(5, -3, 1.2, 0, Math.PI * 2);
            ctx.fill();
            
            // Ear
            ctx.save();
            ctx.translate(-4, -6);
            let earFlap = Math.sin(frame * 0.12) * 0.15;
            if (state === 'running' || state === 'crossing' || state === 'transition_out' || state === 'transition_in') earFlap = Math.sin(frame * 0.3) * 0.25;
            ctx.rotate(0.6 + earFlap);
            ctx.fillStyle = earColor;
            ctx.beginPath();
            ctx.ellipse(0, 0, 4, 9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
            
            // Tongue
            if (state === 'running' || state === 'crossing' || state === 'transition_out' || state === 'transition_in') {
                ctx.fillStyle = tongueColor;
                ctx.beginPath();
                ctx.ellipse(8, 6, 3.2, 2.2, 0.5, 0, Math.PI * 2);
                ctx.fill();
            }
            
            ctx.restore();
        } else {
            // Splashing drowning state
            ctx.save();
            ctx.translate(0, 6);
            ctx.fillStyle = furColor;
            ctx.beginPath();
            ctx.arc(0, -10, 9, 0, Math.PI * 2);
            ctx.fill();
            
            ctx.fillStyle = 'white';
            ctx.font = 'bold 9px "GenSekiGothic2TW", "GenSekiGothic TW", "GenSekiGothic", "GenSeki Gothic", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('X', -3, -10);
            ctx.fillText('X', 3, -10);
            
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(0, -6, 12, Math.PI, 0);
            ctx.stroke();
            ctx.restore();
        }
        
        ctx.restore();
    }
    
    function drawLeg(offsetX, offsetY, angle, color) {
        ctx.save();
        ctx.translate(offsetX, offsetY);
        ctx.rotate(angle);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 5, 3.5, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(0, 11, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function drawBridge() {
        if (!bridgeKind || dogState === 'recovering' || dogState === 'shaking') return;

        const bridgeDrawX = getBridgeDrawX();
        const bridgeDrawWidth = getBridgeDrawWidth();
        const bridgeHeight = getBridgeHeight();

        ctx.save();

        if (bridgeKind === 'golden') {
            drawGoldenAnswerBridge(bridgeDrawX, bridgeDrawWidth);
            ctx.restore();
            return;
        }

        // Reveal the wooden bridge left to right while it is being built
        if (bridgeBuildProgress < 1) {
            ctx.beginPath();
            ctx.rect(bridgeDrawX - rs(2), 0, bridgeDrawWidth * bridgeBuildProgress + rs(2), canvasHeight);
            ctx.clip();
        }

        if (bridgeKind === 'broken' && isImageReady(runnerAssets.brokenBridge) && isImageReady(runnerAssets.bridge)) {
            const bridgeScale = bridgeDrawWidth / runnerAssets.bridge.naturalWidth;
            const brokenBridgeWidth = runnerAssets.brokenBridge.naturalWidth * bridgeScale;
            ctx.drawImage(runnerAssets.brokenBridge, bridgeDrawX, groundY - rs(2), brokenBridgeWidth, bridgeHeight);
        } else if (bridgeKind === 'wood' && isImageReady(runnerAssets.bridge)) {
            ctx.drawImage(runnerAssets.bridge, bridgeDrawX, groundY - rs(2), bridgeDrawWidth, bridgeHeight);
        } else {
            // Fallback plank bridge if images are not ready
            const plankCount = 8;
            const plankWidth = (bridgeKind === 'broken' ? bridgeDrawWidth / 2 : bridgeDrawWidth) / plankCount;
            ctx.fillStyle = '#8B5A2B';
            ctx.strokeStyle = '#5c3a1a';
            ctx.lineWidth = rs(2);
            for (let i = 0; i < plankCount; i++) {
                ctx.beginPath();
                ctx.roundRect(bridgeDrawX + i * plankWidth + rs(1), groundY + rs(2), plankWidth - rs(2), rs(12), rs(3));
                ctx.fill();
                ctx.stroke();
            }
        }

        ctx.restore();
    }

    // Bo-Gong's bridge: golden planks showing the correct answer, laid one character at a time
    function drawGoldenAnswerBridge(bridgeDrawX, bridgeDrawWidth) {
        const chars = bridgeChars.length > 0 ? bridgeChars : [''];
        const plankWidth = bridgeDrawWidth / chars.length;
        const plankHeight = rs(24);
        const plankY = groundY - rs(6);
        const visibleCount = Math.ceil(bridgeBuildProgress * chars.length);
        const fontSize = Math.min(rs(17), plankWidth * 0.62);

        ctx.shadowColor = 'rgba(255, 200, 60, .9)';
        ctx.shadowBlur = rs(12);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${fontSize}px "GenSekiGothic2TW", "GenSekiGothic TW", "GenSekiGothic", "GenSeki Gothic", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;

        for (let i = 0; i < visibleCount; i++) {
            const x = bridgeDrawX + i * plankWidth;
            ctx.globalAlpha = bridgeAlpha + 0.2;
            ctx.fillStyle = 'rgba(255, 236, 160, .92)';
            ctx.strokeStyle = 'rgba(214, 155, 53, 1)';
            ctx.lineWidth = rs(2);
            ctx.beginPath();
            ctx.roundRect(x + rs(1), plankY, plankWidth - rs(2), plankHeight, rs(5));
            ctx.fill();
            ctx.stroke();

            ctx.globalAlpha = 1;
            ctx.fillStyle = '#6b3d0a';
            ctx.fillText(chars[i], x + plankWidth / 2, plankY + plankHeight / 2 + rs(1));
        }
    }

    // ---------------------------------------------------------
    // 伯公施法：杖尖爆光 → 斜向金色光柱射向正在鋪的金橋前緣 → 落點祥雲爆開 → 消散
    // 光柱本體與發光由程式繪製（沿斜線計算）；祥雲、星芒、杖尖爆光是去背小圖（data/image/fx/bogong_spell）。
    // 尺寸以伯公在畫面上的寬度為基準（設計稿：1920 寬畫面、伯公寬 270px），所以各種螢幕比例都一致。
    // ---------------------------------------------------------
    const spellAssets = {
        bursts: [1, 2, 3, 4].map(i => loadRunnerImage(`fx/bogong_spell/burst-${i}.webp`)),
        clouds: [0, 1, 2, 3, 4].map(i => loadRunnerImage(`fx/bogong_spell/cloud-${i}.webp`)),
        stars: [0, 1, 2, 3, 4].map(i => loadRunnerImage(`fx/bogong_spell/star-${i}.webp`)),
        rayStar: loadRunnerImage('fx/bogong_spell/ray-star.webp')
    };
    const SPELL_STAFF_TIP = { x: 250 / 857, y: 592 / 762 };  // S2_m3_bokon1.webp 上杖尖珠子的位置（比例）
    const SPELL_DESIGN_BOGONG_W = 270;
    const SPELL_BURST_FRAMES = [5, 10, 15, 10];               // 杖尖爆光 4 格各停幾個畫格（60fps）
    const SPELL_BEAM_START = 14;                              // 開始施法後第幾格射出光柱
    const SPELL_BEAM_TRAVEL = 22;                             // 光柱頭飛到落點要幾格
    const SPELL_HOLD = 30;                                    // 擊中後停留幾格（落點爆開），之後就消散，橋自己接著鋪
    const SPELL_FADE = 26;                                    // 消散幾格
    const SPELL_GLOW = 'rgba(255, 206, 70, 0.95)';
    // 光柱沿線的裝飾：[路徑位置 0~1, 離光柱的垂直距離（設計 px）, 'c' 祥雲 / 's' 星芒, 圖片編號, 大小倍率]
    const SPELL_DECO = [
        [0.12, -24, 'c', 0, 0.60], [0.20, 30, 's', 0, 0.80], [0.28, -44, 'c', 1, 1.55],
        [0.37, 34, 'c', 2, 0.75], [0.45, -30, 's', 1, 1.00], [0.53, -52, 'c', 3, 1.90],
        [0.62, 40, 'c', 4, 0.90], [0.69, -28, 's', 2, 0.70], [0.77, 52, 'c', 0, 1.70],
        [0.85, -36, 'c', 1, 0.65], [0.91, 32, 's', 3, 1.10]
    ];
    let bogongSpell = null;

    const SPELL_APPEAR = 24;                                  // 伯公淡入（0.4 秒）後才開始施法
    const spellBurstEl = document.getElementById('bokong-spell-burst');

    function startBogongSpell() {
        bogongSpell = { frame: -SPELL_APPEAR, fade: 0 };
    }

    // 杖尖爆光用 DOM 圖片疊在伯公上層（畫布在伯公底下，會被伯公的雲蓋住）
    function setSpellBurst(index, tip) {
        if (!spellBurstEl) return;
        if (index === null || !tip) {
            spellBurstEl.classList.add('hidden');
            return;
        }
        const host = spellBurstEl.offsetParent || bokongAssist.offsetParent;
        if (!host) return;
        const h = host.getBoundingClientRect();
        const b = bokongAssist.getBoundingClientRect();
        const src = `${runnerAssetPath}fx/bogong_spell/burst-${index + 1}.webp?v=${runnerAssetVersion}`;
        if (spellBurstEl.dataset.idx !== String(index)) {
            spellBurstEl.src = src;
            spellBurstEl.dataset.idx = String(index);
        }
        spellBurstEl.style.width = `${512 * 0.40 * b.width / SPELL_DESIGN_BOGONG_W}px`;
        spellBurstEl.style.left = `${b.left + b.width * SPELL_STAFF_TIP.x - h.left}px`;
        spellBurstEl.style.top = `${b.top + b.height * SPELL_STAFF_TIP.y - h.top}px`;
        spellBurstEl.classList.remove('hidden');
    }

    function hasBogongSpellLanded() {
        return !bogongSpell || bogongSpell.frame >= SPELL_BEAM_START + SPELL_BEAM_TRAVEL;
    }

    function updateBogongSpell() {
        if (!bogongSpell) return;
        bogongSpell.frame++;
        const done = bogongSpell.frame > SPELL_BEAM_START + SPELL_BEAM_TRAVEL + SPELL_HOLD;
        if (bogongSpell.fade > 0 || done) {
            bogongSpell.fade++;
            if (bogongSpell.fade > SPELL_FADE) bogongSpell = null;
        }
    }

    // 伯公是疊在畫布上的 DOM 圖片：把杖尖的螢幕座標換成畫布座標（畫布用 object-fit: cover 縮放、置中裁切）
    function getSpellStaffTip() {
        if (!bokongAssist || bokongAssist.classList.contains('hidden')) return null;
        const b = bokongAssist.getBoundingClientRect();
        const c = canvas.getBoundingClientRect();
        if (!b.width || !c.width || !c.height) return null;
        const scale = Math.max(c.width / canvasWidth, c.height / canvasHeight);
        const offX = (c.width - canvasWidth * scale) / 2;
        const offY = (c.height - canvasHeight * scale) / 2;
        return {
            x: (b.left + b.width * SPELL_STAFF_TIP.x - c.left - offX) / scale,
            y: (b.top + b.height * SPELL_STAFF_TIP.y - c.top - offY) / scale,
            u: (b.width / SPELL_DESIGN_BOGONG_W) / scale       // 1 設計 px 在畫布上的長度
        };
    }

    // 落點：固定在兩岸缺口中央的橋面（光柱不跟著橋掃，射到就消散）
    function getSpellTarget() {
        return { x: getBridgeDrawX() + getBridgeDrawWidth() / 2, y: groundY + rs(6) };
    }

    function drawSpellImage(img, x, y, scale, alpha, glowPx) {
        if (!isImageReady(img) || scale <= 0 || alpha <= 0) return;
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.globalAlpha = alpha;
        ctx.shadowColor = SPELL_GLOW;
        ctx.shadowBlur = glowPx * runnerCanvasScale;          // shadowBlur 不吃 transform，要自己乘縮放
        ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
    }

    // 程式畫光柱：杖尖細、越往前越粗；外框暖橘 → 金色本體 → 淡黃核心，外框那層帶發光
    function drawSpellBeam(p0, p1, fullLen, u, k) {
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const thin = 0.5 + 0.5 * k;
        const w0 = 6 * u * thin;
        const w1 = (6 + 20 * Math.min(1, len / fullLen)) * u * thin;
        // 外光暈：比光柱寬很多的半透明金光，用「加亮」疊上去，背景會被照亮而不是被蓋住
        // 光暈寬度貼著光柱本體（不加寬），靠更大的模糊往外散開、透明度壓低
        const pulse = 1 + 0.05 * Math.sin((bogongSpell ? bogongSpell.frame : 0) * 0.25);
        const halos = [
            ['rgba(255, 196, 60, 0.12)', 1.1, 56],
            ['rgba(255, 228, 120, 0.16)', 1.0, 32]
        ];
        ctx.globalCompositeOperation = 'lighter';
        for (const [color, mul, blur] of halos) {
            const h0 = w0 * mul * pulse;
            const h1 = w1 * mul * pulse;
            ctx.globalAlpha = k;
            ctx.shadowColor = 'rgba(255, 200, 70, 0.9)';
            ctx.shadowBlur = blur * u * runnerCanvasScale;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(p0.x + nx * h0 / 2, p0.y + ny * h0 / 2);
            ctx.lineTo(p1.x + nx * h1 / 2, p1.y + ny * h1 / 2);
            ctx.lineTo(p1.x - nx * h1 / 2, p1.y - ny * h1 / 2);
            ctx.lineTo(p0.x - nx * h0 / 2, p0.y - ny * h0 / 2);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.arc(p1.x, p1.y, h1 / 2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';

        const layers = [
            ['#e2841c', w0 + 4 * u, w1 + 4 * u, 14 * u],
            ['#ffcc26', w0, w1, 0],
            ['#fffcd6', w0 * 0.45, w1 * 0.45, 0]
        ];
        ctx.globalAlpha = k;
        for (const [color, a0, a1, glow] of layers) {
            ctx.shadowColor = SPELL_GLOW;
            ctx.shadowBlur = glow * runnerCanvasScale;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(p0.x + nx * a0 / 2, p0.y + ny * a0 / 2);
            ctx.lineTo(p1.x + nx * a1 / 2, p1.y + ny * a1 / 2);
            ctx.lineTo(p1.x - nx * a1 / 2, p1.y - ny * a1 / 2);
            ctx.lineTo(p0.x - nx * a0 / 2, p0.y - ny * a0 / 2);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.arc(p1.x, p1.y, a1 / 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    // 落點爆開：中心光芒星 + 一圈祥雲 + 外圈星芒（都用元件組，不會留下直的光柱末端）
    function drawSpellSplash(cx, cy, u, since, k) {
        const grow = Math.min(1, since / 10);
        let radius = (52 + 20 * grow + 4 * Math.sin(since * 0.18)) * u;
        let starScale = (0.36 + 0.06 * grow) * u;
        if (k < 1) {
            radius *= 1 + (1 - k) * 0.55;
            starScale *= k;
        }
        for (let j = 0; j < 6; j++) {
            const a = (j * 60 + 15) * Math.PI / 180;
            drawSpellImage(spellAssets.clouds[j % 5], cx + Math.cos(a) * radius, cy + Math.sin(a) * radius * 0.7, 0.42 * u, k, 8 * u);
        }
        for (let j = 0; j < 6; j++) {
            const a = (j * 60 + 45) * Math.PI / 180;
            drawSpellImage(spellAssets.stars[j % 5], cx + Math.cos(a) * radius * 1.35, cy + Math.sin(a) * radius * 0.95, 0.55 * u, k, 8 * u);
        }
        drawSpellImage(spellAssets.rayStar, cx, cy, starScale, k, 12 * u);
    }

    function drawBogongSpell() {
        const tip = bogongSpell ? getSpellStaffTip() : null;
        if (!bogongSpell || !tip || bogongSpell.frame < 0) {
            setSpellBurst(null);
            return;
        }
        const u = tip.u;
        const f = bogongSpell.frame;
        const k = bogongSpell.fade > 0 ? Math.max(0, 1 - bogongSpell.fade / SPELL_FADE) : 1;
        const target = getSpellTarget();

        ctx.save();
        if (f >= SPELL_BEAM_START && k > 0) {
            const t = Math.min(1, (f - SPELL_BEAM_START) / SPELL_BEAM_TRAVEL);
            const eased = 1 - (1 - t) * (1 - t);
            const dx = target.x - tip.x;
            const dy = target.y - tip.y;
            const fullLen = Math.hypot(dx, dy) || 1;
            const head = { x: tip.x + dx * eased, y: tip.y + dy * eased };
            drawSpellBeam(tip, head, fullLen, u, k);

            const nx = -dy / fullLen;
            const ny = dx / fullLen;
            const drift = (1 - k) * 30 * u;                    // 消散時往上飄
            for (const [s, off, kind, idx, mul] of SPELL_DECO) {
                if (s > eased) continue;
                const pop = k < 1 ? 1 : Math.min(1, 0.55 + (eased - s) / 0.25);   // 光柱頭經過才彈出
                const breath = 1 + 0.08 * Math.sin(f * 0.18 + s * 11);              // 每朵錯開節奏輕微縮放
                const off2 = off * (0.7 + 0.3 * mul) * u;                           // 大朵離光柱遠一點
                const x = tip.x + dx * s + nx * off2;
                const y = tip.y + dy * s + ny * off2 - drift;
                const img = kind === 'c' ? spellAssets.clouds[idx % 5] : spellAssets.stars[idx % 5];
                drawSpellImage(img, x, y, (kind === 'c' ? 0.42 : 0.55) * mul * pop * breath * u, k, 8 * u);
            }

            if (t < 1) {
                drawSpellImage(spellAssets.rayStar, head.x, head.y, 0.30 * u, 1, 10 * u);
            } else {
                drawSpellSplash(target.x, target.y, u, f - SPELL_BEAM_START - SPELL_BEAM_TRAVEL, k);
            }
        }

        ctx.restore();

        // 杖尖爆光（DOM 圖片，疊在伯公上層）
        let elapsed = f;
        let burstIndex = null;
        for (let i = 0; i < SPELL_BURST_FRAMES.length; i++) {
            if (elapsed < SPELL_BURST_FRAMES[i]) {
                burstIndex = i;
                break;
            }
            elapsed -= SPELL_BURST_FRAMES[i];
        }
        setSpellBurst(burstIndex, tip);
    }

    // Sparkle Particle systems
    function drawSparkles() {
        ctx.save();
        for (let i = sparkles.length - 1; i >= 0; i--) {
            let p = sparkles[i];
            p.y -= 0.5;
            p.alpha -= 0.02;
            
            if (p.alpha <= 0) {
                sparkles.splice(i, 1);
                continue;
            }
            
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.alpha;
            ctx.fillRect(p.x, p.y, p.size, p.size);
        }
        ctx.restore();
    }

    // Splash Particles systems
    function createSplash(x, y) {
        splashParticles = [];
        for (let i = 0; i < 20; i++) {
            splashParticles.push({
                x: x,
                y: y,
                vx: (Math.random() - 0.5) * rs(6),
                vy: -Math.random() * rs(8) - rs(4),
                size: rs(2) + Math.random() * rs(5),
                color: '#8ecae6',
                alpha: 1.0
            });
        }
    }

    function updateSplash() {
        for (let i = splashParticles.length - 1; i >= 0; i--) {
            let p = splashParticles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += rs(0.45); // gravity
            p.alpha -= 0.025;
            
            if (p.alpha <= 0) {
                splashParticles.splice(i, 1);
            }
        }
    }

    function drawSplashParticles() {
        ctx.save();
        for (let i = 0; i < splashParticles.length; i++) {
            let p = splashParticles[i];
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.alpha;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // ---------------------------------------------------------
    // Execution Entry Point
    // ---------------------------------------------------------
    init();
});

























