/* Shader Demos.js  (styles: Lesson.css)
 *
 * Small live pictures for the shader lessons, drawn on a 2D canvas: they show what a vertex shader does to a mesh,
 * without needing Unity. Each only draws while it can be seen, and holds still for visitors who prefer reduced motion.
 *
 *   <div data-demo="<name>">
 *       <canvas width="640" height="480" role="img" aria-label="..."></canvas>
 *       <input type="range" data-demo-input="<setting>" ...>       optional sliders, which change a setting
 *       <span data-demo-output></span>                             optional readout
 *   </div>
 *
 *   crystal    height, speed: floats up and down.  offset: moved by hand instead
 *   waves      height, scale, speed: a flat plane moved by noise
 *   noise      the noise itself, seen from above; with a readout, a point that samples it
 */
(function () {
    'use strict';

    var LIGHT = normalise([-0.45, 0.8, 0.5]);
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var root = document.documentElement;
    var DEMOS = { crystal: crystal, waves: waves, noise: noisePicture };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        var demos = Array.prototype.map.call(document.querySelectorAll('[data-demo]'), function (node) {
            var canvas = node.querySelector('canvas');
            var demo = {
                canvas: canvas,
                pen: canvas.getContext('2d'),
                section: canvas.closest('.page_section'),
                draw: DEMOS[node.getAttribute('data-demo')],
                settings: {},
                output: node.querySelector('[data-demo-output]'),
                pointer: null,
                time: 0.8,          // a good-looking moment, for when it holds still
                stale: true
            };
            Array.prototype.forEach.call(node.querySelectorAll('[data-demo-input]'), function (input) {
                function read() {
                    demo.settings[input.getAttribute('data-demo-input')] = Number(input.value);
                    demo.stale = true;
                }
                input.addEventListener('input', read);
                // Hand the arrow keys back to the slides once a slider is let go
                input.addEventListener('pointerup', function () { input.blur(); });
                read();
            });
            canvas.addEventListener('pointermove', function (event) {
                var box = canvas.getBoundingClientRect();
                demo.pointer = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
                demo.stale = true;
            });
            canvas.addEventListener('pointerleave', function () { demo.pointer = null; });
            return demo;
        });
        if (!demos.length) { return; }

        var last = performance.now();
        requestAnimationFrame(function step(now) {
            var passed = Math.min(0.1, (now - last) / 1000);
            last = now;
            // Slides on the move are left alone, so that the transition stays smooth
            var moving = !!document.querySelector('.page_section.is_leaving');
            demos.forEach(function (demo) {
                if (!demo.stale && (moving || reducedMotion)) { return; }
                if (!isShown(demo)) { return; }
                if (!reducedMotion && !moving) { demo.time += passed; }
                demo.stale = false;
                demo.pen.clearRect(0, 0, demo.canvas.width, demo.canvas.height);
                demo.draw(demo.pen, demo.canvas.width, demo.canvas.height, demo);
            });
            requestAnimationFrame(step);
        });
    }

    function isShown(demo) {
        if (root.classList.contains('content_hidden')) { return false; }
        if (root.classList.contains('deck_on')) { return demo.section.classList.contains('is_current'); }
        var box = demo.canvas.getBoundingClientRect();
        return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight;
    }

    function setting(demo, name, fallback) {
        return demo.settings[name] === undefined ? fallback : demo.settings[name];
    }

    /* ---------- crystal ---------- */

    // The mesh, in object space: a ring of six with a point above and below
    var RING = 6;
    var CRYSTAL = [[0, 1.25, 0], [0, -1.25, 0]];
    for (var i = 0; i < RING; i++) {
        var angle = i / RING * Math.PI * 2;
        CRYSTAL.push([Math.cos(angle) * 0.62, 0.3, Math.sin(angle) * 0.62]);
    }

    function crystal(pen, width, height, demo) {
        var byHand = demo.settings.offset !== undefined;
        var offset = byHand ? demo.settings.offset : Math.sin(demo.time * setting(demo, 'speed', 2)) * setting(demo, 'height', 0.4);
        var view = camera(width, height * 0.54, height * 0.235, 0.6, 0.32);

        ground(pen, view);
        shadow(pen, view, offset);

        // The vertex shader: the same amount is added to the y of every vertex
        var moved = CRYSTAL.map(function (vertex) { return [vertex[0], vertex[1] + offset, vertex[2]]; });
        if (byHand && Math.abs(offset) > 0.02) { outline(pen, view, CRYSTAL); }

        moved.forEach(function (vertex) { dot(pen, view(vertex), 4, '#d7e0db'); });     // the faces cover the far ones
        for (var side = 0; side < RING; side++) {
            var a = moved[2 + side];
            var b = moved[2 + (side + 1) % RING];
            face(pen, view, [moved[0], b, a]);
            face(pen, view, [moved[1], a, b]);
        }
        // The pivot: the object itself hasn't moved
        axes(pen, view);
    }

    function face(pen, view, corners) {
        var normal = normalise(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0])));
        if (view.depth(normal) >= 0) { return; }       // facing away
        var light = 0.28 + 0.72 * Math.max(0, normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2]);
        polygon(pen, corners.map(view));
        pen.fillStyle = 'rgba(' + [65, 192, 144].map(function (part) { return Math.round(part * light); }).join() + ',0.9)';
        pen.fill();
        pen.strokeStyle = '#a2c0b5';
        pen.lineWidth = 1.5;
        pen.stroke();
    }

    function outline(pen, view, mesh) {
        pen.setLineDash([4, 6]);
        pen.strokeStyle = '#8cab99';
        pen.lineWidth = 1.2;
        for (var side = 0; side < RING; side++) {
            polygon(pen, [mesh[0], mesh[2 + side], mesh[1]].map(view));
            pen.stroke();
        }
        pen.setLineDash([]);
    }

    function axes(pen, view) {
        var origin = view([0, 0, 0]);
        [[[1.15, 0, 0], 'X'], [[0, 1.75, 0], 'Y'], [[0, 0, 1.15], 'Z']].forEach(function (axis) {
            var end = view(axis[0]);
            pen.beginPath();
            pen.moveTo(origin[0], origin[1]);
            pen.lineTo(end[0], end[1]);
            pen.strokeStyle = '#f5f5f5';
            pen.lineWidth = 1.5;
            pen.stroke();
            pen.fillStyle = '#f5f5f5';
            pen.font = '600 18px "IBM Plex Mono", monospace';
            pen.fillText(axis[1], end[0] + 6, end[1] + 5);
        });
        dot(pen, origin, 6, '#f5f5f5');
    }

    function ground(pen, view) {
        pen.strokeStyle = '#273a31';
        pen.lineWidth = 1;
        for (var i = -3; i <= 3; i++) {
            line(pen, view([i * 0.7, -1.9, -2.1]), view([i * 0.7, -1.9, 2.1]));
            line(pen, view([-2.1, -1.9, i * 0.7]), view([2.1, -1.9, i * 0.7]));
        }
    }

    function shadow(pen, view, offset) {
        var middle = view([0, -1.9, 0]);
        var size = 70 - offset * 26;
        pen.beginPath();
        pen.ellipse(middle[0], middle[1], size, size * 0.34, 0, 0, 6.2832);
        pen.fillStyle = 'rgba(0,0,0,0.55)';
        pen.fill();
    }

    /* ---------- waves ---------- */

    function waves(pen, width, height, demo) {
        var count = 26;
        var tall = setting(demo, 'height', 0.6);
        var scale = setting(demo, 'scale', 4);
        var drift = demo.time * setting(demo, 'speed', 0.6);
        var view = camera(width, height * 0.52, width * 0.19, 0.62, 0.52);
        var points = [];
        var x, z;

        // The vertex shader: each vertex samples the noise at its own UV, so each moves by a different amount
        for (z = 0; z <= count; z++) {
            for (x = 0; x <= count; x++) {
                var u = x / count;
                var v = z / count;
                var value = noise(u * scale, v * scale + drift);
                points.push({ at: view([(u - 0.5) * 3.4, (value - 0.5) * tall * 1.6, (v - 0.5) * 3.4]), value: value });
            }
        }

        // Back to front
        pen.lineWidth = 1;
        for (z = 0; z < count; z++) {
            for (x = count - 1; x >= 0; x--) {
                var a = z * (count + 1) + x;
                var corners = [points[a], points[a + 1], points[a + count + 2], points[a + count + 1]];
                var level = tall ? (corners[0].value + corners[2].value) / 2 : 0.35;
                polygon(pen, corners.map(function (corner) { return corner.at; }));
                pen.fillStyle = 'rgb(' + mix(level).join() + ')';
                pen.fill();
                pen.strokeStyle = 'rgba(162,192,181,0.28)';
                pen.stroke();
            }
        }
    }

    /* ---------- noise ---------- */

    var pictures = {};

    function noisePicture(pen, width, height, demo) {
        var scale = setting(demo, 'scale', 6);
        pen.imageSmoothingEnabled = true;
        pen.drawImage(texture(scale), 0, 0, width, height);
        if (!demo.output) { return; }

        // The sample point: under the pointer, or wandering on its own
        var u = demo.pointer ? demo.pointer[0] : 0.5 + 0.36 * Math.sin(demo.time * 0.5);
        var v = demo.pointer ? 1 - demo.pointer[1] : 0.5 + 0.34 * Math.sin(demo.time * 0.37 + 1);
        u = Math.max(0, Math.min(1, u));
        v = Math.max(0, Math.min(1, v));
        var x = u * width;
        var y = (1 - v) * height;
        pen.strokeStyle = 'rgba(245,245,245,0.5)';
        pen.lineWidth = 1.5;
        line(pen, [x, 0], [x, height]);
        line(pen, [0, y], [width, y]);
        dot(pen, [x, y], 9, '#050706');
        dot(pen, [x, y], 6, '#41c090');
        demo.output.textContent = 'UV (' + u.toFixed(2) + ', ' + v.toFixed(2) + ')  →  ' + noise(u * scale, (1 - v) * scale).toFixed(2);
    }

    function texture(scale) {
        if (pictures[scale]) { return pictures[scale]; }
        var size = 160;
        var canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        var pen = canvas.getContext('2d');
        var image = pen.createImageData(size, size);
        for (var i = 0; i < size * size; i++) {
            var shade = noise((i % size) / size * scale, Math.floor(i / size) / size * scale) * 255;
            image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = shade;
            image.data[i * 4 + 3] = 255;
        }
        pen.putImageData(image, 0, 0);
        pictures[scale] = canvas;
        return canvas;
    }

    // Value noise, like the Simple Noise node: random values on a grid, blended smoothly, in three layers. 0 to 1.
    function noise(x, y) {
        return layer(x, y) * 0.6 + layer(x * 2 + 17, y * 2 + 5) * 0.27 + layer(x * 4 + 3, y * 4 + 29) * 0.13;
    }

    function layer(x, y) {
        var left = Math.floor(x);
        var top = Math.floor(y);
        var u = ease(x - left);
        var v = ease(y - top);
        var above = random(left, top) * (1 - u) + random(left + 1, top) * u;
        var below = random(left, top + 1) * (1 - u) + random(left + 1, top + 1) * u;
        return above * (1 - v) + below * v;
    }

    function random(x, y) {
        var value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
        return value - Math.floor(value);
    }

    function ease(t) { return t * t * (3 - 2 * t); }

    /* ---------- drawing ---------- */

    // Turns a 3D point into a place on the canvas: a camera turned by yaw and looking down by pitch
    function camera(width, middle, scale, yaw, pitch) {
        var cosYaw = Math.cos(yaw), sinYaw = Math.sin(yaw), cosPitch = Math.cos(pitch), sinPitch = Math.sin(pitch);
        function depth(point) {     // larger is further away
            return -(point[2] * cosYaw - point[0] * sinYaw) * cosPitch - point[1] * sinPitch;
        }
        function view(point) {
            var across = point[0] * cosYaw + point[2] * sinYaw;
            var toward = point[2] * cosYaw - point[0] * sinYaw;
            return [width / 2 + across * scale, middle - (point[1] * cosPitch - toward * sinPitch) * scale];
        }
        view.depth = depth;
        return view;
    }

    function mix(level) {       // deep green to mint
        var t = Math.max(0, Math.min(1, (level - 0.2) / 0.6));
        return [[8, 65], [26, 192], [22, 144]].map(function (pair) { return Math.round(pair[0] + (pair[1] - pair[0]) * t); });
    }

    function polygon(pen, points) {
        pen.beginPath();
        points.forEach(function (point, i) { if (i) { pen.lineTo(point[0], point[1]); } else { pen.moveTo(point[0], point[1]); } });
        pen.closePath();
    }

    function line(pen, from, to) {
        pen.beginPath();
        pen.moveTo(from[0], from[1]);
        pen.lineTo(to[0], to[1]);
        pen.stroke();
    }

    function dot(pen, at, radius, colour) {
        pen.beginPath();
        pen.arc(at[0], at[1], radius, 0, 6.2832);
        pen.fillStyle = colour;
        pen.fill();
    }

    function minus(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function normalise(a) {
        var length = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
        return [a[0] / length, a[1] / length, a[2] / length];
    }
})();
