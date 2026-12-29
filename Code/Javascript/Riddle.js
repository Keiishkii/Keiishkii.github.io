/* Riddle.js  (styles: Lesson.css, needs Deck Panel.js loaded first)
 *
 * The Riddle view of a lesson: a starter to leave up on the board, on the same dark panel as the slides. Beside the
 * words is a question mark made of halftone dots. Revealing the answer turns the dots into a picture of it.
 *
 *   <section class="page_section riddle_only lesson_riddle" data-riddle="map">      the picture: see PICTURES below
 *       <canvas></canvas>
 *       <button data-riddle-reveal>Reveal the answer</button>
 *       <p data-riddle-answer hidden>...</p>
 *   </section>
 *
 * A new riddle needs its own picture: a function that says what each dot becomes, and maybe one that draws over the
 * top. With moves, the dots are worked out again every frame, from the time in seconds.
 * Visitors who prefer reduced motion get the picture straight away.
 */
(function () {
    'use strict';

    var SIZE = 640;                 // the picture's own size, in its own units
    var GAP = 16;                   // between dots
    var TURN = 1500;                // ms for the dots to become the picture
    var OPEN = 900;                 // ms for the panel to grow into place
    var MINT = [65, 192, 144];

    var root = document.documentElement;
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var PICTURES = { map: { dot: mapDot, over: mapOver }, fire: { dot: fireDot, moves: true }, shadow: { dot: shadowDot, moves: true },
        orange: { dot: orangeDot, moves: true }, brush: { dot: brushDot, moves: true } };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function clamp(value) { return Math.max(0, Math.min(1, value)); }
    function smooth(value) { value = clamp(value); return value * value * (3 - 2 * value); }

    function init() {
        var section = document.querySelector('[data-riddle]');
        if (!section) { return; }

        var canvas = section.querySelector('canvas');
        var pen = canvas.getContext('2d');
        var button = section.querySelector('[data-riddle-reveal]');
        var answer = section.querySelector('[data-riddle-answer]');
        var picture = PICTURES[section.getAttribute('data-riddle')];
        var panel = window.createDeckPanel(document.getElementById('content_container'));
        var question = button.textContent;
        var dots = [];
        var turned = 0;             // 0 is the question mark, 1 the picture
        var revealed = false;
        var showing = false;
        var frame = 0;
        var last = 0;

        canvas.width = canvas.height = SIZE * 1.6;
        pen.scale(1.6, 1.6);
        build();
        // The question mark is drawn again once the site's font has arrived
        if (document.fonts && document.fonts.load) { document.fonts.load('700 100px "Space Grotesk"').then(function () { build(); draw(); }); }

        button.addEventListener('click', function () {
            revealed = !revealed;
            update();
            if (reducedMotion) { turned = revealed ? 1 : 0; draw(); }
        });
        document.addEventListener('viewmodechange', check);
        check();

        function update() {
            answer.hidden = !revealed;
            button.textContent = revealed ? 'Hide' : question;
            section.classList.toggle('is_revealed', revealed);
        }

        // Turns on and off with the view
        function check(event) {
            var now = root.getAttribute('data-view') === 'riddle';
            if (now === showing) { return; }
            showing = now;
            cancelAnimationFrame(frame);
            if (!now) { panel.hide(); return; }

            // The panel fades in with the page, or grows if there is no fade: not both
            var grow = !reducedMotion && !(event && event.detail.faded);
            panel.show(grow ? 0.45 : 1);
            draw();
            if (reducedMotion) { return; }
            if (grow) { panel.animate([{ to: 1, duration: OPEN }]); }
            last = performance.now();
            frame = requestAnimationFrame(step);
        }

        function step(now) {
            var passed = Math.min(60, now - last);
            last = now;
            turned = clamp(turned + (revealed ? 1 : -1) * passed / TURN);
            if (!root.classList.contains('content_hidden')) { draw(now / 1000); }
            frame = requestAnimationFrame(step);
        }

        function build() {
            var mark = questionMark();
            dots = [];
            for (var row = 0, y = GAP / 2; y < SIZE; y += GAP / 2, row++) {
                for (var x = row % 2 ? GAP : GAP / 2; x < SIZE; x += GAP) {
                    var far = Math.sqrt(Math.pow(x - SIZE / 2, 2) + Math.pow(y - SIZE / 2, 2)) / (SIZE / 2);
                    dots.push({ x: x, y: y, far: far, before: mark(x, y), after: picture.dot(x / SIZE, y / SIZE, 0) });
                }
            }
        }

        function draw(time) {
            time = time || 0;
            pen.clearRect(0, 0, SIZE, SIZE);
            dots.forEach(function (dot) {
                if (picture.moves && turned) { dot.after = picture.dot(dot.x / SIZE, dot.y / SIZE, time); }
                // The change spreads out from the middle
                var t = smooth(turned * 1.9 - dot.far * 0.64);
                var swell = reducedMotion ? 1 : 1 + 0.1 * Math.sin(time * 1.3 + dot.x / 90 + dot.y / 70);
                var before = dot.before ? 5.6 * dot.before * swell : 1.1;
                var radius = before + (dot.after.size - before) * t;
                if (radius < 0.3) { return; }
                var from = dot.before ? MINT : [39, 58, 49];
                pen.fillStyle = 'rgb(' + from.map(function (part, i) { return Math.round(part + (dot.after.colour[i] - part) * t); }).join() + ')';
                pen.beginPath();
                pen.arc(dot.x, dot.y, radius, 0, 6.2832);
                pen.fill();
            });
            if (picture.over) { picture.over(pen, turned); }
        }
    }

    // How much of a question mark covers a point, from 0 to 1
    function questionMark() {
        var canvas = document.createElement('canvas');
        canvas.width = canvas.height = SIZE;
        var pen = canvas.getContext('2d', { willReadFrequently: true });
        pen.font = '700 ' + SIZE * 0.92 + 'px "Space Grotesk", sans-serif';
        pen.textAlign = 'center';
        var box = pen.measureText('?');
        pen.fillText('?', SIZE / 2, SIZE / 2 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
        var data = pen.getImageData(0, 0, SIZE, SIZE).data;
        return function (x, y) { return data[(Math.round(y) * SIZE + Math.round(x)) * 4 + 3] / 255; };
    }

    /* ---------- the map ---------- */

    // Everything is placed from 0 to 1, across and down
    var RIVERS = [
        [[0.50, 0.40], [0.42, 0.50], [0.47, 0.60], [0.38, 0.70], [0.36, 0.95]],
        [[0.58, 0.36], [0.66, 0.42], [0.72, 0.40], [0.80, 0.47], [0.98, 0.47]]
    ].map(curve);
    var CITIES = [[0.27, 0.56], [0.57, 0.70], [0.66, 0.25]];
    var LABELS = [['Cities', 0.60, 0.705], ['Forests', 0.27, 0.27], ['Rivers', 0.68, 0.485]];

    function height(x, y) {
        var far = Math.sqrt(Math.pow((x - 0.5) * 1.02, 2) + Math.pow((y - 0.5) * 1.12, 2));
        return 0.82 + (noise(x * 5 + 2, y * 5 + 9) - 0.5) * 0.75 - far * 1.75;
    }

    function mapDot(x, y) {
        var land = height(x, y);
        if (land < 0.2) { return { size: 1.3, colour: [39, 70, 62] }; }                         // sea
        if (RIVERS.some(function (river) { return river.some(function (at) { return Math.abs(at[0] - x) + Math.abs(at[1] - y) < 0.02; }); })) {
            return { size: 0, colour: MINT };
        }
        var trees = noise(x * 6 + 40, y * 6 + 11) - Math.sqrt(Math.pow(x - 0.33, 2) + Math.pow(y - 0.3, 2)) * 1.5 + 0.16;
        if (trees > 0.42) { return { size: 5.7, colour: [38, 138, 101] }; }
        return { size: 2.2 + clamp((land - 0.2) / 0.6) * 3, colour: [140, 171, 153] };           // higher ground, bigger dots
    }

    function mapOver(pen, turned) {
        var drawn = smooth((turned - 0.55) / 0.35);
        if (!drawn) { return; }

        // Rivers run from the hills to the sea
        pen.lineWidth = 5;
        pen.lineCap = pen.lineJoin = 'round';
        pen.strokeStyle = '#7fd6e0';
        RIVERS.forEach(function (river) {
            var end = Math.max(2, Math.round(river.length * drawn));
            pen.beginPath();
            for (var i = 0; i < end && (i < 3 || height(river[i][0], river[i][1]) > 0.2); i++) {
                pen.lineTo(river[i][0] * SIZE, river[i][1] * SIZE);
            }
            pen.stroke();
        });

        var arrived = smooth((turned - 0.75) / 0.25);
        pen.globalAlpha = arrived;
        CITIES.forEach(function (city) {
            pen.beginPath();
            pen.arc(city[0] * SIZE, city[1] * SIZE, 13, 0, 6.2832);
            pen.fillStyle = '#050706';
            pen.fill();
            pen.lineWidth = 3;
            pen.strokeStyle = '#f5f5f5';
            pen.stroke();
            pen.beginPath();
            pen.arc(city[0] * SIZE, city[1] * SIZE, 5, 0, 6.2832);
            pen.fillStyle = '#f5f5f5';
            pen.fill();
        });

        pen.font = '600 22px "Space Grotesk", sans-serif';
        pen.textBaseline = 'middle';
        LABELS.forEach(function (label) {
            var x = label[1] * SIZE;
            var y = label[2] * SIZE;
            pen.fillStyle = 'rgba(5,7,6,0.88)';
            pen.fillRect(x, y - 17, pen.measureText(label[0]).width + 22, 34);
            pen.fillStyle = '#f5f5f5';
            pen.fillText(label[0], x + 11, y + 1);
        });
        pen.globalAlpha = 1;
    }

    /* ---------- the fire ---------- */

    // Made as in the lesson's last task: a still flame, sampled at a point that rising noise has pushed around
    function fireDot(x, y, time) {
        var up = 1 - y;
        var push = Math.min(1, up * 1.6) * 0.27;            // the bottom holds still
        x += (noise(x * 4 + 3, y * 4 + time * 1.5) - 0.5) * push;
        up += (noise(x * 4 + 31, y * 4 + time * 1.5) - 0.5) * push * 0.8;

        var v = (up - 0.06) / 0.86;
        if (v <= 0 || v >= 1) { return { size: 1.1, colour: [39, 58, 49] }; }
        var reach = 0.47 * Math.pow(v, 0.35) * Math.pow(1 - v, 0.8);
        var heat = (1 - Math.abs(x - 0.5) / reach) * (1.2 - v * 0.55);
        if (heat <= 0) { return { size: 1.1, colour: [39, 58, 49] }; }
        return { size: 2.6 + clamp(heat * 3) * 3.1, colour: heatColour(clamp(heat * 1.15)) };
    }

    // Deep red at the edge, through orange, to pale yellow in the middle
    var HEAT = [[150, 38, 24], [232, 92, 36], [255, 170, 60], [255, 236, 170]];

    function heatColour(heat) {
        var at = Math.min(HEAT.length - 1.001, heat * (HEAT.length - 1));
        var low = Math.floor(at);
        return HEAT[low].map(function (part, i) { return part + (HEAT[low + 1][i] - part) * (at - low); });
    }

    /* ---------- the shadow ---------- */

    var FEET = 0.66;                // where the person stands, from 0 to 1 down the picture
    var TALL = 0.46;

    // A person in front of a low sun, which drifts from side to side. Their shadow swings the other way
    function shadowDot(x, y, time) {
        var drift = Math.sin(time * 0.6 + 0.9);
        var sun = Math.sqrt(Math.pow(x - 0.5 - drift * 0.3, 2) + Math.pow(y - 0.2, 2));

        if (person(x - 0.5, (FEET - y) / TALL)) {
            var lit = clamp(0.5 + (x - 0.5) * drift * 9);           // brighter on the side by the sun
            return { size: 5.4, colour: [38 + 102 * lit, 138 + 92 * lit, 101 + 89 * lit] };
        }
        if (y > FEET - 0.03) {
            var along = (y - FEET) / 0.3;                           // from the feet to the top of the shadow's head
            if (person((x - 0.5 + drift * 0.36 * along) / (1 + 0.25 * along), along)) { return { size: 1, colour: [39, 58, 49] }; }
            return { size: 3 + clamp(along) * 1.6, colour: [140, 171, 153] };
        }
        if (sun < 0.085) { return { size: 5.8, colour: [255, 236, 170] }; }
        return { size: 1.1 + clamp(1 - (sun - 0.085) / 0.14) * 2, colour: sun < 0.225 ? [255, 170, 60] : [39, 58, 49] };
    }

    // Whether a point is on the person: across from their middle, and up from their feet (0) to the top of their head (1)
    function person(across, up) {
        var side = Math.abs(across);
        if (up < 0 || up > 1) { return false; }
        if (Math.pow(side / 0.062, 2) + Math.pow((up - 0.865) / 0.135, 2) < 1) { return true; }     // head
        if (up > 0.38 && up < 0.72) { return side < 0.075 || (side > 0.092 && side < 0.13); }        // body and arms
        return up <= 0.38 && side > 0.014 && side < 0.07;                                           // legs
    }

    /* ---------- the orange ---------- */

    var EMPTY = { size: 1.1, colour: [39, 58, 49] };
    var PIECES = 6;                 // of peel

    // An orange that slowly turns, over its own peel cut into pieces and laid out: a sphere, and its unwrapped surface
    function orangeDot(x, y, time) {
        var across = (x - 0.5) / 0.27, up = (0.36 - y) / 0.27;
        var out = across * across + up * up;
        if (out < 1) {
            var near = Math.sqrt(1 - out);
            var turn = Math.atan2(across, near) / 6.2832 + time * 0.05;
            var light = clamp(0.25 + 0.8 * (-across * 0.45 + up * 0.6 + near * 0.65));
            var seam = Math.abs(turn * PIECES - Math.round(turn * PIECES)) * Math.sqrt(1 - up * up) < 0.035;
            return { size: seam ? 2.8 : 3.6 + light * 2.2, colour: peel(light) };
        }
        if (Math.pow((x - 0.57) / 0.075, 2) + Math.pow((y - 0.075 + (x - 0.57) * 0.35) / 0.026, 2) < 1) { return { size: 5.4, colour: MINT }; }    // leaf

        // The pieces of peel, which spread apart and close up again
        var spread = 0.128 + 0.018 * Math.sin(time * 0.9);
        var piece = Math.round((x - 0.5) / spread - 0.5) + 0.5;
        var along = (y - 0.83) / 0.15;
        if (Math.abs(piece) < PIECES / 2 && Math.abs(along) < 1 && Math.abs(x - 0.5 - piece * spread) < 0.06 * Math.cos(along * 1.5708)) {
            return { size: 5.2, colour: peel(0.75 - along * 0.25) };
        }
        return EMPTY;
    }

    function peel(light) { return [150 + 105 * light, 62 + 108 * light, 20 + 40 * light]; }

    /* ---------- the paintbrush ---------- */

    var PAINTS = [[232, 92, 36], [255, 190, 70], [65, 192, 144], [84, 150, 235], [214, 96, 176]];

    // A brush that paints a wavy line, back and forth, in new colours each time
    function brushDot(x, y, time) {
        var strokes = time / 3.6 + 0.6;
        var count = Math.floor(strokes);
        var right = count % 2 === 0;                            // which way it is going
        var tip = 0.1 + 0.6 * (right ? smooth(strokes - count) : 1 - smooth(strokes - count));

        // The brush leans to the right. Along it from the tip, and out to the side
        var over = x - tip, above = wave(tip) - y;
        var along = over * 0.4 + above * 0.9165;
        var side = Math.abs(over * 0.9165 - above * 0.4);
        if (along > 0 && along < 0.17 && side < 0.05 * Math.sqrt(Math.sin(Math.min(1, along / 0.12) * 1.5708))) {
            return { size: 5.5, colour: along < 0.1 ? paint(tip, count) : [222, 196, 150] };             // hair
        }
        if (along >= 0.17 && along < 0.25 && side < 0.047) { return { size: 5.5, colour: [205, 214, 212] }; }
        if (along >= 0.25 && along < 0.68 && side < 0.043 - (along - 0.25) * 0.05) { return { size: 5.5, colour: [38, 138, 101] }; }

        // The paint: this stroke's colours where the brush has been, and the last stroke's where it hasn't yet
        if (x > 0.05 && x < 0.76 && Math.abs(y - wave(x)) < 0.055) {
            var painted = right ? x < tip : x > tip;
            return { size: 5.4, colour: paint(x, painted ? count : count - 1) };
        }
        return EMPTY;
    }

    function wave(x) { return 0.82 + 0.055 * Math.sin(x * 11); }

    function paint(x, stroke) {
        var at = x * 3 + (stroke + 5) * 2;
        var low = Math.floor(at), t = smooth((at - low) * 1.6 - 0.3);
        var from = PAINTS[low % PAINTS.length], to = PAINTS[(low + 1) % PAINTS.length];
        return from.map(function (part, i) { return part + (to[i] - part) * t; });
    }

    // A smooth line through a few points
    function curve(points) {
        var line = [];
        for (var i = 0; i < points.length - 1; i++) {
            var a = points[i - 1] || points[i], b = points[i], c = points[i + 1], d = points[i + 2] || c;
            for (var t = 0; t < 1; t += 0.05) { line.push([along(a[0], b[0], c[0], d[0], t), along(a[1], b[1], c[1], d[1], t)]); }
        }
        return line;
    }

    function along(a, b, c, d, t) {
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    }

    // The same kind of noise as the lesson is about
    function noise(x, y) { return layer(x, y) * 0.65 + layer(x * 2 + 17, y * 2 + 5) * 0.35; }

    function layer(x, y) {
        var left = Math.floor(x), top = Math.floor(y), u = smooth(x - left), v = smooth(y - top);
        var above = random(left, top) * (1 - u) + random(left + 1, top) * u;
        var below = random(left, top + 1) * (1 - u) + random(left + 1, top + 1) * u;
        return above * (1 - v) + below * v;
    }

    function random(x, y) {
        var value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
        return value - Math.floor(value);
    }
})();
