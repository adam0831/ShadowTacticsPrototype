// ==========================================
// game.js - 戰術撤離主迴圈與核心邏輯
// ==========================================

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

let VW = window.innerWidth;
let VH = window.innerHeight;
canvas.width = VW;
canvas.height = VH;

window.addEventListener('resize', () => {
    VW = window.innerWidth;
    VH = window.innerHeight;
    canvas.width = VW;
    canvas.height = VH;
});

// --- 介面元件 ---
const hpBar = document.getElementById('hp-bar');
const ammoCount = document.getElementById('ammo-count');
const lootValueLabel = document.getElementById('loot-value');
const timerLabel = document.getElementById('game-timer');
const statusMessage = document.getElementById('status-message');
const gameOverOverlay = document.getElementById('game-over');
const endTitle = document.getElementById('end-title');
const endDesc = document.getElementById('end-desc');

// --- 遊戲全局狀態 ---
let gameState = 'playing'; // playing, win, lose
let gameTime = 300; // 5分鐘
let lastTime = Date.now();
let bullets = [];
let particles = [];

// --- 實體定義 ---

class Wall {
    constructor(x, y, w, h) {
        this.x = x; this.y = y; this.width = w; this.height = h;
    }
    draw(ctx) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(this.x, this.y, this.width, this.height);
        ctx.strokeStyle = '#334155';
        ctx.strokeRect(this.x, this.y, this.width, this.height);
    }
    getSegments() {
        return [
            { a: {x: this.x, y: this.y}, b: {x: this.x+this.width, y: this.y} },
            { a: {x: this.x+this.width, y: this.y}, b: {x: this.x+this.width, y: this.y+this.height} },
            { a: {x: this.x+this.width, y: this.y+this.height}, b: {x: this.x, y: this.y+this.height} },
            { a: {x: this.x, y: this.y+this.height}, b: {x: this.x, y: this.y} }
        ];
    }
}

class Loot {
    constructor(x, y, val) {
        this.x = x; this.y = y; this.width = 16; this.height = 16;
        this.value = val;
        this.active = true;
    }
    draw(ctx) {
        if(!this.active) return;
        ctx.fillStyle = '#00e5ff';
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur = 10;
        ctx.fillRect(this.x, this.y, this.width, this.height);
        ctx.shadowBlur = 0;
    }
}

class ExtracZone {
    constructor(x, y, radius) {
        this.x = x; this.y = y; this.radius = radius;
        this.timer = 0;
        this.triggered = false;
    }
    draw(ctx) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI*2);
        ctx.fillStyle = this.triggered ? 'rgba(0, 229, 255, 0.4)' : 'rgba(0, 229, 255, 0.1)';
        ctx.fill();
        ctx.strokeStyle = '#00e5ff';
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        
        ctx.fillStyle = '#00e5ff';
        ctx.font = '14px Jura';
        ctx.textAlign = 'center';
        ctx.fillText('EXTRACTION', this.x, this.y - 10);
        if (this.triggered) {
            ctx.fillText((5 - this.timer/1000).toFixed(1) + 's', this.x, this.y + 10);
        }
    }
}

class Player {
    constructor(x, y) {
        this.x = x; this.y = y; 
        this.width = 24; this.height = 24;
        this.speed = 3;
        this.angle = 0;
        
        // 硬核屬性
        this.maxHp = 100;
        this.hp = 100;
        this.ammo = 30;
        this.lootValue = 0;
        
        this.lastShot = 0;
    }
    
    update(walls) {
        if(this.hp <= 0) return;

        // 計算滑鼠面向
        this.angle = Math.atan2(Input.mouse.y - this.y, Input.mouse.x - this.x);

        // 移動意圖
        let dx = 0, dy = 0;
        if (Input.keys['w']) dy -= this.speed;
        if (Input.keys['s']) dy += this.speed;
        if (Input.keys['a']) dx -= this.speed;
        if (Input.keys['d']) dx += this.speed;

        // 碰撞滑動處理 (X向)
        let oldX = this.x;
        this.x += dx;
        for (let w of walls) {
            if (MathUtils.checkRectCollision(this, w)) { this.x = oldX; break; }
        }
        
        // 碰撞滑動處理 (Y向)
        let oldY = this.y;
        this.y += dy;
        for (let w of walls) {
            if (MathUtils.checkRectCollision(this, w)) { this.y = oldY; break; }
        }

        // 射擊
        if (Input.mouse.justClicked && this.ammo > 0 && Date.now() - this.lastShot > 150) {
            this.ammo--;
            this.lastShot = Date.now();
            updateHUD();
            // 實彈射線
            shootRay(this.x, this.y, this.angle, 'player');
            // 後座力效果 (簡單偏移)
            this.x -= Math.cos(this.angle) * 3;
            this.y -= Math.sin(this.angle) * 3;
        }
    }

    draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        
        // 玩家本體
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, this.width/2, 0, Math.PI*2);
        ctx.fill();
        
        // 槍管
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(0, -3, 25, 6);
        ctx.restore();
    }
}

class Enemy {
    constructor(x, y) {
        this.x = x; this.y = y;
        this.width = 24; this.height = 24;
        this.hp = 50; // 低TTK: 1-2 槍
        this.angle = 0;
        this.state = 'idle'; // idle, alert, fire
        this.lastShot = 0;
    }
    
    update(player, walls) {
        if(this.hp <= 0) return;
        
        const dist = MathUtils.distance(this, player);
        const hasLOS = MathUtils.hasLineOfSight(this, player, walls);
        
        if (dist < 400 && hasLOS) {
            this.state = 'alert';
            this.angle = Math.atan2(player.y - this.y, player.x - this.x);
            
            if (dist > 150) {
                this.x += Math.cos(this.angle) * 1.5;
                this.y += Math.sin(this.angle) * 1.5;
            } else {
                if (Date.now() - this.lastShot > 600) { // 敵人開火頻率
                    this.lastShot = Date.now();
                    shootRay(this.x, this.y, this.angle + (Math.random()-0.5)*0.1, 'enemy');
                }
            }
        } else {
            this.state = 'idle';
        }
    }
    
    draw(ctx) {
        if(this.hp <= 0) return;
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        
        ctx.fillStyle = '#ff003c';
        ctx.beginPath();
        ctx.arc(0, 0, this.width/2, 0, Math.PI*2);
        ctx.fill();
        
        ctx.fillStyle = '#333';
        ctx.fillRect(0, -3, 25, 6);
        ctx.restore();
    }
}

// --- 初始化資料 ---
Input.init();
const player = new Player(100, 100);
const walls = [
    new Wall(0, 0, VW, 20), new Wall(0, VH-20, VW, 20),
    new Wall(0, 0, 20, VH), new Wall(VW-20, 0, 20, VH),
    new Wall(200, 150, 200, 50), new Wall(500, 300, 50, 300),
    new Wall(VW - 400, 100, 30, 250), new Wall(150, 450, 200, 30)
];
const loots = [
    new Loot(300, 100, 5000), new Loot(515, 250, 12000), new Loot(VW - 350, 150, 8000)
];
const enemies = [
    new Enemy(400, 200), new Enemy(600, 400), new Enemy(VW - 200, 200)
];
const extrZone = new ExtracZone(VW - 150, VH - 150, 80);

// --- 射擊與特效處理 ---
function shootRay(x, y, angle, tag) {
    const startPoint = {x, y};
    // 創造一條極長的射線
    const dX = Math.cos(angle) * 2000;
    const dY = Math.sin(angle) * 2000;
    const ray = { a: startPoint, b: {x: x+dX, y: y+dY} };
    
    let closestDist = Infinity;
    let endPoint = ray.b;
    let hitTarget = null;
    
    // 找牆壁碰撞
    for (let w of walls) {
        for (let seg of w.getSegments()) {
            const hit = MathUtils.getIntersection(ray, seg);
            if (hit && hit.param < closestDist) {
                closestDist = hit.param;
                endPoint = hit;
            }
        }
    }
    
    // 找實體碰撞 (簡單將實體當作圓形/矩形檢查線段交點)
    let targets = tag === 'player' ? enemies : [player];
    for(let t of targets) {
        if(t.hp <= 0) continue;
        const dist = MathUtils.distance(startPoint, t);
        // 如果實體在射線方向附近，並且無牆擋住
        // 粗略判定：射線點到目標中心的距離如果小於玩家半徑
        const p2T_x = t.x - x, p2T_y = t.y - y;
        const pAngle = Math.atan2(p2T_y, p2T_x);
        let angleDiff = Math.abs(angle - pAngle);
        if (angleDiff > Math.PI) angleDiff = 2*Math.PI - angleDiff;
        
        if (dist < closestDist && angleDiff < 0.15) { // 大約命中範圍
            closestDist = dist;
            endPoint = {x: t.x, y: t.y};
            hitTarget = t;
        }
    }
    
    // 繪製彈道特效
    bullets.push({ start: {x,y}, end: endPoint, alpha: 1.0 });
    
    // 扣血
    if (hitTarget) {
        hitTarget.hp -= 50; // 硬核傷害
        if(tag === 'enemy') {
            hpBar.style.width = Math.max(0, player.hp) + '%';
            if (player.hp <= 0) {
                gameOver(false);
            }
        }
    }
}

// --- 渲染 FOV 戰術盲區 ---
function drawFOV(ctx, px, py, pAngle) {
    // 光線投射
    const segments = walls.flatMap(w => w.getSegments());
    const fovAngle = Math.PI * 0.7; // 126 度視野
    const rayCount = 120;
    const pts = [{x: px, y: py}];
    
    const startA = pAngle - fovAngle/2;
    for(let i=0; i<=rayCount; i++){
        const a = startA + (i/rayCount) * fovAngle;
        const dx = Math.cos(a)*2000, dy = Math.sin(a)*2000;
        const ray = {a: {x:px,y:py}, b: {x:px+dx, y:py+dy}};
        
        let minParam = Infinity;
        let intersectPt = ray.b;
        
        for(let seg of segments) {
            const hit = MathUtils.getIntersection(ray, seg);
            if(hit && hit.param < minParam) {
                minParam = hit.param;
                intersectPt = hit;
            }
        }
        pts.push(intersectPt);
    }
    
    // 繪製迷霧上的切口
    ctx.save();
    ctx.fillStyle = '#050508';
    ctx.fillRect(0,0,VW,VH); // 塗黑全場
    
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for(let i=1; i<pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.closePath();
    
    // 創建漸層邊緣讓視線軟化
    const rgbGrad = ctx.createRadialGradient(px, py, 0, px, py, 800);
    rgbGrad.addColorStop(0, 'rgba(0,0,0,1)');
    rgbGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rgbGrad;
    ctx.fill();
    
    ctx.restore();
}

function updateHUD() {
    ammoCount.innerText = player.ammo + ' / 30';
    lootValueLabel.innerText = '$' + player.lootValue;
}

function gameOver(win) {
    gameState = win ? 'win' : 'lose';
    gameOverOverlay.classList.remove('hidden');
    endTitle.innerText = win ? 'EXTRACTED' : 'KIA';
    endTitle.className = win ? 'win-title' : 'lose-title';
    endDesc.innerText = win ? `You escaped with $${player.lootValue} Global Credits.` : 'You have lost all your gear and loot.';
}

document.getElementById('restart-btn').addEventListener('click', () => {
    location.reload();
});

// --- 主迴圈 ---
function loop() {
    if (gameState !== 'playing') return;
    
    // 邏輯更新
    player.update(walls);
    Input.update();
    
    for (let e of enemies) e.update(player, walls);
    
    // 拾取邏輯
    for (let l of loots) {
        if (l.active && MathUtils.checkRectCollision(player, l)) {
            l.active = false;
            player.lootValue += l.value;
            statusMessage.innerText = `LOOT SECURED +$${l.value}`;
            statusMessage.style.color = '#00e5ff';
            updateHUD();
            setTimeout(()=> { statusMessage.innerText = 'DEPLOYED IN ZONE'; statusMessage.style.color = '#ff5e00'; }, 2000);
        }
    }
    
    // 撤離邏輯
    const distToZone = MathUtils.distance(player, extrZone);
    if (distToZone < extrZone.radius) {
        extrZone.triggered = true;
        extrZone.timer += 1000/60; // 粗估時間
        statusMessage.innerText = 'EXTRACTING... HOLD POSITION';
        statusMessage.style.color = '#00e5ff';
        if (extrZone.timer >= 5000) {
            gameOver(true);
        }
    } else {
        if(extrZone.triggered) {
            extrZone.triggered = false;
            extrZone.timer = 0;
            statusMessage.innerText = 'DEPLOYED IN ZONE';
            statusMessage.style.color = '#ff5e00';
        }
    }
    
    // 時間邏輯
    const now = Date.now();
    if (now - lastTime > 1000) {
        gameTime--;
        lastTime = now;
        const m = Math.floor(gameTime / 60).toString().padStart(2, '0');
        const s = (gameTime % 60).toString().padStart(2, '0');
        timerLabel.innerText = `${m}:${s}`;
        if(gameTime <= 0) gameOver(false);
    }
    
    // --- 繪製更新 ---
    ctx.clearRect(0,0,VW,VH);
    
    // 1. 繪製地上物 (永遠看得到撤離區)
    extrZone.draw(ctx);
    
    // 2. 使用 FOV 作為 Clipping Mask (戰術迷霧遮罩)
    // 為了效能與效果，我們先產生一個完整的 Offscreen Canvas 用法，或直接利用 Clipping
    ctx.save();
    ctx.beginPath();
    // 計算視野多邊形
    const segments = walls.flatMap(w => w.getSegments());
    const fovAngle = Math.PI * 0.75;
    const rayCount = 180;
    const startA = player.angle - fovAngle/2;
    ctx.moveTo(player.x, player.y);
    for(let i=0; i<=rayCount; i++){
        const a = startA + (i/rayCount) * fovAngle;
        const dx = Math.cos(a)*2000, dy = Math.sin(a)*2000;
        const ray = {a: {x:player.x,y:player.y}, b: {x:player.x+dx, y:player.y+dy}};
        let minP = Infinity; let intPt = ray.b;
        for(let seg of segments) {
            const hit = MathUtils.getIntersection(ray, seg);
            if(hit && hit.param < minP) { minP = hit.param; intPt = hit; }
        }
        ctx.lineTo(intPt.x, intPt.y);
    }
    ctx.closePath();
    ctx.clip(); // 啟動遮罩：後續只會畫在多邊形內
    
    // 畫出看見的東西
    // 網格地板 (增加空間感)
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for(let x=0; x<VW; x+=50) { ctx.moveTo(x,0); ctx.lineTo(x,VH); }
    for(let y=0; y<VH; y+=50) { ctx.moveTo(0,y); ctx.lineTo(VW,y); }
    ctx.stroke();

    for (let w of walls) w.draw(ctx);
    for (let l of loots) l.draw(ctx);
    for (let e of enemies) e.draw(ctx);
    
    player.draw(ctx);
    
    // 彈道特效 (需要在 clipping 內，但稍微發光)
    for (let i = bullets.length - 1; i >= 0; i--) {
        let b = bullets[i];
        ctx.strokeStyle = `rgba(255, 200, 0, ${b.alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(b.start.x, b.start.y);
        ctx.lineTo(b.end.x, b.end.y);
        ctx.stroke();
        b.alpha -= 0.1;
        if (b.alpha <= 0) bullets.splice(i, 1);
    }
    
    ctx.restore(); // 取消 Clipping Mask

    // 畫迷霧背景蓋上去的感覺，我們剛剛用 clipping 代表只畫可見區
    // 不可見區因為一開始 clearRect 所以會是黑底，剛好就是戰爭迷霧。
    
    // 畫自身 (玩家自己不論如何都看得到)
    player.draw(ctx);
    
    requestAnimationFrame(loop);
}

// 啟動
requestAnimationFrame(loop);
