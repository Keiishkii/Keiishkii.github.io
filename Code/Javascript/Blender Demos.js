/* Blender Demos.js  (styles: Lesson.css, needs Shader Demos.js loaded after it)
 *
 * More live pictures, for the modelling, rigging and animation lessons. Shader Demos.js runs them, and explains the markup
 * for their sliders, choices and readouts. Here X is right, Y is away and Z is up, as in Blender.
 *
 *   space      x, y, z: a point in space, and its coordinates. Without a z, it is a flat graph. With a readout
 *   transform  kind: move, rotate, scale or mirror.  amount: from -1 to 1. A house, with an outline of where it began
 *   projection view: perspective or orthographic.  turn: the camera, from -1 to 1. Rows of cubes that are all the same size
 *   arm        shoulder, elbow, wrist: angles, in degrees.  ik: 1 follows the pointer instead, and works the angles out
 *   weights    bend: in degrees.  paint: smooth or hard. An arm with two bones, coloured by how much it follows the second
 *   between    between: how many frames there are between two key poses.  curve: constant, linear or bezier. A jump,
 *              with its timeline. With a readout
 */
window.lessonDemos = (function () {
    'use strict';

    var MINT = '#41c090', PALE = '#8cab99', DIM = '#33473d', WHITE = '#f5f5f5';
    var AXES = { x: '#e5534b', y: '#7fb93b', z: '#4b8fe5' };        // Blender's own colours for them
    var RADIANS = Math.PI / 180;

    function clamp(value) { return Math.max(0, Math.min(1, value)); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function ease(t) { return t * t * (3 - 2 * t); }
    function setting(demo, name, fallback) { return demo.settings[name] === undefined ? fallback : demo.settings[name]; }

    /* ---------- drawing in 3D ---------- */

    // A camera that looks at the middle of the scene. Gives a function from a point to its place on the canvas, and how far away it is
    function camera(width, height, options) {
        var turn = options.turn, tilt = options.tilt, distance = options.distance, zoom = options.zoom;
        var middle = options.middle || [0, 0, 0];
        return function (point) {
            var x = point[0] - middle[0], y = point[1] - middle[1], z = point[2] - middle[2];
            var across = x * Math.cos(turn) + y * Math.sin(turn);
            var away = -x * Math.sin(turn) + y * Math.cos(turn);
            var up = z * Math.cos(tilt) + away * Math.sin(tilt);
            var depth = away * Math.cos(tilt) - z * Math.sin(tilt) + distance;
            var size = zoom * (options.flat ? 1 : distance / Math.max(0.1, depth));
            return [width / 2 + across * size, height * (options.level || 0.5) - up * size, depth];
        };
    }

    function path(pen, points, close) {
        pen.beginPath();
        points.forEach(function (point, i) { pen[i ? 'lineTo' : 'moveTo'](point[0], point[1]); });
        if (close) { pen.closePath(); }
    }

    function line(pen, a, b, colour, thickness, dashes) {
        pen.setLineDash(dashes || []);
        pen.strokeStyle = colour;
        pen.lineWidth = thickness;
        path(pen, [a, b]);
        pen.stroke();
        pen.setLineDash([]);
    }

    function dot(pen, at, radius, colour) {
        pen.fillStyle = colour;
        pen.beginPath();
        pen.arc(at[0], at[1], radius, 0, Math.PI * 2);
        pen.fill();
    }

    function label(pen, text, x, y, colour, size) {
        pen.fillStyle = colour;
        pen.font = '600 ' + (size || 18) + 'px "Space Grotesk", sans-serif';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.fillText(text, x, y);
    }

    // The floor: a grid with the X and Y axes drawn over it
    function grid(pen, view, reach) {
        for (var i = -reach; i <= reach; i++) {
            line(pen, view([i, -reach, 0]), view([i, reach, 0]), i ? DIM : AXES.y, i ? 1.2 : 2.5);
            line(pen, view([-reach, i, 0]), view([reach, i, 0]), i ? DIM : AXES.x, i ? 1.2 : 2.5);
        }
    }

    // Flat faces, the furthest away first. Each is lit by the way it points
    function solid(pen, view, points, faces, colour) {
        var seen = points.map(view);
        faces.map(function (face) {
            var a = points[face[0]], b = points[face[1]], c = points[face[2]];
            var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
            var length = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
            return {
                corners: face.map(function (i) { return seen[i]; }),
                depth: face.reduce(function (sum, i) { return sum + seen[i][2]; }, 0) / face.length,
                light: 0.52 + 0.48 * Math.abs((n[0] * 0.35 - n[1] * 0.5 + n[2] * 0.8) / length)
            };
        }).sort(function (a, b) { return b.depth - a.depth; }).forEach(function (face) {
            path(pen, face.corners, true);
            pen.fillStyle = 'rgb(' + colour.map(function (part) { return Math.round(part * face.light); }).join() + ')';
            pen.fill();
            pen.strokeStyle = '#0a120f';
            pen.lineWidth = 2;
            pen.lineJoin = 'round';
            pen.stroke();
        });
    }

    /* ---------- space ---------- */

    function space(pen, width, height, demo) {
        var flat = demo.settings.z === undefined;
        var x = setting(demo, 'x', 2), y = setting(demo, 'y', 1), z = flat ? 0 : setting(demo, 'z', 2);
        var place;

        if (flat) {         // a sheet of paper: X across, and Y up
            var step = height / 7.6;
            place = function (point) { return [width / 2 + point[0] * step, height / 2 - point[1] * step]; };
            grid(pen, place, 3);
            line(pen, place([x, 0]), place([x, y]), AXES.y, 2.5, [7, 7]);
            line(pen, place([0, y]), place([x, y]), AXES.x, 2.5, [7, 7]);
            label(pen, 'X', place([3.35, 0])[0], place([3.35, 0])[1], AXES.x, 24);
            label(pen, 'Y', place([0, 3.4])[0], place([0, 3.4])[1], AXES.y, 24);
        } else {
            place = camera(width, height, { turn: 0.55 + Math.sin(demo.time * 0.35) * 0.18, tilt: 0.42, distance: 13, zoom: height / 8.4, middle: [0, 0, 0.9] });
            grid(pen, place, 3);
            line(pen, place([0, 0, 0]), place([0, 0, 3]), AXES.z, 2.5);
            line(pen, place([0, 0, 0]), place([x, 0, 0]), AXES.x, 6);
            line(pen, place([x, 0, 0]), place([x, y, 0]), AXES.y, 6);
            line(pen, place([x, y, 0]), place([x, y, z]), AXES.z, 6);
            label(pen, 'X', place([3.5, 0, 0])[0], place([3.5, 0, 0])[1], AXES.x, 24);
            label(pen, 'Y', place([0, 3.5, 0])[0], place([0, 3.5, 0])[1], AXES.y, 24);
            label(pen, 'Z', place([0, 0, 3.35])[0], place([0, 0, 3.35])[1], AXES.z, 24);
        }
        dot(pen, place([0, 0, 0]), 5, WHITE);
        dot(pen, place([x, y, z]), 12, '#050706');
        dot(pen, place([x, y, z]), 9, WHITE);
        if (demo.output) { demo.output.textContent = flat ? '( X ' + x + ', Y ' + y + ' )' : '( X ' + x + ', Y ' + y + ', Z ' + z + ' )'; }
    }

    /* ---------- transformations ---------- */

    // A small house with a chimney on one side, so that turning or mirroring it can be seen
    var HOUSE = [[-0.8, -1, 0], [0.8, -1, 0], [0.8, 1, 0], [-0.8, 1, 0], [-0.8, -1, 1.1], [0.8, -1, 1.1], [0.8, 1, 1.1], [-0.8, 1, 1.1], [0, -1, 1.9], [0, 1, 1.9]];
    var HOUSE_FACES = [[0, 1, 5, 8, 4], [2, 3, 7, 9, 6], [1, 2, 6, 5], [3, 0, 4, 7], [5, 6, 9, 8], [7, 4, 8, 9], [3, 2, 1, 0]];
    var CHIMNEY = [[0.25, 0.1, 1.2], [0.6, 0.1, 1.2], [0.6, 0.5, 1.2], [0.25, 0.5, 1.2], [0.25, 0.1, 2.1], [0.6, 0.1, 2.1], [0.6, 0.5, 2.1], [0.25, 0.5, 2.1]];
    var BOX = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]];

    function transform(pen, width, height, demo) {
        var kind = setting(demo, 'kind', 'move');
        var amount = setting(demo, 'amount', 0.6);
        var place = camera(width, height, { turn: 0.6, tilt: 0.4, distance: 14, zoom: height / 7.4, middle: [0, 0, 0.75] });
        var points = HOUSE.concat(CHIMNEY);
        var faces = HOUSE_FACES.concat(BOX.map(function (face) { return face.map(function (i) { return i + HOUSE.length; }); }));

        function change(point) {
            var x = point[0], y = point[1], z = point[2];
            if (kind === 'move') { return [x + amount * 2.2, y, z]; }
            if (kind === 'rotate') {
                var angle = amount * Math.PI;
                return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z];
            }
            if (kind === 'scale') { var size = Math.pow(1.75, amount); return [x * size, y * size, z * size]; }
            return [amount < 0 ? -x : x, y, z];         // mirrored through X
        }

        grid(pen, place, 3);
        solid(pen, place, points.map(change), faces, [92, 206, 162]);
        pen.globalAlpha = 0.7;
        faces.forEach(function (face) {
            path(pen, face.map(function (i) { return place(points[i]); }), true);
            pen.setLineDash([4, 6]);
            pen.strokeStyle = WHITE;
            pen.lineWidth = 1.2;
            pen.stroke();
        });
        pen.setLineDash([]);
        pen.globalAlpha = 1;
        if (demo.output) {
            demo.output.textContent = kind === 'move' ? 'Move X: ' + (amount * 2.2).toFixed(2) + ' m' :
                kind === 'rotate' ? 'Rotate Z: ' + Math.round(amount * 180) + '°' :
                kind === 'scale' ? 'Scale: ' + Math.pow(1.75, amount).toFixed(2) : amount < 0 ? 'Mirrored on X' : 'Not mirrored';
        }
    }

    /* ---------- perspective and orthographic ---------- */

    function projection(pen, width, height, demo) {
        var flat = setting(demo, 'view', 'perspective') === 'orthographic';
        var place = camera(width, height, { turn: 0.35 + setting(demo, 'turn', 0) * 0.35, tilt: 0.38, distance: 9, zoom: height / 6.6, middle: [0, 1.5, 0.2], flat: flat });
        for (var i = -3; i <= 7; i++) { if (Math.abs(i) <= 3) { line(pen, place([i, -3, 0]), place([i, 7, 0]), DIM, 1.2); } line(pen, place([-3, i, 0]), place([3, i, 0]), DIM, 1.2); }
        [6, 4, 2, 0, -2].forEach(function (y) {
            [-1.5, 1.5].forEach(function (x) {
                var s = 0.5;
                solid(pen, place, [[x - s, y - s, 0], [x + s, y - s, 0], [x + s, y + s, 0], [x - s, y + s, 0], [x - s, y - s, 1], [x + s, y - s, 1], [x + s, y + s, 1], [x - s, y + s, 1]], BOX, [92, 206, 162]);
            });
        });
    }

    /* ---------- a rigged arm ---------- */

    var BONES = [170, 150, 78];             // how long the upper arm, forearm and hand are
    var THICK = [[34, 25], [25, 17], [17, 22]];

    function bone(pen, from, to, colour) {      // Blender's own shape for one
        var x = to[0] - from[0], y = to[1] - from[1];
        var wide = 0.09;
        path(pen, [from, [from[0] + x * 0.14 - y * wide, from[1] + y * 0.14 + x * wide], to, [from[0] + x * 0.14 + y * wide, from[1] + y * 0.14 - x * wide]], true);
        pen.fillStyle = colour;
        pen.fill();
        pen.strokeStyle = '#050706';
        pen.lineWidth = 1.5;
        pen.stroke();
        dot(pen, from, 6, colour);
        dot(pen, to, 5, colour);
    }

    function arm(pen, width, height, demo) {
        var ik = setting(demo, 'ik', 0);
        var root = [width * 0.24, height * 0.5];
        var angles;
        var target = null;

        if (ik) {
            // Without a pointer, the target draws a slow figure of eight
            target = demo.pointer ? [demo.pointer[0] * width, demo.pointer[1] * height] :
                [width * (0.62 + 0.2 * Math.cos(demo.time * 0.8)), height * (0.5 + 0.3 * Math.sin(demo.time * 1.6))];
            // The hand points along the way to the target. The law of cosines then gives the shoulder and the elbow
            var way = Math.atan2(target[1] - root[1], target[0] - root[0]);
            var far = Math.sqrt(Math.pow(target[0] - root[0], 2) + Math.pow(target[1] - root[1], 2));
            var hand = way * 0.6;
            var wristAt = [target[0] - Math.cos(hand) * BONES[2], target[1] - Math.sin(hand) * BONES[2]];
            if (far > BONES[0] + BONES[1]) { hand = way; wristAt = [target[0] - Math.cos(way) * BONES[2], target[1] - Math.sin(way) * BONES[2]]; }
            var toWrist = Math.atan2(wristAt[1] - root[1], wristAt[0] - root[0]);
            var reach = Math.max(40, Math.min(BONES[0] + BONES[1] - 0.5, Math.sqrt(Math.pow(wristAt[0] - root[0], 2) + Math.pow(wristAt[1] - root[1], 2))));
            var shoulder = toWrist + Math.acos(Math.max(-1, Math.min(1, (BONES[0] * BONES[0] + reach * reach - BONES[1] * BONES[1]) / (2 * BONES[0] * reach))));
            var elbowAt = [root[0] + Math.cos(shoulder) * BONES[0], root[1] + Math.sin(shoulder) * BONES[0]];
            var end = [root[0] + Math.cos(toWrist) * reach, root[1] + Math.sin(toWrist) * reach];
            angles = [shoulder, Math.atan2(end[1] - elbowAt[1], end[0] - elbowAt[0]), hand];
        } else {
            // Each bone turns with the one before it, so the angles add up
            var a = -setting(demo, 'shoulder', -30) * RADIANS;
            var b = a - setting(demo, 'elbow', 60) * RADIANS;
            angles = [a, b, b - setting(demo, 'wrist', 15) * RADIANS];
        }

        var joints = [root];
        angles.forEach(function (angle, i) { joints.push([joints[i][0] + Math.cos(angle) * BONES[i], joints[i][1] + Math.sin(angle) * BONES[i]]); });

        // The mesh, see-through so that the bones show
        pen.fillStyle = '#26352e';
        pen.fillRect(0, root[1] - 95, root[0] - 24, 190);
        for (var i = 0; i < 3; i++) {
            var from = joints[i], to = joints[i + 1], n = [-Math.sin(angles[i]), Math.cos(angles[i])];
            pen.fillStyle = '#3d554a';
            path(pen, [[from[0] + n[0] * THICK[i][0], from[1] + n[1] * THICK[i][0]], [to[0] + n[0] * THICK[i][1], to[1] + n[1] * THICK[i][1]],
                [to[0] - n[0] * THICK[i][1], to[1] - n[1] * THICK[i][1]], [from[0] - n[0] * THICK[i][0], from[1] - n[1] * THICK[i][0]]], true);
            pen.fill();
            dot(pen, from, THICK[i][0], '#3d554a');
            dot(pen, to, THICK[i][1], '#3d554a');
        }
        for (i = 0; i < 3; i++) { bone(pen, joints[i], joints[i + 1], MINT); }
        if (target) {
            pen.strokeStyle = WHITE;
            pen.lineWidth = 3;
            pen.beginPath();
            pen.arc(target[0], target[1], 15, 0, Math.PI * 2);
            pen.stroke();
            line(pen, [target[0] - 23, target[1]], [target[0] + 23, target[1]], WHITE, 2);
            line(pen, [target[0], target[1] - 23], [target[0], target[1] + 23], WHITE, 2);
        }
    }

    /* ---------- weights ---------- */

    // Blender's colours for weights: blue is none, then green and yellow, up to red for all of it
    function heat(weight) {
        return 'hsl(' + Math.round((1 - clamp(weight)) * 240) + ', 85%, 48%)';
    }

    function weights(pen, width, height, demo) {
        var bend = setting(demo, 'bend', 70) * RADIANS;
        var hard = setting(demo, 'paint', 'smooth') === 'hard';
        var LONG = 26, ROUND = 6, start = width * 0.12, end = width * 0.88, middle = [width / 2, height * 0.66], thick = height * 0.12;
        var points = [], follow = [];

        // For each vertex: where each bone would put it, added together by weight
        for (var i = 0; i <= LONG; i++) {
            for (var j = 0; j <= ROUND; j++) {
                var x = lerp(start, end, i / LONG), y = middle[1] + (j / ROUND - 0.5) * 2 * thick;
                var weight = hard ? (i > LONG / 2 ? 1 : 0) : ease(clamp((x - middle[0]) / (width * 0.26) + 0.5));
                var dx = x - middle[0], dy = y - middle[1];
                var turned = [middle[0] + dx * Math.cos(-bend) - dy * Math.sin(-bend), middle[1] + dx * Math.sin(-bend) + dy * Math.cos(-bend)];
                points.push([lerp(x, turned[0], weight), lerp(y, turned[1], weight)]);
                follow.push(weight);
            }
        }
        for (i = 0; i < LONG; i++) {
            for (j = 0; j < ROUND; j++) {
                var at = i * (ROUND + 1) + j;
                path(pen, [points[at], points[at + ROUND + 1], points[at + ROUND + 2], points[at + 1]], true);
                pen.fillStyle = heat((follow[at] + follow[at + ROUND + 1]) / 2);
                pen.fill();
                pen.strokeStyle = '#05070699';
                pen.lineWidth = 1.2;
                pen.stroke();
            }
        }
        bone(pen, [start, middle[1]], middle, PALE);
        bone(pen, middle, [middle[0] + Math.cos(-bend) * (end - middle[0]), middle[1] + Math.sin(-bend) * (end - middle[0])], WHITE);
    }

    /* ---------- in-betweens ---------- */

    // Three key poses of a jump. Angles are in degrees from straight down, and positive ones point forwards
    var POSES = [
        { x: 0.17, y: 0.285, body: 38, thighs: [78, 70], shins: [-42, -46], arms: [-58, -66], hands: [-30, -36] },
        { x: 0.50, y: 0.56, body: 8, thighs: [52, -34], shins: [-6, -62], arms: [150, 128], hands: [164, 140] },
        { x: 0.83, y: 0.31, body: 24, thighs: [70, 58], shins: [-34, -40], arms: [66, 50], hands: [92, 78] }
    ];

    function mix(a, b, t) {
        function part(name) { return a[name].map(function (value, i) { return lerp(value, b[name][i], t); }); }
        return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), body: lerp(a.body, b.body, t), thighs: part('thighs'), shins: part('shins'), arms: part('arms'), hands: part('hands') };
    }

    function figure(pen, pose, width, floor, colour, thickness) {
        var size = floor * 0.17;
        var hips = [pose.x * width, floor - (pose.y - 0.03) * floor];
        function out(from, angle, length) { return [from[0] + Math.sin(angle * RADIANS) * length, from[1] + Math.cos(angle * RADIANS) * length]; }
        var neck = out(hips, 180 - pose.body, size * 1.35);
        pen.lineCap = pen.lineJoin = 'round';
        pen.strokeStyle = colour;
        pen.lineWidth = thickness;
        pose.thighs.forEach(function (angle, i) {
            var knee = out(hips, angle, size * 0.85), foot = out(knee, pose.shins[i], size * 0.85);
            path(pen, [hips, knee, foot, [foot[0] + size * 0.22, foot[1]]]);
            pen.stroke();
            var elbow = out(neck, pose.arms[i], size * 0.62);
            path(pen, [neck, elbow, out(elbow, pose.hands[i], size * 0.58)]);
            pen.stroke();
        });
        path(pen, [hips, neck]);
        pen.stroke();
        dot(pen, out(neck, 180 - pose.body, size * 0.36), size * 0.32, colour);
        pen.lineCap = 'butt';
    }

    function between(pen, width, height, demo) {
        var extra = setting(demo, 'between', 5);
        var curve = setting(demo, 'curve', 'linear');
        var gap = extra + 1;                        // frames from one key pose to the next
        var last = gap * 2;
        var floor = height * 0.8;
        var bar = height * 0.9;

        function poseAt(frame) {
            var key = Math.min(1, Math.floor(frame / gap));
            var t = (frame - key * gap) / gap;
            if (curve === 'constant') { t = Math.floor(t); }
            if (curve === 'bezier') { t = ease(t); }
            return mix(POSES[key], POSES[key + 1], t);
        }

        // The whole jump always takes as long, so fewer frames means a choppier one. Then it waits
        var frame = Math.min(last, Math.floor((demo.time % 3.2) / 2.2 * (last + 1)));
        line(pen, [0, floor], [width, floor], DIM, 3);
        for (var i = 0; i <= last; i++) {
            if (i % gap) { figure(pen, poseAt(i), width, floor, '#41c09038', 3); }
        }
        for (i = 0; i <= last; i += gap) { figure(pen, poseAt(i), width, floor, '#a2c0b588', 4); }
        figure(pen, poseAt(frame), width, floor, WHITE, 7);

        // The timeline: diamonds are key frames, as in Blender
        function along(at) { return width * lerp(0.08, 0.92, at / last); }
        pen.fillStyle = '#181f1c';
        pen.fillRect(width * 0.04, bar - 20, width * 0.92, 40);
        for (i = 0; i <= last; i++) {
            if (i % gap) { dot(pen, [along(i), bar], 4, MINT); continue; }
            path(pen, [[along(i), bar - 11], [along(i) + 11, bar], [along(i), bar + 11], [along(i) - 11, bar]], true);
            pen.fillStyle = '#ffbe46';
            pen.fill();
        }
        line(pen, [along(frame), bar - 26], [along(frame), bar + 24], '#4b8fe5', 4);
        if (demo.output) {
            demo.output.textContent = 'Frame ' + (frame + 1) + ' of ' + (last + 1) + '  →  ' + (frame % gap ? 'in-between' : 'key pose');
        }
    }

    return { space: space, transform: transform, projection: projection, arm: arm, weights: weights, between: between };
})();
