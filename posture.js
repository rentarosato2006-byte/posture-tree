// Posture Analyzer & Calibration Engine using MediaPipe Pose

class PostureEngine {
    constructor() {
        this.pose = null;
        this.videoElement = null;
        this.isReady = false;
        this.isCalibrated = false;

        // キャリブレーション基準値
        this.baseline = {
            noseY: 0.45,
            shoulderY: 0.70,
            eyeDistance: 0.12,
            earShoulderDiffY: 0.22,
            shoulderSlope: 0.0
        };

        // リアルタイム解析結果
        this.currentMetrics = {
            score: 85,
            hasPerson: false,
            state: 'paused',         // 'growing' | 'withering' | 'paused'
            isGoodPosture: false,
            headDropScore: 100,
            leanForwardScore: 100,
            tiltScore: 100,
            postureStateText: "初期化中...",
            issues: []
        };

        this.noPersonCounter = 0;
        this.hasPersonStable = false;

        // 判定感度 (gentle | normal | strict)
        this.sensitivity = 'normal'; 
        this.smoothedScore = 80;
    }

    async init(videoElement, onResultsCallback) {
        this.videoElement = videoElement;
        this.onResultsCallback = onResultsCallback;

        this.pose = new Pose({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
            }
        });

        this.pose.setOptions({
            modelComplexity: 1,
            smoothLandmarks: true,
            enableSegmentation: false,
            smoothSegmentation: false,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        this.pose.onResults((results) => {
            this.processLandmarks(results);
            if (this.onResultsCallback) {
                this.onResultsCallback(results, this.currentMetrics);
            }
        });

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: { ideal: 640 },
                    height: { ideal: 480 },
                    facingMode: 'user'
                },
                audio: false
            });

            this.videoElement.srcObject = stream;
            await this.videoElement.play();

            const processFrame = async () => {
                if (this.videoElement.readyState >= 2) {
                    await this.pose.send({ image: this.videoElement });
                }
                requestAnimationFrame(processFrame);
            };
            requestAnimationFrame(processFrame);

            this.isReady = true;
            return true;
        } catch (err) {
            console.error("Camera access error:", err);
            throw err;
        }
    }

    calibrate(landmarks) {
        if (!landmarks || landmarks.length < 13) return false;

        const nose = landmarks[0];
        const leftEye = landmarks[2];
        const rightEye = landmarks[5];
        const leftEar = landmarks[7];
        const rightEar = landmarks[8];
        const leftShoulder = landmarks[11];
        const rightShoulder = landmarks[12];

        const eyeDist = Math.hypot(leftEye.x - rightEye.x, leftEye.y - rightEye.y);
        const shoulderY = (leftShoulder.y + rightShoulder.y) / 2;
        const earY = (leftEar.y + rightEar.y) / 2;
        const shoulderSlope = Math.abs(leftShoulder.y - rightShoulder.y);

        this.baseline = {
            noseY: nose.y,
            shoulderY: shoulderY,
            eyeDistance: eyeDist,
            earShoulderDiffY: Math.max(0.1, shoulderY - earY),
            shoulderSlope: shoulderSlope
        };

        this.isCalibrated = true;
        return true;
    }

    processLandmarks(results) {
        let detected = false;
        if (results.poseLandmarks && results.poseLandmarks.length >= 13) {
            const nose = results.poseLandmarks[0];
            const leftShoulder = results.poseLandmarks[11];
            const rightShoulder = results.poseLandmarks[12];
            if (nose && (nose.visibility === undefined || nose.visibility > 0.4) ||
                (leftShoulder && leftShoulder.visibility > 0.3) ||
                (rightShoulder && rightShoulder.visibility > 0.3)) {
                detected = true;
            }
        }

        if (!detected) {
            this.noPersonCounter++;
            if (this.noPersonCounter > 15) {
                this.hasPersonStable = false;
                this.currentMetrics.hasPerson = false;
                this.currentMetrics.state = 'paused';
                this.currentMetrics.isGoodPosture = false;
                this.currentMetrics.postureStateText = "☕ 離席中（一時中断しています）";
                this.currentMetrics.issues = ["席に戻ると自動で再開します"];
                return;
            }
        } else {
            this.noPersonCounter = 0;
            this.hasPersonStable = true;
            this.currentMetrics.hasPerson = true;
        }

        const lm = results.poseLandmarks;
        const nose = lm[0];
        const leftEye = lm[2];
        const rightEye = lm[5];
        const leftEar = lm[7];
        const rightEar = lm[8];
        const leftShoulder = lm[11];
        const rightShoulder = lm[12];

        if (!this.isCalibrated) {
            this.calibrate(lm);
        }

        const eyeDist = Math.hypot(leftEye.x - rightEye.x, leftEye.y - rightEye.y);
        const shoulderY = (leftShoulder.y + rightShoulder.y) / 2;
        const earY = (leftEar.y + rightEar.y) / 2;
        const shoulderSlope = Math.abs(leftShoulder.y - rightShoulder.y);
        const eyeSlope = Math.abs(leftEye.y - rightEye.y);

        // 1. 猫背・頭の沈み込み (Head Drop)
        const dropDelta = Math.max(0, nose.y - this.baseline.noseY);
        let dropPenalty = 0;
        let strictFactor = this.sensitivity === 'strict' ? 1.4 : (this.sensitivity === 'gentle' ? 0.7 : 1.0);

        if (dropDelta > 0.035 * (1 / strictFactor)) {
            dropPenalty = (dropDelta - 0.035) * 550 * strictFactor;
        }
        const headDropScore = Math.max(0, Math.min(100, 100 - dropPenalty));

        // 2. 前のめり・顔の突き出し (Forward Lean)
        const closeRatio = eyeDist / this.baseline.eyeDistance;
        let leanPenalty = 0;
        if (closeRatio > 1.18 / strictFactor) {
            leanPenalty = (closeRatio - 1.18) * 220 * strictFactor;
        }
        const leanForwardScore = Math.max(0, Math.min(100, 100 - leanPenalty));

        // 3. 首・肩の左右傾き (Tilt)
        const tiltDelta = Math.max(0, eyeSlope - 0.04) + Math.max(0, shoulderSlope - 0.06);
        const tiltPenalty = tiltDelta * 350 * strictFactor;
        const tiltScore = Math.max(0, Math.min(100, 100 - tiltPenalty));

        const rawScore = headDropScore * 0.45 + leanForwardScore * 0.35 + tiltScore * 0.20;
        this.smoothedScore = this.smoothedScore * 0.82 + rawScore * 0.18;
        const finalScore = Math.round(this.smoothedScore);

        const issues = [];
        if (headDropScore < 75) issues.push("背筋を伸ばして頭を起こしましょう");
        if (leanForwardScore < 75) issues.push("顔が前に出ています。少し引きましょう");
        if (tiltScore < 75) issues.push("体が左右に傾いています。正面を向きましょう");

        const threshold = this.sensitivity === 'strict' ? 76 : (this.sensitivity === 'gentle' ? 64 : 70);
        const isGood = finalScore >= threshold;
        const currentState = isGood ? 'growing' : 'withering';

        let stateText = "🌿 姿勢良好！成長中";
        if (!isGood) {
            stateText = issues.length > 0 ? issues[0] : "木がしぼみ中… 背筋をピン！";
        }

        this.currentMetrics = {
            score: finalScore,
            hasPerson: true,
            state: currentState,
            isGoodPosture: isGood,
            headDropScore: Math.round(headDropScore),
            leanForwardScore: Math.round(leanForwardScore),
            tiltScore: Math.round(tiltScore),
            postureStateText: stateText,
            issues: issues,
            landmarks: lm
        };
    }
}

// サウンドエフェクトエンジン (Web Audio API - しっかり聞こえる音量と澄んだ和音)
class SoundFX {
    constructor() {
        this.ctx = null;
        this.enabled = true;
        this.volume = 0.35; // しっかり聞こえる音量
    }

    init() {
        if (!this.ctx) {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioContext();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    // 姿勢が良くなった時 / 定期成長の心地よいチャイム音
    playGoodTone() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const masterGain = this.ctx.createGain();
        masterGain.gain.setValueAtTime(this.volume, now);
        masterGain.connect(this.ctx.destination);

        // 澄んだベルチャイム (G5 -> C6)
        const notes = [
            { freq: 783.99, time: 0 },    // G5
            { freq: 1046.50, time: 0.12 } // C6
        ];

        notes.forEach(n => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(n.freq, now + n.time);

            gain.gain.setValueAtTime(0, now + n.time);
            gain.gain.linearRampToValueAtTime(0.7, now + n.time + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + n.time + 0.55);

            osc.connect(gain);
            gain.connect(masterGain);
            osc.start(now + n.time);
            osc.stop(now + n.time + 0.55);
        });
    }

    // レベルアップ時の華やかなファンファーレ (C-E-G-C-E)
    playLevelUp() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const masterGain = this.ctx.createGain();
        masterGain.gain.setValueAtTime(this.volume * 1.1, now);
        masterGain.connect(this.ctx.destination);

        const notes = [523.25, 659.25, 783.99, 1046.50, 1318.51];
        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + idx * 0.12);

            gain.gain.setValueAtTime(0, now + idx * 0.12);
            gain.gain.linearRampToValueAtTime(0.65, now + idx * 0.12 + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.7);

            osc.connect(gain);
            gain.connect(masterGain);
            osc.start(now + idx * 0.12);
            osc.stop(now + idx * 0.12 + 0.7);
        });
    }

    // 姿勢が崩れてしぼみ始めたときのソフトな促し音（低めの木琴ノック）
    playWitherTone() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(329.63, now); // E4
        osc.frequency.exponentialRampToValueAtTime(261.63, now + 0.25); // C4

        gain.gain.setValueAtTime(this.volume * 0.5, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.35);
    }
}

window.PostureEngine = PostureEngine;
window.SoundFX = SoundFX;
