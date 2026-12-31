/* Shader Demos.js  (styles: Lesson.css)
 *
 * Small live pictures for the shader lessons, drawn on a 2D canvas (lit uses WebGL as well): they show what a vertex shader does to a mesh,
 * without needing Unity. Each only draws while it can be seen, and holds still for visitors who prefer reduced motion.
 *
 *   <div data-demo="<name>">
 *       <canvas width="640" height="480" role="img" aria-label="..."></canvas>
 *       <input type="range" data-demo-input="<setting>" ...>       optional sliders, which change a setting
 *       <input type="checkbox" data-demo-input="<setting>">       optional tick boxes: 1 when ticked, 0 when not
 *       <button type="button" data-demo-choice="<setting>" value="..." aria-pressed="true">    optional choices
 *       <button type="button" data-demo-play="<setting>" data-demo-back="...">    optional: plays the slider of that setting
 *                                                                  to its end, then back. data-demo-back is its text for going back
 *       <button type="button" data-demo-rerun>                     optional: starts the demo again (pixels)
 *       <span data-demo-output></span>                             optional readout
 *   </div>
 *
 * A demo can have handles, which are parts of the picture that can be dragged, by setting demo.handles as it draws:
 *   [{ at: [x, y], moves: ['x', 'y'], place: function (values) { return [x, y]; } }]
 * at is where the handle is on the canvas. Dragging it changes the sliders named in moves, to the values that place puts
 * nearest to the pointer. So it stops at the same steps and limits as the sliders, and they move along with it.
 *
 * Those for the Blender lessons are in Blender Demos.js, which has to be loaded first.
 *
 *   crystal    height, speed: floats up and down.  offset: moved by hand instead
 *              drift: Time added as it is, so it never comes back (it starts again once out of sight). 1: to X, Y and Z.  2: to Y only
 *   sine       height, speed: a sine wave, drawn by a point that goes around a circle; with a readout
 *   waves      height, scale, speed: a flat plane moved by noise, and coloured by it: the brighter, the higher.
 *              diagonal: 1 scrolls the noise both ways.  together: 1 moves the plane in one piece, with a sine and no noise
 *   noise      the noise itself, seen from above; with a readout, a point that samples it.
 *              data-demo-kind: white, gradient, simplex or voronoi, in place of simple noise.  output: distance or cells, for voronoi
 *   sample     a texture beside a sphere that wears it, with the same UV marked on both. The pointer moves it, on either; with a readout.
 *              data-demo-texture="<picture>" wears that picture, twice as wide as it is high, in place of the numbered squares
 *   unfold     unfold: a cube opened out flat, from 0 to 1
 *   lit        model: sphere, crystal or cube, once lit and once unlit. The light follows the pointer, which is a light bulb (see Lesson.css)
 *   pixels     shader: ball, fire or ripples.  across: how many pixels wide. Every pixel is worked out at the same time, then they
 *              all take on their colours at once, and stay. It runs again with each new shader or number of pixels. The pointer picks a pixel to follow; with a readout
 *   scroll     x, y: a texture that scrolls at that speed.  offsetX, offsetY: moved by hand instead
 *   lerp       t: a line between two values; with a readout
 *   blend      t: one texture turning into another.  sway: 1 moves t by itself.  clamp: 1 keeps t between 0 and 1.  sum: 1 adds them together
 *   fire       strength, speed: a flame texture whose UVs are pushed around by noise.  transparent: hides the black
 *              graph: 1 does just what the graph in the lesson does, with gradient noise.  middle: what is subtracted from that noise
 */
(function () {
    'use strict';

    var LIGHT = normalise([-0.45, 0.8, 0.5]);
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var root = document.documentElement;
    var PLAY = 2.4;             // seconds for a play button to move its slider all the way
    var DEEP = themeColour([8, 26, 22]), BRIGHT = themeColour([65, 192, 144]);      // for mix
    // Pixels that haven't been coloured yet, from 0 to 1
    var WAITING = themeColour([28, 43, 36]).map(function (part) { return part / 255; });
    var WORKING = themeColour([64, 191, 143]).map(function (part) { return part / 255; });

    var DEMOS = { crystal: crystal, sine: sine, waves: waves, noise: noisePicture, sample: sample, unfold: unfold, lit: lit, pixels: pixels, scroll: scroll, lerp: lerpGraph, blend: blend, fire: fire };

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
                draw: DEMOS[node.getAttribute('data-demo')] || window.lessonDemos[node.getAttribute('data-demo')],
                settings: {},
                inputs: {},
                handles: [],
                held: null,
                output: node.querySelector('[data-demo-output]'),
                choices: Array.prototype.slice.call(node.querySelectorAll('[data-demo-choice]')),
                texture: node.getAttribute('data-demo-texture'),
                kind: node.getAttribute('data-demo-kind'),
                pointer: null,
                time: 0.8,          // a good-looking moment, for when it holds still
                stale: true
            };
            Array.prototype.forEach.call(node.querySelectorAll('[data-demo-input]'), function (input) {
                demo.inputs[input.getAttribute('data-demo-input')] = input;
                function read() {
                    demo.settings[input.getAttribute('data-demo-input')] = input.type === 'checkbox' ? Number(input.checked) : Number(input.value);
                    demo.stale = true;
                }
                input.addEventListener('input', read);
                // Hand the arrow keys back to the slides once a slider is let go
                input.addEventListener('pointerup', function () { input.blur(); });
                read();
            });
            demo.choices.forEach(function (button) {
                var name = button.getAttribute('data-demo-choice');
                if (button.getAttribute('aria-pressed') === 'true') { demo.settings[name] = button.value; }
                button.addEventListener('click', function () {
                    demo.settings[name] = button.value;
                    demo.stale = true;
                    demo.choices.forEach(function (other) {
                        if (other.getAttribute('data-demo-choice') === name) { other.setAttribute('aria-pressed', other === button); }
                    });
                });
            });
            var play = node.querySelector('[data-demo-play]');
            if (play) { addPlay(demo, play, node.querySelector('[data-demo-input="' + play.getAttribute('data-demo-play') + '"]')); }
            var rerun = node.querySelector('[data-demo-rerun]');
            if (rerun) {
                rerun.hidden = reducedMotion;       // only the finished picture is shown then
                rerun.addEventListener('click', function () {
                    demo.run = null;
                    demo.stale = true;
                });
            }
            canvas.addEventListener('pointermove', function (event) {
                var box = canvas.getBoundingClientRect();
                demo.pointer = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
                demo.stale = true;
            });
            canvas.addEventListener('pointerleave', function () { demo.pointer = null; });
            addDragging(demo);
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
                if (demo.playing && !moving) { demo.playing(passed); }
                if (!reducedMotion && !moving) { demo.time += passed; }
                demo.stale = false;
                demo.pen.clearRect(0, 0, demo.canvas.width, demo.canvas.height);
                demo.draw(demo.pen, demo.canvas.width, demo.canvas.height, demo);
            });
            requestAnimationFrame(step);
        });
    }

    // Lets the handles of a demo be dragged, with a mouse, a pen or a finger
    function addDragging(demo) {
        var canvas = demo.canvas;
        var offset = [0, 0];        // from the pointer to the middle of the handle, so that it doesn't jump when it is picked up

        function at(event) {
            var box = canvas.getBoundingClientRect();
            return [(event.clientX - box.left) * canvas.width / box.width, (event.clientY - box.top) * canvas.height / box.height];
        }

        // The nearest handle, if it is close enough. Fingers get more room than a mouse
        function find(point, reach) {
            var best = null, least = reach * canvas.width / canvas.getBoundingClientRect().width;
            demo.handles.forEach(function (handle, i) {
                var away = Math.hypot(handle.at[0] - point[0], handle.at[1] - point[1]);
                if (away < least) { least = away; best = i; }
            });
            return best;
        }

        function drag(point) {
            var handle = demo.handles[demo.held];
            var best = null, least = Infinity;
            (function tryAll(values, names) {
                if (!names.length) {
                    var place = handle.place(values);
                    var away = Math.hypot(place[0] - point[0], place[1] - point[1]);
                    if (away < least) { least = away; best = values; }
                    return;
                }
                var input = demo.inputs[names[0]];
                for (var value = Number(input.min); value <= Number(input.max) + 0.0001; value += Number(input.step)) {
                    var next = Object.assign({}, values);
                    next[names[0]] = value;
                    tryAll(next, names.slice(1));
                }
            })({}, handle.moves);
            handle.moves.forEach(function (name) {
                var input = demo.inputs[name];
                if (Number(input.value) === best[name]) { return; }
                input.value = best[name];
                input.dispatchEvent(new Event('input', { bubbles: true }));
            });
        }

        canvas.addEventListener('pointerdown', function (event) {
            if (event.button) { return; }
            var point = at(event);
            var found = find(point, event.pointerType === 'touch' ? 40 : 24);
            if (found === null) { return; }
            event.preventDefault();         // so that it doesn't select text
            demo.held = found;
            demo.stale = true;
            offset = [demo.handles[found].at[0] - point[0], demo.handles[found].at[1] - point[1]];
            canvas.setPointerCapture(event.pointerId);
            canvas.style.cursor = 'grabbing';
        });
        canvas.addEventListener('pointermove', function (event) {
            var point = at(event);
            if (demo.held === null) { canvas.style.cursor = find(point, 24) === null ? '' : 'grab'; return; }
            drag([point[0] + offset[0], point[1] + offset[1]]);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) {
            canvas.addEventListener(type, function () {
                if (demo.held === null) { return; }
                demo.held = null;
                demo.stale = true;
                canvas.style.cursor = '';
            });
        });

        // A finger on a handle shouldn't scroll the page, or swipe to another slide
        var touching = false;
        canvas.addEventListener('touchstart', function (event) {
            touching = event.touches.length === 1 && find(at(event.touches[0]), 40) !== null;
            if (touching) { event.preventDefault(); event.stopPropagation(); }
        }, { passive: false });
        canvas.addEventListener('touchend', function (event) {
            if (touching) { event.stopPropagation(); }
            touching = false;
        });
    }

    // A button that moves a slider by itself, to its end or back to its start. Moving the slider by hand takes over
    function addPlay(demo, button, input) {
        var name = input.getAttribute('data-demo-input');
        var there = button.textContent;
        var back = button.getAttribute('data-demo-back');
        var target = 0;

        function set(value) {
            input.value = value;
            demo.settings[name] = value;
            demo.stale = true;
        }
        function label() { button.textContent = target ? back : there; }

        input.addEventListener('input', function () {
            demo.playing = null;
            target = Number(input.value) > 0.5 ? 1 : 0;
            label();
        });
        button.addEventListener('click', function () {
            var from = demo.settings[name];
            var passed = 0;
            target = 1 - target;
            label();
            if (reducedMotion) { set(target); return; }
            var length = Math.max(0.3, PLAY * Math.abs(target - from));
            demo.playing = function (seconds) {
                passed = Math.min(length, passed + seconds);
                set(lerp(from, target, ease(passed / length)));
                if (passed === length) { demo.playing = null; }
            };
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
        var drift = setting(demo, 'drift', 0);
        if (drift) { offset = demo.time % 4.5; }
        var across = drift === 1 ? offset : 0;

        ground(pen, view);
        shadow(pen, view, offset, across);

        // The vertex shader: the same amount is added to the y of every vertex
        var moved = CRYSTAL.map(function (vertex) { return [vertex[0] + across, vertex[1] + offset, vertex[2] + across]; });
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
        pen.fillStyle = 'rgba(' + themeColour([65, 192, 144]).map(function (part) { return Math.round(part * light); }).join() + ',0.9)';
        pen.fill();
        pen.strokeStyle = themeColour('#a2c0b5');
        pen.lineWidth = 1.5;
        pen.stroke();
    }

    function outline(pen, view, mesh) {
        pen.setLineDash([4, 6]);
        pen.strokeStyle = themeColour('#8cab99');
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
        pen.strokeStyle = themeColour('#273a31');
        pen.lineWidth = 1;
        for (var i = -3; i <= 3; i++) {
            line(pen, view([i * 0.7, -1.9, -2.1]), view([i * 0.7, -1.9, 2.1]));
            line(pen, view([-2.1, -1.9, i * 0.7]), view([2.1, -1.9, i * 0.7]));
        }
    }

    function shadow(pen, view, offset, across) {
        var middle = view([across || 0, -1.9, across || 0]);
        var size = Math.max(0, 70 - offset * 26);
        pen.beginPath();
        pen.ellipse(middle[0], middle[1], size, size * 0.34, 0, 0, 6.2832);
        pen.fillStyle = 'rgba(0,0,0,0.55)';
        pen.fill();
    }

    /* ---------- sine ---------- */

    function sine(pen, width, height, demo) {
        var tall = setting(demo, 'height', 1);
        var speed = setting(demo, 'speed', 1);
        var middle = height * 0.5, unit = height * 0.3;        // unit: from 0 to 1
        var circle = width * 0.215, start = width * 0.46, end = width * 0.98;
        var second = (end - start) / 8;

        // How far around the circle it is. Added up bit by bit, so that a new speed doesn't make it jump
        demo.turn = (demo.turn || 0.8) + (demo.time - (demo.before === undefined ? demo.time : demo.before)) * speed;
        demo.before = demo.time;
        var value = Math.sin(demo.turn) * tall;

        pen.font = '500 20px "IBM Plex Mono", monospace';
        pen.textBaseline = 'middle';
        pen.textAlign = 'right';
        pen.lineWidth = 1;
        [1, 0, -1].forEach(function (level) {
            pen.strokeStyle = themeColour(level ? '#273a31' : '#a2c0b5');
            line(pen, [start, middle - level * unit], [end, middle - level * unit]);
            pen.fillStyle = '#d7e0db';
            pen.fillText(String(level).replace('-', '\u2212'), start - 10, middle - level * unit);
        });

        pen.strokeStyle = themeColour('#a2c0b5');
        pen.lineWidth = 2;
        pen.beginPath();
        pen.arc(circle, middle, unit * tall, 0, 6.2832);
        pen.stroke();

        // The wave: now is on the left, and the past moves away to the right
        pen.strokeStyle = themeColour('#41c090');
        pen.lineWidth = 5;
        pen.beginPath();
        for (var x = start; x <= end; x += 2) {
            pen.lineTo(x, middle - Math.sin(demo.turn - (x - start) / second * speed) * tall * unit);
        }
        pen.stroke();

        var point = [circle + Math.cos(demo.turn) * tall * unit, middle - value * unit];
        pen.strokeStyle = '#f5f5f5';
        pen.lineWidth = 2;
        line(pen, [circle, middle], point);
        pen.setLineDash([6, 7]);
        line(pen, point, [start, point[1]]);
        pen.setLineDash([]);
        dot(pen, [circle, middle], 4, '#f5f5f5');
        dot(pen, point, 10, '#f5f5f5');
        dot(pen, [start, point[1]], 10, '#f5f5f5');
        if (demo.output) { demo.output.textContent = 'Now: ' + value.toFixed(2).replace('-', '\u2212'); }
    }

    /* ---------- waves ---------- */

    function waves(pen, width, height, demo) {
        var count = 26;
        var tall = setting(demo, 'height', 0.6);
        var scale = setting(demo, 'scale', 4);
        var drift = demo.time * setting(demo, 'speed', 0.6);
        var diagonal = setting(demo, 'diagonal', 0) * drift;
        var together = setting(demo, 'together', 0);
        var view = camera(width, height * 0.52, Math.min(width * 0.19, height * 0.24), 0.62, 0.52);
        var points = [];
        var x, z;

        // The vertex shader: each vertex samples the noise at its own UV, so each moves by a different amount
        for (z = 0; z <= count; z++) {
            for (x = 0; x <= count; x++) {
                var u = x / count;
                var v = z / count;
                var value = together ? 0.5 : noise(u * scale + diagonal, v * scale + drift);
                var up = together ? Math.sin(demo.time) : (value - 0.5) * tall * 1.6;
                points.push({ at: view([(u - 0.5) * 3.4, up, (v - 0.5) * 3.4]), value: value });
            }
        }

        // Back to front
        pen.lineWidth = 1;
        for (z = 0; z < count; z++) {
            for (x = count - 1; x >= 0; x--) {
                var a = z * (count + 1) + x;
                var corners = [points[a], points[a + 1], points[a + count + 2], points[a + count + 1]];
                var level = (corners[0].value + corners[2].value) / 2;        // the noise shows even when it is flat
                polygon(pen, corners.map(function (corner) { return corner.at; }));
                pen.fillStyle = 'rgb(' + mix(level).join() + ')';
                pen.fill();
                pen.strokeStyle = themeColour('#a2c0b547');
                pen.stroke();
            }
        }
    }

    /* ---------- noise ---------- */

    var pictures = {};

    function noisePicture(pen, width, height, demo) {
        var scale = setting(demo, 'scale', 6);
        var kind = demo.kind === 'voronoi' && demo.settings.output === 'cells' ? 'cells' : demo.kind;
        pen.imageSmoothingEnabled = kind !== 'white';
        pen.drawImage(texture(scale, kind), 0, 0, width, height);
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
        dot(pen, [x, y], 6, themeColour('#41c090'));
        demo.output.textContent = 'UV (' + u.toFixed(2) + ', ' + v.toFixed(2) + ')  →  ' + noise(u * scale, (1 - v) * scale).toFixed(2);
    }

    function texture(scale, kind) {
        var name = (kind || '') + scale;
        if (pictures[name]) { return pictures[name]; }
        var size = kind && kind !== 'white' ? 260 : 160;
        var value = NOISES[kind] || noise;
        var canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        var pen = canvas.getContext('2d');
        var image = pen.createImageData(size, size);
        for (var i = 0; i < size * size; i++) {
            var shade = value((i % size) / size * scale, Math.floor(i / size) / size * scale) * 255;
            image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = shade;
            image.data[i * 4 + 3] = 255;
        }
        pen.putImageData(image, 0, 0);
        pictures[name] = canvas;
        return canvas;
    }

    // Other kinds of noise, each from 0 to 1
    var NOISES = {
        white: function (x, y) { return random(x * 97.3 + 1.7, y * 89.1 + 4.1); },

        // A random direction at each corner of a square grid, blended together
        gradient: function (x, y) {
            var left = Math.floor(x), top = Math.floor(y);
            var u = x - left, v = y - top;
            var above = lerp(slope(left, top, u, v), slope(left + 1, top, u - 1, v), ease(u));
            var below = lerp(slope(left, top + 1, u, v - 1), slope(left + 1, top + 1, u - 1, v - 1), ease(u));
            return clamp(0.5 + lerp(above, below, ease(v)) * 0.75);
        },

        // The same idea, on a grid of triangles: only three corners to add up
        simplex: function (x, y) {
            var skew = (x + y) * (Math.sqrt(3) - 1) / 2;
            var column = Math.floor(x + skew), row = Math.floor(y + skew);
            var back = (3 - Math.sqrt(3)) / 6;
            var u = x - column + (column + row) * back, v = y - row + (column + row) * back;
            var right = u > v ? 1 : 0;
            var total = [[0, 0], [right, 1 - right], [1, 1]].reduce(function (sum, corner) {
                var across = u - corner[0] + (corner[0] + corner[1]) * back;
                var down = v - corner[1] + (corner[0] + corner[1]) * back;
                var near = Math.max(0, 0.5 - across * across - down * down);
                return sum + near * near * near * near * slope(column + corner[0], row + corner[1], across, down);
            }, 0);
            return clamp(0.5 + total * 34);
        },

        voronoi: function (x, y) { return clamp(nearest(x, y)[0]); },
        cells: function (x, y) { return nearest(x, y)[1]; }
    };

    function slope(column, row, across, down) {
        var angle = random(column, row) * 6.2832;
        return Math.cos(angle) * across + Math.sin(angle) * down;
    }

    // Voronoi: one random point in each square of a grid. How far the nearest is, and a shade for its cell
    function nearest(x, y) {
        var best = [9, 0];
        for (var row = Math.floor(y) - 1; row <= Math.floor(y) + 1; row++) {
            for (var column = Math.floor(x) - 1; column <= Math.floor(x) + 1; column++) {
                var away = Math.hypot(column + random(column, row) - x, row + random(column + 37, row + 11) - y);
                if (away < best[0]) { best = [away, random(column + 5, row + 71)]; }
            }
        }
        return best;
    }

    /* ---------- sampling a texture ---------- */

    // Where things are on the 960 x 480 canvas
    var SHEET = { x: 30, y: 96, width: 520, height: 260 };
    var BALL = { x: 760, y: 226, radius: 166 };
    var TILT = 0.3;             // how far the ball leans towards us
    var TURN = Math.PI * 2;
    var wearing = {};           // each texture, and what each pixel of the ball needs to look it up

    function sample(pen, width, height, demo) {
        var worn = dressed(demo);
        if (!worn) { return; }      // its picture is still loading
        var at = demo.at = demo.at || { u: 0.4, v: 0.6, facing: 0.42 };
        var passed = demo.time - (demo.before || 0);
        demo.before = demo.time;
        var follow = reducedMotion ? 1 : 1 - Math.exp(-5 * passed);

        // The pointer picks a point on the texture, or on the ball. Otherwise it wanders
        var x = demo.pointer ? demo.pointer[0] * width : -1;
        var y = demo.pointer ? demo.pointer[1] * height : -1;
        var across = (x - BALL.x) / BALL.radius;
        var up = (BALL.y - y) / BALL.radius;
        var onBall = across * across + up * up < 1;
        if (onBall) {
            var place = onSphere(across, up);
            at.u = wrap(place[0] + at.facing);
            at.v = place[1];
        } else if (x >= SHEET.x && x <= SHEET.x + SHEET.width && y >= SHEET.y && y <= SHEET.y + SHEET.height) {
            at.u = (x - SHEET.x) / SHEET.width;
            at.v = 1 - (y - SHEET.y) / SHEET.height;
        } else {
            at.u = lerp(at.u, 0.5 + 0.4 * Math.sin(demo.time * 0.45), follow);
            at.v = lerp(at.v, 0.5 + 0.28 * Math.sin(demo.time * 0.62 + 1), follow);
        }
        // The ball turns to keep the point in sight, but holds still under the pointer
        if (!onBall) { at.facing = lerp(at.facing, 0.5 + (at.u - 0.5) * 0.84, follow); }

        pen.drawImage(worn.canvas, SHEET.x, SHEET.y, SHEET.width, SHEET.height);
        pen.strokeStyle = themeColour('#4b6b5b');
        pen.lineWidth = 1.5;
        pen.strokeRect(SHEET.x, SHEET.y, SHEET.width, SHEET.height);
        drawBall(pen, worn, at.facing);

        // The same UV, found on both
        var colour = worn.colour(at.u, at.v);
        var flat = [SHEET.x + at.u * SHEET.width, SHEET.y + (1 - at.v) * SHEET.height];
        var turn = (at.u - at.facing) * TURN;
        var lift = (at.v - 0.5) * Math.PI;
        var point = [Math.cos(lift) * Math.sin(turn), Math.sin(lift), Math.cos(lift) * Math.cos(turn)];
        var round = [BALL.x + point[0] * BALL.radius, BALL.y - (point[1] * Math.cos(TILT) - point[2] * Math.sin(TILT)) * BALL.radius];

        pen.strokeStyle = 'rgba(245,245,245,0.55)';
        line(pen, [flat[0], SHEET.y], [flat[0], SHEET.y + SHEET.height]);
        line(pen, [SHEET.x, flat[1]], [SHEET.x + SHEET.width, flat[1]]);
        pen.setLineDash([5, 7]);
        pen.strokeStyle = '#f5f5f5';
        line(pen, flat, round);
        pen.setLineDash([]);
        [flat, round].forEach(function (spot) {
            dot(pen, spot, 15, '#050706');
            dot(pen, spot, 13, '#f5f5f5');
            dot(pen, spot, 10, 'rgb(' + colour.join() + ')');
        });

        pen.fillStyle = themeColour('#a2c0b5');
        pen.font = '20px "IBM Plex Mono", monospace';
        pen.textBaseline = 'alphabetic';
        pen.textAlign = 'left';
        pen.fillText('0, 0', SHEET.x, SHEET.y + SHEET.height + 28);
        pen.fillText('V', SHEET.x, SHEET.y - 12);
        pen.textAlign = 'right';
        pen.fillText('1, 1', SHEET.x + SHEET.width, SHEET.y - 12);
        pen.fillText('U', SHEET.x + SHEET.width, SHEET.y + SHEET.height + 28);
        pen.textAlign = 'center';
        pen.fillStyle = '#f5f5f5';
        pen.font = '600 24px "Space Grotesk", sans-serif';
        pen.fillText('Texture', SHEET.x + SHEET.width / 2, 446);
        pen.fillText('Model', BALL.x, 446);

        if (demo.output) {
            demo.output.textContent = 'UV (' + at.u.toFixed(2) + ', ' + at.v.toFixed(2) + ')  →  #' + colour.map(function (part) {
                return ('0' + part.toString(16)).slice(-2);
            }).join('');
        }
    }

    // From a place on the front of the ball, -1 to 1 each way, to its UV when the ball isn't turned
    function onSphere(x, y) {
        var z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        var high = y * Math.cos(TILT) + z * Math.sin(TILT);
        var near = z * Math.cos(TILT) - y * Math.sin(TILT);
        return [Math.atan2(x, near) / TURN, Math.asin(clamp((high + 1) / 2) * 2 - 1) / Math.PI + 0.5];
    }

    // The texture of this demo, ready to wear. A picture has to load first; if it can't, the numbered squares stand in
    function dressed(demo) {
        var name = demo.texture || '';
        if (!(name in wearing)) {
            wearing[name] = null;
            if (!name) {
                wearing[name] = wear(squares());
            } else {
                var picture = new Image();
                picture.onload = function () { ready(pictureSheet(picture)); };
                picture.onerror = function () { ready(squares()); };
                picture.src = name;
            }
        }
        return wearing[name];

        function ready(canvas) {
            wearing[name] = wear(canvas);
            demo.stale = true;
        }
    }

    function pictureSheet(picture) {
        var canvas = document.createElement('canvas');
        canvas.width = picture.naturalWidth;
        canvas.height = picture.naturalHeight;
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(picture, 0, 0);
        return canvas;
    }

    // The numbered, coloured squares
    function squares() {
        var columns = 8, rows = 4, cell = 128;
        var canvas = document.createElement('canvas');
        canvas.width = columns * cell;
        canvas.height = rows * cell;
        var pen = canvas.getContext('2d', { willReadFrequently: true });
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.font = '600 52px "Space Grotesk", sans-serif';
        for (var row = 0; row < rows; row++) {
            for (var column = 0; column < columns; column++) {
                // Muted blue to mint across, lighter towards the top, and every other square darker
                var colour = lerpColour([52, 96, 142], [84, 214, 150], column / (columns - 1));
                var light = (1.08 - row * 0.17) * ((row + column) % 2 ? 0.62 : 1);
                pen.fillStyle = 'rgb(' + colour.map(function (part) { return Math.round(Math.min(255, part * light)); }).join() + ')';
                pen.fillRect(column * cell, row * cell, cell, cell);
                pen.fillStyle = 'rgba(245,245,245,0.85)';
                pen.fillText('ABCDEFGH'[column] + (rows - row), (column + 0.5) * cell, (row + 0.5) * cell + 4);
            }
        }
        return canvas;
    }

    // Works out the UV and light of each pixel of the ball once: only its turn changes
    function wear(canvas) {
        var pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);

        var size = 440;
        var ball = document.createElement('canvas');
        ball.width = ball.height = size;
        var count = size * size;
        var us = new Float32Array(count), vs = new Int32Array(count), lights = new Float32Array(count);
        for (var i = 0; i < count; i++) {
            var x = (i % size + 0.5) / size * 2 - 1;
            var y = 1 - (Math.floor(i / size) + 0.5) / size * 2;
            var out = x * x + y * y;
            if (out >= 1) { continue; }
            var uv = onSphere(x, y);
            us[i] = uv[0] + 1;
            vs[i] = Math.min(canvas.height - 1, Math.floor((1 - uv[1]) * canvas.height)) * canvas.width;
            lights[i] = 0.42 + 0.68 * Math.max(0, x * LIGHT[0] + y * LIGHT[1] + Math.sqrt(1 - out) * LIGHT[2]);
        }
        return {
            canvas: canvas, ball: ball, image: ball.getContext('2d').createImageData(size, size), us: us, vs: vs, lights: lights,
            bytes: pixels.data,
            colour: function (u, v) {
                var x = Math.min(canvas.width - 1, Math.floor(u * canvas.width));
                var y = Math.min(canvas.height - 1, Math.floor((1 - v) * canvas.height));
                return Array.prototype.slice.call(pixels.data, (y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 3);
            }
        };
    }

    function drawBall(pen, worn, facing) {
        var data = worn.image.data, bytes = worn.bytes, wide = worn.canvas.width;
        for (var i = 0, at = 0; i < worn.lights.length; i++, at += 4) {
            var light = worn.lights[i];
            if (!light) { continue; }
            var u = worn.us[i] + facing;
            var from = (worn.vs[i] + Math.floor((u - Math.floor(u)) * wide)) * 4;
            data[at] = bytes[from] * light;
            data[at + 1] = bytes[from + 1] * light;
            data[at + 2] = bytes[from + 2] * light;
            data[at + 3] = 255;
        }
        worn.ball.getContext('2d').putImageData(worn.image, 0, 0);
        pen.imageSmoothingEnabled = true;
        pen.drawImage(worn.ball, BALL.x - BALL.radius, BALL.y - BALL.radius, BALL.radius * 2, BALL.radius * 2);
        // A thin edge, which also hides the jagged pixels
        pen.beginPath();
        pen.arc(BALL.x, BALL.y, BALL.radius, 0, TURN);
        pen.strokeStyle = themeColour('#4b6b5b');
        pen.lineWidth = 2.5;
        pen.stroke();
    }

    /* ---------- unfolding a cube ---------- */

    function unfold(pen, width, height, demo) {
        var open = setting(demo, 'unfold', 0);
        var fold = (1 - open) * Math.PI / 2;
        var view = camera(width, height * 0.56, height * (0.36 - 0.13 * open), 0.6, 0.55 + 0.45 * open);
        var c = Math.cos(fold), s = Math.sin(fold), c2 = Math.cos(fold * 2), s2 = Math.sin(fold * 2);
        var middle = [-0.5 * open, -0.5 * (1 - open)];      // keeps the shape in the middle of the picture

        // Each side: how far a point is from the bottom's edge, to where it ends up. The lid hangs off one of the sides.
        var sides = [
            function (a, b) { return [a - 0.5, 0, b - 0.5]; },
            function (a, b) { return [0.5 + a * c, a * s, b - 0.5]; },
            function (a, b) { return [-0.5 - a * c, a * s, b - 0.5]; },
            function (a, b) { return [b - 0.5, a * s, 0.5 + a * c]; },
            function (a, b) { return [b - 0.5, a * s, -0.5 - a * c]; },
            function (a, b) { return [0.5 + c + a * c2, s + a * s2, b - 0.5]; }
        ];
        function place(side, a, b) {
            var at = side(a, b);
            return [at[0] + middle[0], at[1] + middle[1], at[2]];
        }

        sides.map(function (side, i) {
            return { side: side, name: i + 1, depth: view.depth(place(side, 0.5, 0.5)) };
        }).sort(function (a, b) { return b.depth - a.depth; }).forEach(function (item) {
            // Coloured by its place in the texture, so the same colours can be found on the cube
            var level = 0.25 + item.name / 10;
            polygon(pen, [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (at) { return view(place(item.side, at[0], at[1])); }));
            pen.fillStyle = 'rgb(' + mix(level).join() + ')';
            pen.fill();
            pen.strokeStyle = 'rgba(245,245,245,0.25)';
            pen.lineWidth = 1;
            for (var i = 1; i < 4; i++) {
                line(pen, view(place(item.side, i / 4, 0)), view(place(item.side, i / 4, 1)));
                line(pen, view(place(item.side, 0, i / 4)), view(place(item.side, 1, i / 4)));
            }
            polygon(pen, [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (at) { return view(place(item.side, at[0], at[1])); }));
            pen.strokeStyle = '#f5f5f5';
            pen.lineWidth = 2;
            pen.stroke();
            var label = view(place(item.side, 0.5, 0.5));
            pen.fillStyle = '#f5f5f5';
            pen.font = '600 30px "Space Grotesk", sans-serif';
            pen.textAlign = 'center';
            pen.textBaseline = 'middle';
            pen.fillText(item.name, label[0], label[1]);
        });
    }

    /* ---------- fragment shaders ---------- */

    // Runs a function for every pixel, as a fragment shader would. It is given the UV, with 0, 0 in the bottom left,
    // and its number, and gives back [red, green, blue], from 0 to 1, and maybe an alpha. Worked out small, then enlarged.
    function shade(pen, width, height, demo, across, shader) {
        var down = Math.round(across * height / width);
        if (!demo.small) {
            demo.small = document.createElement('canvas');
            demo.small.width = across;
            demo.small.height = down;
            demo.image = demo.small.getContext('2d').createImageData(across, down);
        }
        var data = demo.image.data;
        for (var y = 0, i = 0; y < down; y++) {
            for (var x = 0; x < across; x++, i += 4) {
                var colour = shader((x + 0.5) / across, 1 - (y + 0.5) / down, i);
                data[i] = colour[0] * 255;
                data[i + 1] = colour[1] * 255;
                data[i + 2] = colour[2] * 255;
                data[i + 3] = colour.length > 3 ? colour[3] * 255 : 255;
            }
        }
        demo.small.getContext('2d').putImageData(demo.image, 0, 0);
        pen.imageSmoothingEnabled = true;
        pen.drawImage(demo.small, 0, 0, width, height);
    }

    function lerp(a, b, t) { return a + (b - a) * t; }
    function lerpColour(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
    function clamp(value) { return Math.max(0, Math.min(1, value)); }
    function wrap(value) { return value - Math.floor(value); }

    var UNLIT = [0.25, 0.75, 0.56];

    // The same model twice, with a lit and an unlit shader. These are real meshes and shaders, drawn with WebGL on a
    // canvas of their own, then copied over
    function lit(pen, width, height, demo) {
        // The light is where the pointer is, measured from the middle of the lit model, or circles on its own.
        // Over a ball it sits above the surface, so the brightest point is under the pointer, or close to it at the edge
        var light = [Math.cos(demo.time * 0.8) * 0.9, 0.5 + 0.3 * Math.sin(demo.time * 0.5), 0.55];
        if (demo.pointer) {
            var across = (demo.pointer[0] * 4 - 1) / MODEL_SIZE;
            var up = (1 - demo.pointer[1] * 2) * (height / width) * 2 / MODEL_SIZE;
            light = [across, up, Math.sqrt(Math.max(0.4, 1 - across * across - up * up))];
        }
        var far = Math.max(3, Math.sqrt(light[0] * light[0] + light[1] * light[1] + light[2] * light[2]));
        light = normalise(light).map(function (part) { return part * far; });

        if (demo.models === undefined) {
            demo.models = modelRenderer(width, height);
            // Without WebGL there is only the ball, so there is nothing to choose
            if (!demo.models) { demo.choices.forEach(function (button) { button.parentNode.hidden = true; }); }
        }
        if (demo.models) {
            demo.models.draw(setting(demo, 'model', 'sphere'), demo.time * 0.35, light);
            pen.drawImage(demo.models.canvas, 0, 0);
        } else {
            litBalls(pen, width, height, demo, normalise(light));
        }
    }

    var MODEL_SIZE = 0.78;      // a model with a radius of 1, as a share of its half of the picture

    var MODEL_VERTEX = [
        'attribute vec3 position;',
        'attribute vec3 normal;',
        'uniform mat3 turn;',
        'uniform vec2 scale;',
        'uniform float side;',
        'varying vec3 worldPosition;',
        'varying vec3 worldNormal;',
        'void main() {',
        '    worldPosition = turn * position;',
        '    worldNormal = turn * normal;',
        '    gl_Position = vec4(worldPosition.x * scale.x + side, worldPosition.y * scale.y, worldPosition.z * -0.4, 1.0);',
        '}'
    ].join('\n');

    // Unlit: the colour it is given, and nothing else
    var UNLIT_FRAGMENT = [
        'precision mediump float;',
        'uniform vec3 colour;',
        'void main() {',
        '    gl_FragColor = vec4(colour, 1.0);',
        '}'
    ].join('\n');

    // Lit: darker the further the surface faces away from the light
    var LIT_FRAGMENT = [
        'precision mediump float;',
        'uniform vec3 colour;',
        'uniform vec3 light;',
        'varying vec3 worldPosition;',
        'varying vec3 worldNormal;',
        'void main() {',
        '    float facing = max(0.0, dot(normalize(worldNormal), normalize(light - worldPosition)));',
        '    gl_FragColor = vec4(colour * (0.16 + 0.89 * facing), 1.0);',
        '}'
    ].join('\n');

    // Gives nothing back if the browser can't use WebGL
    function modelRenderer(width, height) {
        var canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        var gl = canvas.getContext('webgl', { antialias: true });
        if (!gl) { return null; }
        var shaders = [program(LIT_FRAGMENT), program(UNLIT_FRAGMENT)];
        if (!shaders[0] || !shaders[1]) { return null; }
        var meshes = {};
        gl.enable(gl.DEPTH_TEST);

        function program(fragment) {
            var made = gl.createProgram();
            [[gl.VERTEX_SHADER, MODEL_VERTEX], [gl.FRAGMENT_SHADER, fragment]].forEach(function (part) {
                var shader = gl.createShader(part[0]);
                gl.shaderSource(shader, part[1]);
                gl.compileShader(shader);
                gl.attachShader(made, shader);
            });
            gl.bindAttribLocation(made, 0, 'position');
            gl.bindAttribLocation(made, 1, 'normal');
            gl.linkProgram(made);
            return gl.getProgramParameter(made, gl.LINK_STATUS) ? made : null;
        }

        function mesh(name) {
            if (!meshes[name]) {
                var data = MODELS[name]();
                meshes[name] = { buffer: gl.createBuffer(), count: data.length / 6 };
                gl.bindBuffer(gl.ARRAY_BUFFER, meshes[name].buffer);
                gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
            }
            return meshes[name];
        }

        return {
            canvas: canvas,
            draw: function (name, angle, light) {
                var model = mesh(name);
                var c = Math.cos(angle), s = Math.sin(angle);
                var tc = Math.cos(0.42), ts = Math.sin(0.42);       // tipped towards us, to see the top
                gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                gl.bindBuffer(gl.ARRAY_BUFFER, model.buffer);
                gl.enableVertexAttribArray(0);
                gl.enableVertexAttribArray(1);
                gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
                gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
                shaders.forEach(function (shader, i) {
                    gl.useProgram(shader);
                    gl.uniformMatrix3fv(gl.getUniformLocation(shader, 'turn'), false, [c, s * ts, -s * tc, 0, tc, ts, s, -c * ts, c * tc]);
                    gl.uniform2f(gl.getUniformLocation(shader, 'scale'), MODEL_SIZE / 2, MODEL_SIZE / 2 * width / height);
                    gl.uniform1f(gl.getUniformLocation(shader, 'side'), i - 0.5);
                    gl.uniform3fv(gl.getUniformLocation(shader, 'colour'), UNLIT);
                    gl.uniform3fv(gl.getUniformLocation(shader, 'light'), light);
                    gl.drawArrays(gl.TRIANGLES, 0, model.count);
                });
            }
        };
    }

    // Each gives the corners of its triangles: a position, then a normal
    var MODELS = {
        sphere: function () {
            var data = [], around = 72, down = 36;
            function corner(i, j) {
                var a = i / around * Math.PI * 2, b = j / down * Math.PI;
                var at = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
                data.push.apply(data, at.concat(at));       // smooth: each vertex has its own normal
            }
            for (var j = 0; j < down; j++) {
                for (var i = 0; i < around; i++) {
                    [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].forEach(function (at) { corner(i + at[0], j + at[1]); });
                }
            }
            return data;
        },
        crystal: function () {      // the one from the vertex shader lesson
            var faces = [];
            for (var side = 0; side < RING; side++) {
                var a = CRYSTAL[2 + side], b = CRYSTAL[2 + (side + 1) % RING];
                faces.push([CRYSTAL[0], b, a], [CRYSTAL[1], a, b]);
            }
            return flatShaded(faces, 0.92);
        },
        cube: function () {
            var faces = [];
            [0, 1, 2].forEach(function (axis) {
                [-1, 1].forEach(function (end) {
                    var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (at) {
                        var corner = [];
                        corner[axis] = end;
                        corner[(axis + 1) % 3] = at[0] * end;       // keeps every side facing outwards
                        corner[(axis + 2) % 3] = at[1];
                        return corner;
                    });
                    faces.push([corners[0], corners[1], corners[2]], [corners[0], corners[2], corners[3]]);
                });
            });
            return flatShaded(faces, 0.68);
        }
    };

    // Flat: the corners of a face all share its normal
    function flatShaded(faces, size) {
        var data = [];
        faces.forEach(function (corners) {
            var normal = normalise(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0])));
            corners.forEach(function (at) {
                data.push(at[0] * size, at[1] * size, at[2] * size, normal[0], normal[1], normal[2]);
            });
        });
        return data;
    }

    // The two balls without WebGL: each pixel works out where it would be on a ball
    function litBalls(pen, width, height, demo, toLight) {
        shade(pen, width, height, demo, 260, function (u, v) {
            var right = u > 0.5;
            var x = ((right ? u - 0.5 : u) * 4 - 1) / MODEL_SIZE;
            var y = (v * 2 - 1) * (height / width) * 2 / MODEL_SIZE;
            var far = x * x + y * y;
            if (far > 1) { return [0.02, 0.028, 0.024]; }
            if (right) { return UNLIT; }
            var bright = 0.16 + 0.89 * Math.max(0, x * toLight[0] + y * toLight[1] + Math.sqrt(1 - far) * toLight[2]);
            return [clamp(UNLIT[0] * bright), clamp(UNLIT[1] * bright), clamp(UNLIT[2] * bright)];
        });
    }

    var BLANK_TIME = 0.7, WORK_TIME = 2.4, APPLY_TIME = 0.35;       // seconds for each part of the pixels demo

    // Small programs, each given the UV of one pixel, and a height that keeps circles round
    var PROGRAMS = {
        ball: function (u, v) {
            var x = (u - 0.5) * 2.7, y = (v - 0.5) * 2.7 * 0.75;
            var out = x * x + y * y;
            if (out > 0.78) { return lerpColour([0.03, 0.07, 0.07], [0.09, 0.19, 0.18], v); }
            var size = Math.sqrt(0.78);
            var light = Math.max(0, (x * LIGHT[0] + y * LIGHT[1] + Math.sqrt(0.78 - out) * LIGHT[2]) / size);
            return lerpColour(lerpColour([0.07, 0.30, 0.24], [0.25, 0.80, 0.58], light), [0.95, 1, 0.97], Math.pow(light, 18) * 0.9);
        },
        fire: function (u, v) {
            var push = (noise(u * 5, v * 5 + 3) - 0.5) * 0.3 * Math.min(1, v * 2);
            return flame(u + push, v + push);
        },
        ripples: function (u, v) {
            var far = Math.sqrt(Math.pow(u - 0.5, 2) + Math.pow((v - 0.5) * 0.75, 2));
            return lerpColour([0.05, 0.16, 0.26], [0.45, 0.86, 0.80], (0.5 + 0.5 * Math.cos(far * 42)) * clamp(1.15 - far * 1.3));
        }
    };

    function pixels(pen, width, height, demo) {
        var name = setting(demo, 'shader', 'ball');
        var across = setting(demo, 'across', 16);
        var down = Math.round(across * height / width);
        var run = name + across;
        if (demo.run !== run) {        // starts again with each shader or number of pixels, or from the re-run button
            demo.run = run;
            demo.began = demo.time;
        }
        var end = BLANK_TIME + WORK_TIME + APPLY_TIME;
        var time = reducedMotion ? end : Math.min(end, demo.time - demo.began);      // stops on the finished picture
        var working = time > BLANK_TIME && time < BLANK_TIME + WORK_TIME;
        var done = clamp((time - BLANK_TIME) / WORK_TIME);
        var applied = ease(clamp((time - BLANK_TIME - WORK_TIME) / APPLY_TIME));
        var cell = width / across;

        // Every pixel goes through this together: none of them waits for another
        for (var y = 0; y < down; y++) {
            for (var x = 0; x < across; x++) {
                var flicker = working ? random(x + Math.floor(time * 9) * 7, y + 3) : 0;
                var colour = lerpColour(lerpColour(WAITING, WORKING, flicker * 0.8 * Math.min(1, done * 5)),
                    PROGRAMS[name]((x + 0.5) / across, 1 - (y + 0.5) / down), applied);
                var size = cell * lerp(0.16 + 0.34 * ease(done), 1, applied) - Math.min(1.5, cell * 0.06);
                pen.fillStyle = 'rgb(' + colour.map(function (part) { return Math.round(clamp(part) * 255); }).join() + ')';
                pen.fillRect((x + 0.5) * cell - size / 2, (y + 0.5) * cell - size / 2, size, size);
            }
        }

        // The one being followed
        var column = Math.min(across - 1, Math.floor((demo.pointer ? clamp(demo.pointer[0]) : 0.42) * across));
        var row = Math.min(down - 1, Math.floor((demo.pointer ? clamp(demo.pointer[1]) : 0.36) * down));
        pen.strokeStyle = '#050706';
        pen.lineWidth = 6;
        pen.strokeRect(column * cell, row * cell, cell, cell);
        pen.strokeStyle = '#f5f5f5';
        pen.lineWidth = 2.5;
        pen.strokeRect(column * cell, row * cell, cell, cell);

        if (demo.output) {
            var result = time <= BLANK_TIME ? 'waiting' : working ? 'working…' : '#' + PROGRAMS[name]((column + 0.5) / across, 1 - (row + 0.5) / down).map(function (part) {
                return ('0' + Math.round(clamp(part) * 255).toString(16)).slice(-2);
            }).join('');
            demo.output.textContent = 'Pixel (' + column + ', ' + (down - 1 - row) + ')  →  ' + result;
        }
    }

    // A boost panel: arrows pointing up. It repeats, as a texture set to Repeat does
    function arrows(u, v) {
        u = wrap(u);
        v = wrap(v);
        if (Math.abs(u - 0.5) > 0.44) { return [0.10, 0.16, 0.14]; }
        var stripe = wrap((v + Math.abs(u - 0.5) * 0.8) * 3);
        var glow = clamp(Math.min(stripe, 0.5 - stripe) * 14);
        return lerpColour([0.03, 0.09, 0.07], [0.35, 0.95, 0.68], glow);
    }

    function scroll(pen, width, height, demo) {
        var byHand = demo.settings.offsetX !== undefined || demo.settings.offsetY !== undefined;
        var passed = demo.time - (demo.before === undefined ? demo.time : demo.before);
        demo.before = demo.time;
        demo.offset = demo.offset || [0, 0];
        if (byHand) {
            demo.offset = [setting(demo, 'offsetX', 0), setting(demo, 'offsetY', 0)];
        } else {        // built up, so that changing the speed doesn't make it jump
            demo.offset = [demo.offset[0] + setting(demo, 'x', 0) * passed, demo.offset[1] + setting(demo, 'y', -0.5) * passed];
        }
        shade(pen, width, height, demo, 200, function (u, v) { return arrows(u + demo.offset[0], v + demo.offset[1]); });
    }

    // Two pictures, cropped so that their eyes line up
    var BLENDED = ['Charlie', 'Boss'].map(function (name) { return '/Assets/Images/Lessons/Fragment%20Shaders/Blend%20' + name + '.webp'; });

    function blend(pen, width, height, demo) {
        var t = setting(demo, 'sway', 0) ? 0.5 - 0.5 * Math.cos(demo.time * 0.9) : setting(demo, 't', 0.5);
        var sum = setting(demo, 'sum', 0);
        if (setting(demo, 'clamp', 0)) { t = Math.min(1, Math.max(0, t)); }
        if (!demo.pair) {
            demo.pair = BLENDED.map(function (source) {
                var picture = new Image();
                picture.onload = function () { demo.stale = true; };
                picture.src = source;
                return picture;
            });
        }
        if (demo.output) { demo.output.textContent = 'lerp(charlie, boss, ' + t.toFixed(2) + ')'; }
        if (!demo.pair.every(function (picture) { return picture.complete && picture.naturalWidth; })) { return; }
        if (t < 0 || t > 1) { overshoot(pen, demo, width, height, t); return; }

        pen.drawImage(demo.pair[0], 0, 0, width, height);
        pen.save();
        if (sum) { pen.globalCompositeOperation = 'lighter'; } else { pen.globalAlpha = t; }
        pen.drawImage(demo.pair[1], 0, 0, width, height);
        pen.restore();
    }

    // What a Lerp gives when T is below 0 or above 1: it carries on in a straight line, past both of the colours
    function overshoot(pen, demo, width, height, t) {
        if (!demo.pixels) {
            var canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            var spare = canvas.getContext('2d', { willReadFrequently: true });
            demo.pixels = demo.pair.map(function (picture) {
                spare.drawImage(picture, 0, 0, width, height);
                return spare.getImageData(0, 0, width, height).data;
            });
        }
        var from = demo.pixels[0], to = demo.pixels[1], image = pen.createImageData(width, height), out = image.data;
        for (var i = 0; i < out.length; i++) {
            out[i] = i % 4 === 3 ? 255 : from[i] + (to[i] - from[i]) * t;
        }
        pen.putImageData(image, 0, 0);
    }

    function lerpGraph(pen, width, height, demo) {
        var t = setting(demo, 't', 0.5);
        var left = width * 0.14, right = width * 0.9, bottom = height * 0.86, top = height * 0.1;
        var a = 10, b = 30;
        function at(share) { return [lerp(left, right, share), lerp(bottom - height * 0.14, top + height * 0.08, share)]; }
        var here = at(t);

        pen.strokeStyle = themeColour('#273a31');
        pen.lineWidth = 1;
        for (var i = 0; i <= 10; i++) {
            line(pen, [lerp(left, right, i / 10), top], [lerp(left, right, i / 10), bottom]);
            line(pen, [left, lerp(bottom, top, i / 10)], [right, lerp(bottom, top, i / 10)]);
        }
        pen.strokeStyle = themeColour('#a2c0b5');
        pen.lineWidth = 2;
        line(pen, [left, top], [left, bottom]);
        line(pen, [left, bottom], [right, bottom]);

        pen.strokeStyle = themeColour('#41c090');
        pen.lineWidth = 5;
        line(pen, at(0), at(1));
        pen.setLineDash([6, 7]);
        pen.strokeStyle = '#f5f5f5';
        pen.lineWidth = 2;
        line(pen, here, [here[0], bottom]);
        line(pen, here, [left, here[1]]);
        pen.setLineDash([]);
        dot(pen, at(0), 8, themeColour('#41c090'));
        dot(pen, at(1), 8, themeColour('#41c090'));
        dot(pen, here, 11, '#f5f5f5');

        pen.fillStyle = '#d7e0db';
        pen.font = '500 22px "IBM Plex Mono", monospace';
        pen.textBaseline = 'middle';
        pen.textAlign = 'right';
        pen.fillText(a, left - 12, at(0)[1]);
        pen.fillText(b, left - 12, at(1)[1]);
        pen.textAlign = 'center';
        pen.fillText('0%', left, bottom + 24);
        pen.fillText('50%', (left + right) / 2, bottom + 24);
        pen.fillText('100%', right - 8, bottom + 24);
        if (demo.output) { demo.output.textContent = 'lerp(' + a + ', ' + b + ', ' + t.toFixed(2) + ')  →  ' + lerp(a, b, t).toFixed(1); }
    }

    // A still picture of a flame, as a texture would be
    function flame(u, v) {
        if (v < 0.02 || v > 1) { return [0, 0, 0]; }
        var reach = 0.36 * Math.pow(v, 0.3) * Math.pow(1 - v, 0.85);
        var heat = clamp((1 - Math.abs(u - 0.5) / Math.max(reach, 0.001)) * 1.5) * clamp((v - 0.02) * 14) * (1.15 - v * 0.6);
        return [clamp(heat * 2.2), clamp(heat * 1.7 - 0.45), clamp(heat * 1.6 - 1.05)];
    }

    function fire(pen, width, height, demo) {
        var strength = setting(demo, 'strength', 0.35);
        var rise = demo.time * setting(demo, 'speed', 1.2);
        var transparent = setting(demo, 'transparent', 0);
        var graph = setting(demo, 'graph', 0), middle = setting(demo, 'middle', 0.5);
        // The fragment shader: noise that moves upwards is added to the UV, then the flame is sampled there
        shade(pen, width, height, demo, 130, function (u, v) {
            var push = graph ? (NOISES.gradient(u * 5, v * 5 - rise) - middle) * strength
                : (noise(u * 5, v * 5 - rise) - 0.5) * strength * Math.min(1, v * 2);     // the bottom holds still
            var colour = flame(u + push, v + push);
            if (!transparent) { return colour; }
            // The red channel makes a good alpha: black has none, so it disappears. Dividing by it keeps the edges bright
            var alpha = colour[0];
            return alpha ? [1, colour[1] / alpha, colour[2] / alpha, alpha] : [0, 0, 0, 0];
        });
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

    function mix(level) {       // deep to bright, in the page's colour
        var t = Math.max(0, Math.min(1, (level - 0.2) / 0.6));
        return DEEP.map(function (part, i) { return Math.round(part + (BRIGHT[i] - part) * t); });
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
