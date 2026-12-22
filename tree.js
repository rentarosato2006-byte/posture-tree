// Tree of Posture - Canvas Procedural Tree & Atmosphere Rendering

class PostureTree {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        
        // 表示モード: 'tree' (木を育成) | 'score_only' (スコアのみ表示・木は非表示)
        this.displayMode = 'tree';

        // 育成状態
        this.growthPoints = 0;         // 累積成長ポイント (秒単位相当)
        this.level = 1;
        this.state = 'paused';         // 'growing' | 'withering' | 'paused'
        this.postureScore = 0;         // 0 - 100
        
        // トータルスコア集計
        this.totalScoreExp = 0;        // 累積獲得スコアEXP (pt)
        this.totalGoodSeconds = 0;     // 美姿勢だった総秒数
        this.totalTrackedSeconds = 0;  // 人が着席していた総秒数
        
        // しぼみ（しおれ）パラメータ: 0.0 (元気いっぱい) 〜 1.0 (しぼんだ状態)
        this.witherFactor = 0.0;
        
        // アニメーション用
        this.windTime = 0;
        this.particles = [];
        this.droplets = [];
        this.leaves = [];
        this.flowers = [];
        this.fruits = [];
        this.initializedTree = false;

        this.levelThresholds = [
            { level: 1, name: "小さな双葉", maxPoints: 30, color: "#88d49e" },
            { level: 2, name: "若木の芽吹き", maxPoints: 90, color: "#2e7d32" },
            { level: 3, name: "青葉の木", maxPoints: 180, color: "#1b5e20" },
            { level: 4, name: "咲き始めの桜", maxPoints: 300, color: "#f472b6" },
            { level: 5, name: "満開の桜", maxPoints: 500, color: "#ec4899" }
        ];

        this.setupBranches();
    }

    setupBranches() {
        this.branches = [];
        const generate = (x, y, length, angle, depth, maxDepth) => {
            if (depth > maxDepth) return;
            const x2 = x + Math.cos(angle) * length;
            const y2 = y + Math.sin(angle) * length;

            this.branches.push({
                x1: x, y1: y,
                x2: x2, y2: y2,
                length: length,
                angle: angle,
                depth: depth,
                thickness: (maxDepth - depth + 1) * 2.2,
                swayFactor: (depth / maxDepth) * 0.08
            });

            if (depth >= 3) {
                for (let i = 0; i < 2; i++) {
                    const t = 0.5 + Math.random() * 0.5;
                    this.leaves.push({
                        x: x + (x2 - x) * t,
                        y: y + (y2 - y) * t,
                        size: 5 + Math.random() * 6,
                        angle: angle + (Math.random() - 0.5) * 1.5,
                        depth: depth,
                        hue: 100 + Math.random() * 40,
                        unlockedAtLevel: depth <= 3 ? 2 : (depth <= 4 ? 3 : 4)
                    });
                }
            }

            if (depth >= 4) {
                this.flowers.push({
                    x: x2 + (Math.random() - 0.5) * 10,
                    y: y2 + (Math.random() - 0.5) * 10,
                    size: 4 + Math.random() * 4,
                    color: Math.random() > 0.3 ? '#ffb7b2' : '#ffffff',
                    unlockedAtLevel: 4
                });
                this.fruits.push({
                    x: x2 + (Math.random() - 0.5) * 8,
                    y: y2 + 5 + Math.random() * 6,
                    size: 4 + Math.random() * 3,
                    unlockedAtLevel: 5
                });
            }

            const branchCount = depth === 1 ? 2 : (Math.random() > 0.4 ? 2 : 3);
            const spread = 0.45 + (Math.random() * 0.2);
            for (let b = 0; b < branchCount; b++) {
                const subAngle = angle + (b - (branchCount - 1) / 2) * spread + (Math.random() - 0.5) * 0.2;
                const subLen = length * (0.7 + Math.random() * 0.15);
                generate(x2, y2, subLen, subAngle, depth + 1, maxDepth);
            }
        };

        const trunkBaseX = this.canvas.width / 2;
        const trunkBaseY = this.canvas.height - 40;
        generate(trunkBaseX, trunkBaseY, 65, -Math.PI / 2, 1, 5);
        this.initializedTree = true;
    }

    addProgress(deltaSeconds) {
        if (this.state === 'growing') {
            this.growthPoints += deltaSeconds;
            this.totalGoodSeconds += deltaSeconds;
            this.totalTrackedSeconds += deltaSeconds;
            this.totalScoreExp += (this.postureScore * 0.25) * deltaSeconds;

            this.witherFactor = Math.max(0, this.witherFactor - deltaSeconds * 0.45);
            this.updateLevel();

            // 木モードの時のみパーティクル生成
            if (this.displayMode === 'tree' && Math.random() < 0.45) {
                const cx = this.canvas.width / 2 + (Math.random() - 0.5) * 200;
                const cy = this.canvas.height / 2 + (Math.random() - 0.5) * 180;
                this.particles.push({
                    x: cx,
                    y: cy,
                    vx: (Math.random() - 0.5) * 0.8,
                    vy: -0.6 - Math.random() * 1.2,
                    alpha: 1,
                    size: 2 + Math.random() * 3,
                    color: this.level >= 5 ? '#ffd700' : (this.level >= 4 ? '#ffb7b2' : '#a7f3d0')
                });
            }
        } else if (this.state === 'withering') {
            this.totalTrackedSeconds += deltaSeconds;
            this.witherFactor = Math.min(1.0, this.witherFactor + deltaSeconds * 0.25);
            this.growthPoints = Math.max(0, this.growthPoints - deltaSeconds * 0.5);
            this.updateLevel();

            if (this.displayMode === 'tree' && Math.random() < 0.15) {
                this.droplets.push({
                    x: this.canvas.width / 2 + (Math.random() - 0.5) * 140,
                    y: this.canvas.height / 2 - 30 + Math.random() * 80,
                    vy: 1.5 + Math.random() * 1.5,
                    alpha: 0.8,
                    size: 2.5 + Math.random() * 2
                });
            }
        }
    }

    updateLevel() {
        for (let i = this.levelThresholds.length - 1; i >= 0; i--) {
            const thresh = this.levelThresholds[i];
            const prevThresh = i > 0 ? this.levelThresholds[i - 1].maxPoints : 0;
            if (this.growthPoints >= prevThresh) {
                if (this.level !== thresh.level) {
                    const isLevelUp = thresh.level > this.level;
                    this.level = thresh.level;
                    if (isLevelUp && window.onTreeLevelUp) {
                        window.onTreeLevelUp(this.level, thresh.name);
                    }
                }
                break;
            }
        }
    }

    getCurrentProgress() {
        const currentIdx = Math.min(this.level - 1, this.levelThresholds.length - 1);
        const prevPoints = currentIdx > 0 ? this.levelThresholds[currentIdx - 1].maxPoints : 0;
        const nextPoints = this.levelThresholds[currentIdx].maxPoints;
        const progress = Math.min(1, Math.max(0, (this.growthPoints - prevPoints) / (nextPoints - prevPoints)));
        
        const keepRate = this.totalTrackedSeconds > 0
            ? Math.round((this.totalGoodSeconds / this.totalTrackedSeconds) * 100)
            : 100;

        return {
            level: this.level,
            name: this.levelThresholds[currentIdx].name,
            progress: progress,
            totalSeconds: Math.floor(this.growthPoints),
            totalExp: Math.floor(this.totalScoreExp),
            keepRate: keepRate
        };
    }

    draw() {
        const w = this.canvas.width;
        const h = this.canvas.height;
        const ctx = this.ctx;
        const progressInfo = this.getCurrentProgress();

        // ★「スコアのみ表示モード」の処理 (木やアニメーションは一切描画しない)
        if (this.displayMode === 'score_only') {
            this.drawScoreOnlyMode(ctx, w, h, progressInfo);
            return;
        }

        // --- 以下、通常の「木の育成モード」描画 ---
        this.windTime += (this.state === 'growing' ? 0.03 : 0.015);

        // 背景
        const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
        if (this.state === 'growing') {
            if (this.level >= 5) {
                bgGrad.addColorStop(0, '#fce7f3'); // 満開の桜：淡い桜色
                bgGrad.addColorStop(0.6, '#fdf2f8');
                bgGrad.addColorStop(1, '#e0f2fe');
            } else {
                bgGrad.addColorStop(0, '#dbeafe');
                bgGrad.addColorStop(0.6, '#eff6ff');
                bgGrad.addColorStop(1, '#e0f2fe');
            }
        } else if (this.state === 'withering') {
            bgGrad.addColorStop(0, '#e2e8f0');
            bgGrad.addColorStop(0.6, '#cbd5e1');
            bgGrad.addColorStop(1, '#94a3b8');
        } else {
            bgGrad.addColorStop(0, '#fef3c7');
            bgGrad.addColorStop(0.6, '#fef9c3');
            bgGrad.addColorStop(1, '#fde68a');
        }
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, w, h);

        // 太陽光
        if (this.state === 'growing') {
            const sunGrad = ctx.createRadialGradient(w / 2, 90, 10, w / 2, 90, 220);
            sunGrad.addColorStop(0, 'rgba(254, 240, 138, 0.45)');
            sunGrad.addColorStop(0.6, 'rgba(253, 224, 71, 0.15)');
            sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = sunGrad;
            ctx.fillRect(0, 0, w, h);
        }

        // 大地
        const groundGrad = ctx.createLinearGradient(0, h - 50, 0, h);
        if (this.state === 'growing') {
            groundGrad.addColorStop(0, '#86efac');
            groundGrad.addColorStop(1, '#22c55e');
        } else if (this.state === 'withering') {
            groundGrad.addColorStop(0, '#a3a3a3');
            groundGrad.addColorStop(1, '#737373');
        } else {
            groundGrad.addColorStop(0, '#a7f3d0');
            groundGrad.addColorStop(1, '#10b981');
        }
        ctx.fillStyle = groundGrad;
        ctx.beginPath();
        ctx.ellipse(w / 2, h - 10, w * 0.55, 45, 0, 0, Math.PI * 2);
        ctx.fill();

        const overallGrowth = Math.min(1.0, (this.level - 1) / 4 + (progressInfo.progress * 0.25));
        
        ctx.save();
        const baseX = w / 2;
        const baseY = h - 35;
        ctx.translate(baseX, baseY);

        const shrinkY = 1.0 - (this.witherFactor * 0.35);
        const shrinkX = 1.0 - (this.witherFactor * 0.20);
        ctx.scale(shrinkX, shrinkY);

        if (this.level === 1) {
            this.drawSprout(ctx, overallGrowth);
        } else {
            this.drawFullTree(ctx, overallGrowth);
        }
        ctx.restore();

        this.updateAndDrawParticles(ctx);
        this.updateAndDrawDroplets(ctx);

        this.drawOverlayInfo(ctx, w, h, progressInfo);
    }

    // ★ スコアのみ表示モード（シンプル・ミニマルメーター）
    drawScoreOnlyMode(ctx, w, h, progressInfo) {
        // 洗練されたダークスレート背景
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0f172a');
        bg.addColorStop(1, '#1e293b');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // 中央の円形スコアメーター
        const cx = w / 2;
        const cy = h / 2 - 25;
        const radius = Math.min(w, h) * 0.26;

        // メーターの背景円
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.lineWidth = 14;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.stroke();

        // メーターの進捗円弧
        const scorePercent = this.state === 'paused' ? 0 : Math.min(1, Math.max(0, this.postureScore / 100));
        let meterColor = '#10b981'; // 緑
        if (this.state === 'withering') {
            meterColor = '#f43f5e'; // 赤
        } else if (this.state === 'paused') {
            meterColor = '#eab308'; // 黄
        }

        ctx.beginPath();
        ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * scorePercent));
        ctx.lineWidth = 14;
        ctx.strokeStyle = meterColor;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();

        // 中央スコア数値
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (this.state === 'paused') {
            ctx.fillStyle = '#fde047';
            ctx.font = 'bold 36px "Outfit", sans-serif';
            ctx.fillText('PAUSE', cx, cy - 8);
            ctx.font = '14px sans-serif';
            ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
            ctx.fillText('離席中', cx, cy + 24);
        } else {
            ctx.fillStyle = '#ffffff';
            ctx.font = '800 52px "Outfit", sans-serif';
            ctx.fillText(Math.round(this.postureScore), cx, cy - 8);

            ctx.font = 'bold 14px sans-serif';
            ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
            ctx.fillText('美姿勢スコア', cx, cy + 26);
        }
        ctx.restore();

        // ステータスバッジ
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = 'bold 15px sans-serif';
        if (this.state === 'growing') {
            ctx.fillStyle = '#4ade80';
            ctx.fillText('✨ 美姿勢キープ中（良好）', cx, cy + radius + 32);
        } else if (this.state === 'withering') {
            ctx.fillStyle = '#fb7185';
            ctx.fillText('💧 姿勢が崩れています・背筋をピン！', cx, cy + radius + 32);
        } else {
            ctx.fillStyle = '#fde047';
            ctx.fillText('☕ 席に戻ると自動で計測を再開します', cx, cy + radius + 32);
        }
        ctx.restore();

        // 下部：統計情報カード（3カラム）
        const footerY = h - 70;
        const cardW = (w - 48) / 3;

        const stats = [
            { label: "トータルスコア", val: `${progressInfo.totalExp.toLocaleString()} pt`, col: "#fde047" },
            { label: "美姿勢率", val: `${progressInfo.keepRate}%`, col: "#4ade80" },
            { label: "美姿勢時間", val: `${Math.floor(progressInfo.totalSeconds / 60)}分${progressInfo.totalSeconds % 60}秒`, col: "#38bdf8" }
        ];

        stats.forEach((s, i) => {
            const x = 24 + i * (cardW + 8);
            ctx.save();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
            this.roundRect(ctx, x, footerY, cardW - 8, 54, 8);
            ctx.fill();

            ctx.textAlign = 'center';
            ctx.font = '11px sans-serif';
            ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
            ctx.fillText(s.label, x + (cardW - 8) / 2, footerY + 20);

            ctx.font = 'bold 15px "Outfit", sans-serif';
            ctx.fillStyle = s.col;
            ctx.fillText(s.val, x + (cardW - 8) / 2, footerY + 42);
            ctx.restore();
        });
    }

    drawSprout(ctx, growth) {
        const t = this.windTime;
        const droopAngle = this.witherFactor * 0.5;
        const sway = Math.sin(t * 1.5) * 0.05 + droopAngle;
        const h = 25 + growth * 40;

        ctx.rotate(sway);

        ctx.strokeStyle = this.state === 'withering' ? '#71717a' : '#65a30d';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(5, -h * 0.5, 0, -h);
        ctx.stroke();

        const leafSize = 12 + growth * 10;
        const leafDroop = this.witherFactor * 0.6;

        ctx.fillStyle = this.state === 'withering' ? '#a1a1aa' : '#84cc16';
        ctx.save();
        ctx.translate(0, -h);
        ctx.rotate(-0.6 + leafDroop);
        ctx.beginPath();
        ctx.ellipse(-leafSize * 0.7, 0, leafSize, leafSize * 0.5, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = this.state === 'withering' ? '#71717a' : '#a3e635';
        ctx.save();
        ctx.translate(0, -h);
        ctx.rotate(0.6 + leafDroop);
        ctx.beginPath();
        ctx.ellipse(leafSize * 0.7, 0, leafSize, leafSize * 0.5, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    drawFullTree(ctx, overallGrowth) {
        const treeScale = 0.45 + overallGrowth * 0.55;
        const maxDepthAllowed = Math.min(5, Math.floor(1 + overallGrowth * 4.5));
        
        for (const b of this.branches) {
            if (b.depth > maxDepthAllowed) continue;
            
            const droop = this.witherFactor * (b.depth * 0.06);
            const sway = Math.sin(this.windTime + b.depth) * b.swayFactor;
            
            ctx.save();
            ctx.strokeStyle = this.state === 'withering' ? '#52525b' : '#78350f';
            ctx.lineWidth = Math.max(1.8, b.thickness * treeScale);
            ctx.lineCap = 'round';
            
            ctx.beginPath();
            const rx1 = (b.x1 - this.canvas.width / 2) * treeScale;
            const ry1 = (b.y1 - (this.canvas.height - 35)) * treeScale;
            const rx2 = (b.x2 - this.canvas.width / 2) * treeScale + sway * 15;
            const ry2 = (b.y2 - (this.canvas.height - 35)) * treeScale + (droop * 20);

            ctx.moveTo(rx1, ry1);
            ctx.lineTo(rx2, ry2);
            ctx.stroke();
            ctx.restore();
        }

        if (this.level >= 2) {
            for (const leaf of this.leaves) {
                if (leaf.unlockedAtLevel > this.level) continue;
                const droop = this.witherFactor * 15;
                const lx = (leaf.x - this.canvas.width / 2) * treeScale;
                const ly = (leaf.y - (this.canvas.height - 35)) * treeScale + droop;
                const size = leaf.size * treeScale * (1 - this.witherFactor * 0.25);

                ctx.save();
                ctx.translate(lx, ly);
                ctx.rotate(leaf.angle + (this.witherFactor * 0.7));
                
                if (this.state === 'withering') {
                    ctx.fillStyle = `hsl(${leaf.hue - 40}, 25%, 40%)`;
                } else {
                    ctx.fillStyle = `hsl(${leaf.hue}, 68%, 45%)`;
                }

                ctx.beginPath();
                ctx.ellipse(0, 0, size * 1.5, size * 0.8, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        if (this.level >= 4) {
            for (const flower of this.flowers) {
                const droop = this.witherFactor * 18;
                const fx = (flower.x - this.canvas.width / 2) * treeScale;
                const fy = (flower.y - (this.canvas.height - 35)) * treeScale + droop;
                const size = flower.size * treeScale * (1 - this.witherFactor * 0.35);

                ctx.save();
                ctx.translate(fx, fy);
                ctx.fillStyle = this.state === 'withering' ? '#a8a29e' : flower.color;
                for (let p = 0; p < 5; p++) {
                    ctx.rotate((Math.PI * 2) / 5);
                    ctx.beginPath();
                    ctx.ellipse(size, 0, size * 0.8, size * 0.5, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.fillStyle = this.state === 'withering' ? '#78716c' : '#fde047';
                ctx.beginPath();
                ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }

        if (this.level >= 5) {
            // 🌸 Lv.5: 果実を撤廃し、満開の桜の花を美しく描画
            for (const fruit of this.fruits) {
                const droop = this.witherFactor * 18;
                const rx = (fruit.x - this.canvas.width / 2) * treeScale;
                const ry = (fruit.y - (this.canvas.height - 35)) * treeScale + droop;
                const size = (fruit.size + 3) * treeScale * (1 - this.witherFactor * 0.3);

                ctx.save();
                ctx.translate(rx, ry);

                if (this.state === 'withering') {
                    // しぼみ時はくすんだ薄茶
                    ctx.fillStyle = '#a8a29e';
                    for (let p = 0; p < 5; p++) {
                        ctx.rotate((Math.PI * 2) / 5);
                        ctx.beginPath();
                        ctx.ellipse(size * 0.8, 0, size * 0.8, size * 0.45, 0, 0, Math.PI * 2);
                        ctx.fill();
                    }
                } else {
                    // 満開の美しい桜の花 (上品なピンクの5弁花と紅色の花芯)
                    for (let p = 0; p < 5; p++) {
                        ctx.rotate((Math.PI * 2) / 5);
                        const pGrad = ctx.createRadialGradient(0, 0, size * 0.2, 0, size * 0.7, size);
                        pGrad.addColorStop(0, '#fbcfe8');
                        pGrad.addColorStop(0.6, '#ffb3c6');
                        pGrad.addColorStop(1, '#ffffff');
                        ctx.fillStyle = pGrad;
                        ctx.beginPath();
                        ctx.ellipse(size * 0.8, 0, size * 0.85, size * 0.5, 0, 0, Math.PI * 2);
                        ctx.fill();
                    }
                    // 花芯 (紅色と黄色)
                    ctx.fillStyle = '#e11d48';
                    ctx.beginPath();
                    ctx.arc(0, 0, size * 0.25, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.fillStyle = '#fde047';
                    ctx.beginPath();
                    ctx.arc(0, 0, size * 0.12, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }
        }
    }

    updateAndDrawParticles(ctx) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.alpha -= 0.015;

            if (p.alpha <= 0) {
                this.particles.splice(i, 1);
                continue;
            }

            ctx.save();
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    updateAndDrawDroplets(ctx) {
        for (let i = this.droplets.length - 1; i >= 0; i--) {
            const d = this.droplets[i];
            d.y += d.vy;
            d.alpha -= 0.01;

            if (d.alpha <= 0 || d.y > this.canvas.height - 40) {
                this.droplets.splice(i, 1);
                continue;
            }

            ctx.save();
            ctx.globalAlpha = d.alpha;
            ctx.fillStyle = '#60a5fa';
            ctx.beginPath();
            ctx.ellipse(d.x, d.y, d.size * 0.6, d.size, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
    }

    drawOverlayInfo(ctx, w, h, progressInfo) {
        ctx.save();

        ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
        this.roundRect(ctx, 12, 10, w - 24, 42, 10);
        ctx.fill();

        ctx.font = 'bold 13px "Segoe UI", "Hiragino Kaku Gothic ProN", sans-serif';
        if (this.state === 'growing') {
            ctx.fillStyle = '#4ade80';
            ctx.fillText('✨ 姿勢良好！成長中', 22, 28);
        } else if (this.state === 'withering') {
            ctx.fillStyle = '#fb7185';
            ctx.fillText('💧 姿勢が崩れ木がしぼみ中… 背筋をピン！', 22, 28);
        } else {
            ctx.fillStyle = '#fde047';
            ctx.fillText('☕ 離席中 (一時中断) 席に戻ると再開します', 22, 28);
        }

        ctx.font = '11px sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        if (this.state === 'paused') {
            ctx.fillText('席に戻ると自動で継続計測します', 22, 44);
        } else {
            ctx.fillText(`リアルタイム姿勢: ${Math.round(this.postureScore)}点`, 22, 44);
        }

        ctx.textAlign = 'right';
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 13px "Outfit", sans-serif';
        ctx.fillText(`🏆 トータル: ${progressInfo.totalExp.toLocaleString()} pt`, w - 24, 28);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.font = '11px sans-serif';
        ctx.fillText(`美姿勢率: ${progressInfo.keepRate}%`, w - 24, 44);

        const barY = h - 22;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        this.roundRect(ctx, 16, barY, w - 32, 8, 4);
        ctx.fill();

        const fillW = (w - 32) * progressInfo.progress;
        if (this.state === 'growing') {
            ctx.fillStyle = '#22c55e';
        } else if (this.state === 'withering') {
            ctx.fillStyle = '#f43f5e';
        } else {
            ctx.fillStyle = '#eab308';
        }
        this.roundRect(ctx, 16, barY, fillW, 8, 4);
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(`Lv.${progressInfo.level} ${progressInfo.name}`, 18, barY - 5);

        const mins = Math.floor(progressInfo.totalSeconds / 60);
        const secs = progressInfo.totalSeconds % 60;
        const timeStr = `${mins}分${secs < 10 ? '0' : ''}${secs}秒 達成`;
        ctx.textAlign = 'right';
        ctx.fillText(timeStr, w - 18, barY - 5);

        ctx.restore();
    }

    roundRect(ctx, x, y, width, height, radius) {
        if (width < 2 * radius) radius = width / 2;
        if (height < 2 * radius) radius = height / 2;
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.arcTo(x + width, y, x + width, y + height, radius);
        ctx.arcTo(x + width, y + height, x, y + height, radius);
        ctx.arcTo(x, y + height, x, y, radius);
        ctx.arcTo(x, y, x + width, y, radius);
        ctx.closePath();
    }
}

window.PostureTree = PostureTree;
