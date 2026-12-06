/* Routie, live. Replaces the static Routie pictures with the same drawing as inline SVG, so Routie
   can blink and follow the pointer, and draws the planner's "finding routes" scene (Routie thinking
   beside a jeepney on the move).
   - Geometry is traced from assets/routie-default.png (600 x 600): body ellipse, eye whites r 90,
     pupils r 60, floating brows, short smile, notched block arrows. Same look as the PNGs.
   - Progressive: if this file fails to load, the original <img> stays exactly as it was.
   - The replacement keeps the img's id, classes, width/height and alt, so existing CSS and scripts
     (attention wiggle, talking bob) keep working. Load it as a classic script before script.js.
   - Motion stops under prefers-reduced-motion. Only on-screen Routies are updated. */
(function () {
    'use strict';
    if (window.CalzadaRoutie) return;
    var NS = 'http://www.w3.org/2000/svg';
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { }

    var C = { blue: '#1A8FFF', navy: '#0E2A47', accent: '#378ADD', chrome: '#E4EAF1', chrome2: '#C3CEDA', chrome3: '#8C9BAE', tire: '#161A21', glass: '#BFE0FF', gold: '#F2C250', red: '#E03820', amber: '#FFB547', sweat: '#22A8E0' };
    function r1(n) { return Math.round(n * 10) / 10; }

    // ---------- Routie ----------
    var RA = [[593, 371], [531, 341], [548, 365], [465, 388], [473, 422], [557, 399], [555, 429]];
    var S0 = [469, 405], A0 = Math.atan2(RA[0][1] - S0[1], RA[0][0] - S0[0]);
    var ARROW = RA.map(function (p) { var dx = p[0] - S0[0], dy = p[1] - S0[1], c = Math.cos(-A0), s = Math.sin(-A0); return [dx * c - dy * s, dx * s + dy * c]; });
    function arrow(x, y, deg, o) {
        o = o || {};
        var len = o.len || 1, a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        var pts = ARROW.map(function (p, i) {
            var lx = p[0], ly = o.flip ? -p[1] : p[1];
            if (i === 3 || i === 4) lx -= (len - 1) * 60;
            return r1(x + lx * c - ly * s) + ',' + r1(y + lx * s + ly * c);
        });
        return '<polygon points="' + pts.join(' ') + '"/>';
    }
    var EYES = [[173, 287], [426, 287]];
    function brow(left, lift, tilt) {
        var p = left ? [[123, 131], [165, 108], [214, 113]] : [[391, 113], [440, 108], [481, 131]];
        var cx = left ? 168 : 436, cy = 119, a = (left ? tilt : -tilt) * Math.PI / 180;
        var q = p.map(function (pt) { var dx = pt[0] - cx, dy = pt[1] - cy; return r1(cx + dx * Math.cos(a) - dy * Math.sin(a)) + ' ' + r1(cy - lift + dx * Math.sin(a) + dy * Math.cos(a)); });
        return '<path d="M' + q[0] + ' Q' + q[1] + ' ' + q[2] + '" stroke="#000" stroke-width="23" stroke-linecap="round" fill="none"/>';
    }
    var MOUTH = { smile: 'M254 379 Q296 393 340 380', small: 'M276 382 Q296 390 316 382', frown: 'M244 404 Q306 370 370 404' };
    var POSES = {
        hello: { look: [27, -14], arms: [[141, 395, 143.3], [469, 405, -15.3]] },
        think: { look: [22, -28], brow: [16, 0, 0], mouth: 'small', arms: [[141, 395, 143.3], [548, 250, -58, { flip: true, len: 0.8 }]], dots: true },
        oops: { look: [-24, -6], brow: [-4, -4, -12], mouth: 'frown', sweat: true, arms: [[118, 370, 56, { flip: true }], [480, 370, 124]] }
    };
    function routie(name, track) {
        var o = POSES[name] || POSES.hello, b = o.brow || [0, 0, 0], g = '';
        g += '<ellipse cx="292.5" cy="284.5" rx="274.5" ry="145.5" fill="' + C.blue + '"/>';
        g += brow(true, b[0], b[2]) + brow(false, b[1], b[2]);
        g += '<g class="czr-eyes">';
        EYES.forEach(function (e) {
            g += '<circle cx="' + e[0] + '" cy="' + e[1] + '" r="90" fill="#fff"/>';
            g += '<circle class="' + (track ? 'czr-pupil' : '') + '" data-cx="' + e[0] + '" data-cy="' + e[1] + '" data-lx="' + o.look[0] + '" data-ly="' + o.look[1] + '" cx="' + (e[0] + o.look[0]) + '" cy="' + (e[1] + o.look[1]) + '" r="60"/>';
        });
        g += '</g>';
        g += '<path d="' + MOUTH[o.mouth || 'smile'] + '" stroke="#000" stroke-width="' + (o.mouth === 'frown' ? 24 : 21) + '" stroke-linecap="round" fill="none"/>';
        g += o.arms.map(function (a) { return arrow(a[0], a[1], a[2], a[3]); }).join('');
        if (o.sweat) g += '<path fill="' + C.sweat + '" d="M535 158 C548 182 557 196 557 208 C557 220 547 228 535 228 C523 228 513 220 513 208 C513 196 522 182 535 158 Z"/>';
        if (o.dots) g += '<g class="czr-dots" fill="' + C.accent + '"><circle cx="560" cy="120" r="16"/><circle cx="610" cy="100" r="20"/><circle cx="668" cy="70" r="26"/></g>';
        return '<g class="czr-routie">' + g + '</g>';
    }

    // ---------- Jeepney (side view, front to the right) ----------
    function head(x, y) { return '<circle cx="' + x + '" cy="' + y + '" r="7.4" fill="#2E5582"/><path d="M' + (x - 11.5) + ' ' + (y + 21) + ' Q' + (x - 11.5) + ' ' + (y + 9) + ' ' + x + ' ' + (y + 9) + ' Q' + (x + 11.5) + ' ' + (y + 9) + ' ' + (x + 11.5) + ' ' + (y + 21) + ' Z" fill="#2E5582"/>'; }
    function horse(x, y, s) { return '<path transform="translate(' + x + ',' + y + ') scale(' + s + ')" fill="' + C.chrome3 + '" d="M-20 0 L-18 -14 L-22 -20 L-21 -30 L-6 -31 L6 -34 L10 -44 L13 -52 L16 -48 L24 -42 L23 -37 L16 -38 L14 -30 L18 -24 L24 -20 L20 -14 L12 -20 L6 -22 L6 -12 L8 0 L3 0 L1 -12 L-12 -12 L-14 0 Z"/>'; }
    function wheel(cx, cy, r) {
        var g = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + C.tire + '"/><circle cx="' + cx + '" cy="' + cy + '" r="' + r1(r * 0.56) + '" fill="' + C.chrome2 + '"/>';
        g += '<g class="czr-spin" style="transform-origin:' + cx + 'px ' + cy + 'px">';
        for (var i = 0; i < 5; i++) { var a = i * 72 * Math.PI / 180; g += '<circle cx="' + r1(cx + Math.cos(a) * r * 0.36) + '" cy="' + r1(cy + Math.sin(a) * r * 0.36) + '" r="' + r1(r * 0.07) + '" fill="' + C.chrome3 + '"/>'; }
        return g + '</g><circle cx="' + cx + '" cy="' + cy + '" r="' + r1(r * 0.18) + '" fill="' + C.chrome3 + '"/>';
    }
    function jeep() {
        var B = C.blue, s = [], i, x, RW = 140, FW = 516, WR = 35, WY = 265;
        s.push('<g class="czr-smoke">' + [0, 1, 2, 3].map(function (k) { return '<circle class="czr-puff czr-p' + k + '" cx="' + (30 - 6 * k) + '" cy="' + (262 - 3 * k) + '" r="' + r1(5 + k * 2.2) + '" fill="#CBD5E1"/>'; }).join('') + '</g>');
        s.push('<g class="czr-ride">');
        s.push('<rect x="34" y="258" width="22" height="5" rx="2.5" fill="' + C.chrome3 + '"/>');
        s.push('<path d="M58 134 L478 134 L478 262 L62 262 Q44 262 44 246 L44 146 Q44 134 58 134 Z" fill="' + B + '"/>');
        s.push('<rect x="58" y="144" width="366" height="36" rx="4" fill="' + C.navy + '"/>');
        [86, 124, 176, 214, 262, 300, 338, 390].forEach(function (hx) { s.push(head(hx, 156)); });
        for (x = 58; x <= 424; x += 61) s.push('<rect x="' + Math.min(x, 418) + '" y="142" width="6" height="40" fill="' + B + '"/>');
        s.push('<rect x="58" y="161" width="366" height="3" fill="' + C.chrome2 + '"/>');
        s.push('<rect x="44" y="182" width="434" height="12" fill="' + C.chrome + '"/><rect x="44" y="193" width="434" height="2" fill="' + C.chrome3 + '"/>');
        s.push('<path d="M44 222 C140 222 170 204 260 204 L478 204" stroke="' + C.chrome + '" stroke-width="4" fill="none"/><path d="M44 230 C150 230 176 212 266 212 L478 212" stroke="' + C.gold + '" stroke-width="2.5" fill="none"/>');
        s.push('<rect x="44" y="248" width="434" height="14" fill="' + C.chrome + '"/><rect x="44" y="228" width="7" height="14" rx="2" fill="' + C.red + '"/>');
        s.push('<rect x="48" y="140" width="4" height="104" rx="2" fill="' + C.chrome3 + '"/><rect x="28" y="262" width="40" height="6" rx="2" fill="' + C.chrome3 + '"/>');
        s.push('<rect x="424" y="134" width="54" height="128" fill="' + B + '"/><path d="M432 146 L470 146 L470 248 L432 248 Z" fill="' + C.navy + '"/>' + head(452, 158));
        s.push('<rect x="424" y="262" width="66" height="5" rx="2" fill="' + C.chrome3 + '"/>');
        s.push('<path d="M476 134 L492 134 L500 204 L478 204 Z" fill="' + C.chrome2 + '"/><path d="M480 140 L489 140 L495 198 L482 198 Z" fill="' + C.glass + '"/>');
        s.push('<path d="M34 124 Q34 116 44 116 L496 116 Q512 116 516 126 L516 134 L34 134 Z" fill="' + C.chrome + '" stroke="' + C.chrome2 + '" stroke-width="1.5"/><rect x="40" y="118" width="460" height="2.5" rx="1" fill="#fff"/><rect x="34" y="131" width="482" height="3" fill="' + C.chrome2 + '"/>');
        s.push('<rect x="60" y="104" width="340" height="4" rx="2" fill="' + C.chrome3 + '"/>');
        for (x = 68; x < 400; x += 48) s.push('<rect x="' + x + '" y="106" width="4" height="10" fill="' + C.chrome3 + '"/>');
        s.push('<path d="M478 204 L566 206 Q576 206 576 216 L576 246 L478 246 Z" fill="' + B + '"/>' + horse(548, 205, 0.62) + horse(566, 205, 0.62));
        s.push('<rect x="574" y="204" width="10" height="46" rx="2" fill="' + C.chrome3 + '"/><circle cx="584" cy="222" r="10" fill="' + C.chrome2 + '"/><circle cx="586" cy="222" r="6" fill="#FFF3B8"/>');
        s.push('<path d="M468 262 L472 244 Q474 236 484 236 L560 236 Q586 236 594 254 L596 262 Z" fill="' + B + '"/>');
        s.push('<rect x="584" y="252" width="22" height="12" rx="3" fill="' + C.chrome2 + '"/>');
        s.push('<path d="M' + (RW - WR - 6) + ' 262 A' + (WR + 6) + ' ' + (WR + 6) + ' 0 0 1 ' + (RW + WR + 6) + ' 262 Z" fill="' + C.tire + '"/>');
        s.push('<path d="M' + (RW - WR - 16) + ' 262 A' + (WR + 16) + ' ' + (WR + 16) + ' 0 0 1 ' + (RW + WR + 16) + ' 262 L' + (RW + WR + 6) + ' 262 A' + (WR + 6) + ' ' + (WR + 6) + ' 0 0 0 ' + (RW - WR - 6) + ' 262 Z" fill="' + C.chrome + '"/>');
        s.push('<path d="M' + (FW - WR - 6) + ' 262 A' + (WR + 6) + ' ' + (WR + 6) + ' 0 0 1 ' + (FW + WR + 6) + ' 262 Z" fill="' + C.tire + '"/>');
        s.push('</g>');
        s.push(wheel(RW, WY, WR) + wheel(FW, WY, WR));
        return '<g class="czr-jeep">' + s.join('') + '</g>';
    }

    // ---------- Styles (once) ----------
    function css() {
        if (document.getElementById('czr-style')) return;
        var st = document.createElement('style');
        st.id = 'czr-style';
        st.textContent = [
            '.czr-live{overflow:visible}',
            '.about-routie-avatar svg.czr-live{width:48px;height:48px;user-select:none}',
            '.chat-avatar svg.czr-live,.chat-header .bot-avatar svg.czr-live{width:100%;height:100%;max-width:var(--chat-avatar,34px);max-height:var(--chat-avatar,34px);display:block}',
            '.czr-eyes{transform-box:fill-box;transform-origin:center}',
            '.czr-eyes.czr-blink{animation:czrBlink .17s ease-in-out}',
            '@keyframes czrBlink{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.08)}}',
            '.czr-finding{display:flex;justify-content:center;padding:6px 0 2px}',
            '.czr-think-row{display:flex;justify-content:center;height:60px;margin:4px 0 6px}',
            '.czr-think-row svg{width:auto;height:100%}',
            '.czr-finding svg{display:block;width:100%;max-width:340px;height:auto}',
            '.czr-spin{transform-box:view-box;animation:czrSpin .7s linear infinite}',
            '@keyframes czrSpin{to{transform:rotate(360deg)}}',
            '.czr-ride{animation:czrRide .3s linear infinite}',
            '@keyframes czrRide{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.5px)}}',
            '.czr-road{animation:czrRoad .6s linear infinite}',
            '@keyframes czrRoad{to{stroke-dashoffset:40}}',
            '.czr-puff{transform-box:fill-box;transform-origin:center;opacity:0;animation:czrPuff .9s linear infinite}',
            '.czr-p1{animation-delay:-.22s}.czr-p2{animation-delay:-.45s}.czr-p3{animation-delay:-.67s}',
            '@keyframes czrPuff{0%{transform:translate(0,0) scale(.6);opacity:.85}100%{transform:translate(-30px,-14px) scale(1.9);opacity:0}}',
            '.czr-dots circle{transform-box:fill-box;transform-origin:center;animation:czrDot 1.2s ease-in-out infinite}',
            '.czr-dots circle:nth-child(2){animation-delay:.15s}.czr-dots circle:nth-child(3){animation-delay:.3s}',
            '@keyframes czrDot{0%,100%{transform:translateY(0);opacity:.45}40%{transform:translateY(-14px);opacity:1}}',
            '@media (prefers-reduced-motion: reduce){.czr-eyes.czr-blink,.czr-spin,.czr-ride,.czr-road,.czr-dots circle{animation:none}.czr-puff{animation:none;opacity:.6}}'
        ].join('\n');
        (document.head || document.documentElement).appendChild(st);
    }

    // ---------- Live pictures ----------
    var live = [];
    // DyipTok-icon.png draws Routie at 0.898 scale, shifted; this viewBox puts the SVG in the same spot
    var VB = { default: '0 0 600 600', dyiptok: '-25.4 -60.4 668.2 668.2' };
    function makeSvg(img, pose) {
        var svg = document.createElementNS(NS, 'svg');
        var src = img.getAttribute('src') || '';
        svg.setAttribute('viewBox', /DyipTok/i.test(src) ? VB.dyiptok : VB.default);
        ['id', 'class', 'width', 'height', 'style'].forEach(function (k) { var v = img.getAttribute(k); if (v != null) svg.setAttribute(k, v); });
        svg.classList.add('czr-live');
        var alt = img.getAttribute('alt');
        if (alt) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', alt); }
        else svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.innerHTML = routie(pose, true);
        return svg;
    }
    function upgradeImg(img, pose) {
        if (!img || img.dataset.czrDone || !img.parentNode) return;
        img.dataset.czrDone = '1';
        try {
            var svg = makeSvg(img, pose);
            img.parentNode.replaceChild(svg, img);
            live.push(svg);
            scheduleBlink(svg);
        } catch (e) { /* keep the image */ }
    }
    function upgradeBox(el) {
        if (!el || el.dataset.czrDone) return;
        el.dataset.czrDone = '1';
        var pose = el.getAttribute('data-routie') || 'hello';
        var svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', pose === 'oops' ? '0 70 600 430' : '0 40 700 440');
        svg.setAttribute('class', 'czr-live');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '100%');
        svg.setAttribute('height', '100%');
        svg.innerHTML = routie(pose, true);
        el.appendChild(svg);
        live.push(svg);
        scheduleBlink(svg);
    }
    function scene(el) {
        if (!el || el.dataset.czrDone) return;
        el.dataset.czrDone = '1';
        var svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '0 0 1000 300');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        var road = '<line x1="0" y1="291" x2="1000" y2="291" stroke="#D6E4F3" stroke-width="3"/><line class="czr-road" x1="0" y1="291" x2="1000" y2="291" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="18 22"/>';
        svg.innerHTML = road + '<g transform="translate(60,21) scale(0.9)">' + jeep() + '</g>' + '<g transform="translate(640,96) scale(0.42)">' + routie('think', false) + '</g>';
        el.appendChild(svg);
        var eyes = svg.querySelector('.czr-eyes');
        if (eyes) scheduleBlink(svg);
    }

    // Blinking: each Routie on its own random rhythm, sometimes a double blink
    function scheduleBlink(svg) {
        if (reduce) return;
        var t = 1800 + Math.random() * 3800;
        setTimeout(function () {
            if (!svg.isConnected) return;
            var eyes = svg.querySelector('.czr-eyes');
            if (eyes && onScreen(svg)) {
                blink(eyes);
                if (Math.random() < 0.25) setTimeout(function () { blink(eyes); }, 260);
            }
            scheduleBlink(svg);
        }, t);
    }
    function blink(eyes) { eyes.classList.remove('czr-blink'); void eyes.getBBox(); eyes.classList.add('czr-blink'); }
    function onScreen(el) {
        var r = el.getBoundingClientRect();
        return r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    }

    // Eyes follow the pointer; with no pointer (phones) they look around now and then
    var px = null, py = null, lastMove = 0, raf = 0;
    function aim() {
        raf = 0;
        live = live.filter(function (s) { return s.isConnected; });
        live.forEach(function (svg) {
            if (!onScreen(svg)) return;
            svg.querySelectorAll('.czr-pupil').forEach(function (p) {
                var cx = +p.getAttribute('data-cx'), cy = +p.getAttribute('data-cy');
                var m = p.getScreenCTM(); if (!m) return;
                var nx, ny;
                if (px == null) { nx = cx + +p.getAttribute('data-lx'); ny = cy + +p.getAttribute('data-ly'); }
                else {
                    var sx = m.a * cx + m.c * cy + m.e, sy = m.b * cx + m.d * cy + m.f;
                    var dx = px - sx, dy = py - sy, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 220) * 28 / d;
                    nx = cx + dx * k; ny = cy + dy * k;
                }
                p.setAttribute('cx', r1(nx)); p.setAttribute('cy', r1(ny));
            });
        });
    }
    function want() { if (!raf) raf = requestAnimationFrame(aim); }
    window.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        px = e.clientX; py = e.clientY; lastMove = Date.now(); want();
    }, { passive: true });
    document.addEventListener('mouseleave', function () { px = null; want(); });
    if (!reduce) setInterval(function () {
        if (Date.now() - lastMove < 4000 || !live.length) return;
        if (Math.random() < 0.4) { px = null; }
        else { px = Math.random() * innerWidth; py = Math.random() * innerHeight * 0.6; }
        want();
    }, 2600);

    // ---------- Wiring ----------
    var SELECTORS = [
        'img.chat-pill-avatar',
        '.chat-header img[src*="DyipTok"]',
        '.about-routie-avatar img',
        'img#feedbackRoutieImg'
    ];
    function scan(root) {
        if (!root || !root.querySelectorAll) return;
        root.querySelectorAll(SELECTORS.join(',')).forEach(function (img) { upgradeImg(img, 'hello'); });
        root.querySelectorAll('[data-routie]').forEach(upgradeBox);
        root.querySelectorAll('[data-routie-scene]').forEach(scene);
    }
    function start() {
        try {
            css();
            scan(document);
            want();
            // The planner adds its loading scene later
            new MutationObserver(function (list) {
                list.forEach(function (m) {
                    m.addedNodes.forEach(function (n) {
                        if (n.nodeType !== 1) return;
                        if (n.matches && (n.matches('[data-routie-scene],[data-routie]'))) { n.hasAttribute('data-routie-scene') ? scene(n) : upgradeBox(n); }
                        if (n.querySelector && n.querySelector('[data-routie-scene],[data-routie]')) scan(n);
                    });
                });
            }).observe(document.body, { childList: true, subtree: true });
        } catch (e) { /* never break the page */ }
    }
    window.CalzadaRoutie = { routie: routie, jeep: jeep, scan: scan };
    // Run now (the script sits at the end of <body>, before script.js) so the page's own scripts see the SVG
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
