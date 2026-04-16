// ==========================================
// engine.js - 原型底層物理與控制系統
// 處理：輸入監聽、2D 碰撞判定、Raycasting 視線演算
// ==========================================

const Input = {
    keys: {},
    mouse: { x: 0, y: 0, leftDown: false, justClicked: false },
    init() {
        window.addEventListener('keydown', e => this.keys[e.key.toLowerCase()] = true);
        window.addEventListener('keyup', e => this.keys[e.key.toLowerCase()] = false);
        window.addEventListener('mousemove', e => {
            this.mouse.x = e.clientX;
            this.mouse.y = e.clientY;
        });
        window.addEventListener('mousedown', e => { 
            if (e.button === 0) {
                this.mouse.leftDown = true;
                this.mouse.justClicked = true;
            }
        });
        window.addEventListener('mouseup', e => { 
            if (e.button === 0) {
                this.mouse.leftDown = false; 
            }
        });
    },
    update() {
        this.mouse.justClicked = false; // 每幀重置
    }
};

const MathUtils = {
    distance(p1, p2) {
        return Math.hypot(p2.x - p1.x, p2.y - p1.y);
    },
    
    // AABB 矩形碰撞判定
    checkRectCollision(r1, r2) {
        return r1.x < r2.x + r2.width &&
               r1.x + r1.width > r2.x &&
               r1.y < r2.y + r2.height &&
               r1.y + r1.height > r2.y;
    },

    // 射線與線段交點演算 (用於 FOV 與子彈判定)
    // ray: {a: point, b: point (direction point)}
    // segment: {a: point, b: point}
    getIntersection(ray, segment) {
        const r_px = ray.a.x, r_py = ray.a.y;
        const r_dx = ray.b.x - ray.a.x, r_dy = ray.b.y - ray.a.y;
        
        const s_px = segment.a.x, s_py = segment.a.y;
        const s_dx = segment.b.x - segment.a.x, s_dy = segment.b.y - segment.a.y;
        
        const r_mag2 = r_dx*r_dx + r_dy*r_dy;
        if(r_mag2 === 0) return null;

        const T2 = r_dx*s_dy - r_dy*s_dx;
        if (T2 === 0) return null; // 線段平行
        
        const T1 = (s_px - r_px)*s_dy - (s_py - r_py)*s_dx;
        const U = (s_px - r_px)*r_dy - (s_py - r_py)*r_dx;
        
        const t = T1 / T2; 
        const u = U / T2;
        
        if (t > 0 && u >= 0 && u <= 1) { 
            return {
                x: r_px + r_dx * t,
                y: r_py + r_dy * t,
                param: t // 距離參數
            };
        }
        return null;
    },

    // 視線檢測 (Line of Sight)
    // 檢查兩點之間是否被牆壁阻擋
    hasLineOfSight(p1, p2, walls) {
        const ray = { a: p1, b: p2 };
        const seg = { a: p1, b: p2 }; // 作為線段限制長度
        let maxParam = 1.0; 
        for (let wall of walls) {
            for (let border of wall.getSegments()) {
                const intersect = this.getIntersection(ray, border);
                if (intersect && intersect.param < maxParam) {
                    return false; // 中間有牆壁
                }
            }
        }
        return true;
    }
};
