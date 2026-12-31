/* Blender Demos.js  (styles: Lesson.css, needs Shader Demos.js loaded after it)
 *
 * More live pictures, for the modelling, rigging and animation lessons. Shader Demos.js runs them, and explains the markup
 * for their sliders, choices and readouts. Here X is right, Y is away and Z is up, as in Blender.
 *
 *   space      x, y, z: a point in space, and its coordinates. Without a z, it is a flat graph. With a readout.
 *              The point can be dragged. In 3D that moves it level with the ground, and the arrow above it moves it up and down
 *   planes     facing: all, xy, xz or yz. Three planes that cross where the axes do, with the right angle marked on each.
 *              Choosing one turns the view to face it, so that its corner looks square. With a readout
 *   transform  kind: move, rotate, scale or mirror.  amount: from -1 to 1. The player character, with an outline of where
 *              they began. Two of their arms are thicker, so that turning or mirroring them can be seen
 *   projection view: perspective or orthographic.  turn: the camera, from -1 to 1. Rows of cubes that are all the same size
 *   arm        shoulder, elbow, wrist: angles, in degrees.  ik: 1 follows the pointer instead, and works the angles out
 *              boss: 1 draws The Boss behind the bones, with his arm following them
 *   weights    bend: in degrees.  paint: smooth or hard. An arm with two bones, coloured by how much it follows the second
 *   between    between: how many frames there are between two key poses.  curve: constant, linear or bezier. A jump,
 *              with its timeline. With a readout
 *   tweens     tweens: manual or none. The same jump, with or without the poses that were added by hand between
 *              its key poses. The timeline shows key poses, manual in-betweens and interpolated frames differently. With a readout
 */
window.lessonDemos = (function () {
    'use strict';

    var MINT = themeColour('#41c090'), PALE = themeColour('#8cab99'), DIM = themeColour('#33473d'), WHITE = '#f5f5f5';
    var AXES = { x: '#e5534b', y: '#7fb93b', z: '#4b8fe5' };        // Blender's own colours for them
    var RADIANS = Math.PI / 180;
    var ARROW = 0.95;       // how far the tip of the arrow is above the point, in space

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
            pen.strokeStyle = themeColour('#0a120f');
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
            demo.handles = [{ at: place([x, y]), moves: ['x', 'y'], place: function (to) { return place([to.x, to.y]); } }];
        } else {
            // The view sways, but holds still while something is being dragged
            if (demo.sway === undefined) { demo.sway = demo.lastTime = demo.time; }
            if (demo.held === null) { demo.sway += demo.time - demo.lastTime; }
            demo.lastTime = demo.time;
            place = camera(width, height, { turn: 0.55 + Math.sin(demo.sway * 0.35) * 0.18, tilt: 0.42, distance: 13, zoom: height / 8.4, middle: [0, 0, 0.9] });
            grid(pen, place, 3);
            line(pen, place([0, 0, 0]), place([0, 0, 3]), AXES.z, 2.5);
            line(pen, place([0, 0, 0]), place([x, 0, 0]), AXES.x, 6);
            line(pen, place([x, 0, 0]), place([x, y, 0]), AXES.y, 6);
            line(pen, place([x, y, 0]), place([x, y, z]), AXES.z, 6);
            label(pen, 'X', place([3.5, 0, 0])[0], place([3.5, 0, 0])[1], AXES.x, 24);
            label(pen, 'Y', place([0, 3.5, 0])[0], place([0, 3.5, 0])[1], AXES.y, 24);
            label(pen, 'Z', place([0, 0, 3.35])[0], place([0, 0, 3.35])[1], AXES.z, 24);

            // The arrow, like the one on Blender's Move tool
            var tip = place([x, y, z + ARROW]), under = place([x, y, z + ARROW - 0.3]);
            line(pen, place([x, y, z]), under, AXES.z, 3);
            pen.fillStyle = AXES.z;
            path(pen, [tip, [under[0] - 9, under[1]], [under[0] + 9, under[1]]], true);
            pen.fill();
            demo.handles = [
                { at: place([x, y, z]), moves: ['x', 'y'], place: function (to) { return place([to.x, to.y, z]); } },
                { at: place([x, y, z + ARROW - 0.15]), moves: ['z'], place: function (to) { return place([x, y, to.z + ARROW - 0.15]); } }
            ];
        }
        dot(pen, place([0, 0, 0]), 5, WHITE);
        dot(pen, place([x, y, z]), 12, '#050706');
        dot(pen, place([x, y, z]), 9, WHITE);
        if (demo.output) { demo.output.textContent = flat ? '( X ' + x + ', Y ' + y + ' )' : '( X ' + x + ', Y ' + y + ', Z ' + z + ' )'; }
    }

    /* ---------- planes ---------- */

    // Looking straight at a plane, a right angle looks like one. From anywhere else it is squashed
    var FACING = { all: { turn: 0.6, tilt: 0.46 }, xy: { turn: 0, tilt: Math.PI / 2 }, xz: { turn: 0, tilt: 0 }, yz: { turn: Math.PI / 2, tilt: 0 } };
    var NAMES = ['X', 'Y', 'Z'], COLOURS = [AXES.x, AXES.y, AXES.z];
    // Each plane by the two axes that lie in it, and the corner of it that faces the usual view
    var PLANES = [{ name: 'xy', a: 0, b: 1, front: [1, -1] }, { name: 'xz', a: 0, b: 2, front: [1, 1] }, { name: 'yz', a: 1, b: 2, front: [-1, 1] }];
    var stillness = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

    function planes(pen, width, height, demo) {
        var facing = demo.settings.facing || 'all';
        var goal = FACING[facing];
        if (!demo.view) { demo.view = { turn: goal.turn, tilt: goal.tilt, all: 1, xy: 0, xz: 0, yz: 0, time: demo.time }; }
        var view = demo.view;
        var part = stillness && stillness.matches ? 1 : 1 - Math.exp(-(demo.time - view.time) * 5);     // how much of the way to go in this frame
        view.time = demo.time;
        view.turn = lerp(view.turn, goal.turn, part);
        view.tilt = lerp(view.tilt, goal.tilt, part);
        Object.keys(FACING).forEach(function (name) { view[name] = lerp(view[name], name === facing ? 1 : 0, part); });

        var place = camera(width, height, { turn: view.turn + Math.sin(demo.time * 0.4) * 0.16 * view.all, tilt: view.tilt, distance: 13, zoom: height / 6.9 });
        var SIZE = 2.3, REACH = 2.75;
        var parts = [];

        // Where two amounts along two of the axes are in space
        function on(plane, a, b) { var point = [0, 0, 0]; point[plane.a] = a; point[plane.b] = b; return point; }
        function add(middle, draw) { parts.push({ depth: place(middle)[2], draw: draw }); }

        // The planes cross, so each is drawn as four corners, from the furthest to the nearest
        PLANES.forEach(function (plane) {
            var shown = Math.max(view.all, view[plane.name]);
            [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (side) {
                add(on(plane, side[0] * SIZE / 2, side[1] * SIZE / 2), function () {
                    path(pen, [on(plane, 0, 0), on(plane, side[0] * SIZE, 0), on(plane, side[0] * SIZE, side[1] * SIZE), on(plane, 0, side[1] * SIZE)].map(place), true);
                    pen.fillStyle = PALE;
                    pen.globalAlpha = 0.05 + 0.13 * shown;
                    pen.fill();
                    pen.globalAlpha = 0.2 + 0.5 * shown;
                    pen.setLineDash([]);
                    pen.lineWidth = 1.5;
                    pen.strokeStyle = PALE;
                    pen.stroke();
                    pen.globalAlpha = 1;
                });
            });
        });
        // Each half of an axis is just in front of the corners that it borders
        COLOURS.forEach(function (colour, axis) {
            [1, -1].forEach(function (side) {
                var end = [0, 0, 0], middle = [0, 0, 0];
                end[axis] = side * (side > 0 ? REACH : SIZE);
                middle[axis] = side * SIZE / 2;
                parts.push({ depth: place(middle)[2] - 0.9, draw: function () { line(pen, place([0, 0, 0]), place(end), colour, side > 0 ? 6 : 3); } });
            });
        });
        parts.sort(function (a, b) { return b.depth - a.depth; });
        parts.forEach(function (one) { one.draw(); });

        // The right angles. Facing a plane, its mark is between the ends of the axes that have their names on
        function mark(plane, side, strength) {
            if (strength < 0.02) { return; }
            var a = side[0] * 0.7, b = side[1] * 0.7;
            pen.globalAlpha = strength * 0.28;
            path(pen, [on(plane, 0, 0), on(plane, a, 0), on(plane, a, b), on(plane, 0, b)].map(place), true);
            pen.fillStyle = MINT;
            pen.fill();
            pen.globalAlpha = strength;
            // The two sides along the axes in their colours, so it is clear which two meet there
            line(pen, place([0, 0, 0]), place(on(plane, a, 0)), COLOURS[plane.a], 5);
            line(pen, place([0, 0, 0]), place(on(plane, 0, b)), COLOURS[plane.b], 5);
            line(pen, place(on(plane, a, 0)), place(on(plane, a, b)), WHITE, 3);
            line(pen, place(on(plane, a, b)), place(on(plane, 0, b)), WHITE, 3);
            var text = place(on(plane, side[0] * 1.25, side[1] * 1.1));
            label(pen, '90°', text[0], text[1], WHITE, 22);
            pen.globalAlpha = 1;
        }
        PLANES.forEach(function (plane) {
            mark(plane, plane.front, view.all);
            mark(plane, [1, 1], view[plane.name]);
        });

        // The name of an axis that points straight at the viewer would only cover the middle
        NAMES.forEach(function (name, axis) {
            var end = [0, 0, 0];
            end[axis] = REACH + 0.32;
            var at = place(end);
            if (Math.hypot(at[0] - width / 2, at[1] - height / 2) > 60) { label(pen, name, at[0], at[1], COLOURS[axis], 26); }
        });
        dot(pen, place([0, 0, 0]), 6, WHITE);
        if (demo.output) {
            demo.output.textContent = facing === 'all' ? 'X, Y and Z all meet at 90°' : facing.charAt(0).toUpperCase() + ' and ' + facing.charAt(1).toUpperCase() + ' meet at 90°';
        }
    }

    /* ---------- transformations ---------- */

    // The player character, built from simple blocks: { points, parts }, where a part is a list of faces, and a face of points.
    // Fetched the first time it is drawn
    var CHARACTER = '/Assets/Models/Lessons/Player Character.json';
    var character = null, asked = false;
    var BOX = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]];

    function fetchCharacter(demo) {
        if (asked) { return; }
        asked = true;
        fetch(CHARACTER).then(function (reply) {
            if (!reply.ok) { throw new Error(reply.status); }
            return reply.json();
        }).then(function (model) {
            character = model;
            demo.stale = true;
        }).catch(function () { asked = false; });
    }

    // Its faces that point towards the camera, in the order to draw them: the furthest part first, and the furthest face of each part.
    // Each is lit by the way it points. Mirroring a mesh turns its faces inside out, so then it is the others that are wanted
    function facesSeen(view, points, mirrored) {
        var seen = points.map(view), colour = themeColour([92, 206, 162]);
        function furthest(a, b) { return b.depth - a.depth; }
        function middle(of) { return of.reduce(function (sum, i) { return sum + seen[i][2]; }, 0) / of.length; }

        return character.parts.map(function (part) {
            return {
                depth: middle([].concat.apply([], part)),
                faces: part.map(function (face) {
                    var corners = face.map(function (i) { return seen[i]; });
                    var area = corners.reduce(function (sum, a, i) {
                        var b = corners[(i + 1) % corners.length];
                        return sum + a[0] * b[1] - b[0] * a[1];
                    }, 0);
                    var a = points[face[0]], b = points[face[1]], c = points[face[2]];
                    var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
                    var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
                    var length = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1;
                    var light = 0.52 + 0.48 * Math.abs((n[0] * 0.35 - n[1] * 0.5 + n[2] * 0.8) / length);
                    return {
                        corners: corners,
                        depth: middle(face),
                        shown: mirrored ? area > 0 : area < 0,
                        colour: 'rgb(' + colour.map(function (part) { return Math.round(part * light); }).join() + ')'
                    };
                }).filter(function (face) { return face.shown; }).sort(furthest)
            };
        }).sort(furthest).reduce(function (all, part) { return all.concat(part.faces); }, []);
    }

    function paint(pen, faces) {
        pen.lineJoin = 'round';
        pen.lineWidth = 1.6;
        pen.strokeStyle = themeColour('#0a120f');
        faces.forEach(function (face) {
            path(pen, face.corners, true);
            pen.fillStyle = face.colour;
            pen.fill();
            pen.stroke();
        });
    }

    // The points of a line around the character, a little outside it. The faces are drawn with a thick edge, which fills in the
    // small details, then the edge of that shape is followed all the way around, and points that barely bend it are left out
    function outline(width, height, faces) {
        var shape = document.createElement('canvas');
        shape.width = width;
        shape.height = height;
        var pen = shape.getContext('2d', { willReadFrequently: true });
        pen.lineWidth = 12;
        pen.lineJoin = 'round';
        faces.forEach(function (face) { path(pen, face.corners, true); pen.fill(); pen.stroke(); });
        var pixels = pen.getImageData(0, 0, width, height).data;
        function inside(x, y) { return x >= 0 && y >= 0 && x < width && y < height && pixels[(y * width + x) * 4 + 3] > 127; }

        var start = 0;
        while (start < width * height && pixels[start * 4 + 3] <= 127) { start++; }
        if (start === width * height) { return []; }
        var AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];     // clockwise, from the right
        var x = start % width, y = Math.floor(start / width), first = [x, y], points = [], facing = 0;
        do {
            points.push([x, y]);
            for (var i = 0; i < 8; i++) {       // the first of its neighbours that is inside, starting from the left of the way it is facing
                var way = (facing + 6 + i) % 8;
                if (inside(x + AROUND[way][0], y + AROUND[way][1])) { break; }
            }
            facing = way;
            x += AROUND[way][0];
            y += AROUND[way][1];
        } while ((x !== first[0] || y !== first[1]) && points.length < 20000);

        function simpler(from, to) {        // the points between two that are needed to stay within 2 pixels of the line
            var a = points[from], b = points[to], most = 2, at = -1;
            var length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            for (var i = from + 1; i < to; i++) {
                var away = Math.abs((b[0] - a[0]) * (a[1] - points[i][1]) - (a[0] - points[i][0]) * (b[1] - a[1])) / length;
                if (away > most) { most = away; at = i; }
            }
            return at < 0 ? [a] : simpler(from, at).concat(simpler(at, to));
        }
        var half = Math.floor(points.length / 2);
        return simpler(0, half).concat(simpler(half, points.length - 1));
    }

    function transform(pen, width, height, demo) {
        var kind = setting(demo, 'kind', 'move');
        var amount = setting(demo, 'amount', 0.6);
        var mirrored = kind === 'mirror' && amount < 0;
        var place = camera(width, height, { turn: 0.45, tilt: 0.32, distance: 14, zoom: height / 6, middle: [0, 0, 1.65] });

        function change(point) {
            var x = point[0], y = point[1], z = point[2];
            if (kind === 'move') { return [x + amount * 2.2, y, z]; }
            if (kind === 'rotate') {
                var angle = amount * Math.PI;
                return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle), z];
            }
            if (kind === 'scale') { var size = Math.pow(1.75, amount); return [x * size, y * size, z * size]; }
            return [mirrored ? -x : x, y, z];         // mirrored through X
        }

        grid(pen, place, 3);
        if (character) {
            // Only worked out again when something has changed
            var now = kind + amount;
            if (demo.drawn !== now) {
                demo.drawn = now;
                demo.began = demo.began || outline(width, height, facesSeen(place, character.points, false));
                demo.seen = facesSeen(place, character.points.map(change), mirrored);
            }
            paint(pen, demo.seen);
            pen.globalAlpha = 0.8;
            path(pen, demo.began, true);
            pen.setLineDash([5, 6]);
            pen.strokeStyle = WHITE;
            pen.lineWidth = 1.8;
            pen.stroke();
            pen.setLineDash([]);
            pen.globalAlpha = 1;
        } else { fetchCharacter(demo); }
        if (demo.output) {
            demo.output.textContent = kind === 'move' ? 'Move X: ' + (amount * 2.2).toFixed(2) + ' m' :
                kind === 'rotate' ? 'Rotate Z: ' + Math.round(amount * 180) + '°' :
                kind === 'scale' ? 'Scale: ' + Math.pow(1.75, amount).toFixed(2) : mirrored ? 'Mirrored on X' : 'Not mirrored';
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
                solid(pen, place, [[x - s, y - s, 0], [x + s, y - s, 0], [x + s, y + s, 0], [x - s, y + s, 0], [x - s, y - s, 1], [x + s, y - s, 1], [x + s, y + s, 1], [x - s, y + s, 1]], BOX, themeColour([92, 206, 162]));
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

    // The Boss, from the front, as a paper puppet: a picture of each part, which turns about its joint. Fetched the first time he is drawn.
    // Each part is where it is in the picture, its size, and where it goes when his arm is held straight out. The pictures are twice the size
    // that they are drawn
    var BOSS = '/Assets/Images/Lessons/Rigging/The Boss Parts.webp';
    var BOSS_JOINTS = [[265, 263], [382.5, 263.25], [508, 263.25], [608.5, 259.5]];       // shoulder, elbow, wrist and fingertips
    var BOSS_PARTS = {
        hand: [611, 0, 231, 100, 988, 497],
        forearm: [611, 280, 330, 111, 715, 468],
        upper: [611, 108, 365, 164, 451, 440],
        body: [0, 0, 603, 1013, 0, 27]
    };
    var boss = null, bossAsked = false, layers = null;

    function fetchBoss(demo) {
        if (bossAsked) { return; }
        bossAsked = true;
        var picture = new Image();
        picture.onload = function () { boss = picture; demo.stale = true; };
        picture.onerror = function () { bossAsked = false; };
        picture.src = BOSS;
    }

    function away(from, to) { return Math.sqrt(Math.pow(to[0] - from[0], 2) + Math.pow(to[1] - from[1], 2)); }

    // Faint, so that the bones show, with a line around all of him
    function drawBoss(pen, width, height, joints, angles) {
        layers = layers || [document.createElement('canvas'), document.createElement('canvas')];
        var sheets = layers.map(function (layer) {      // setting the size clears it too
            layer.width = width;
            layer.height = height;
            return layer.getContext('2d');
        });
        // The forearm and hand are in front, so that they still show when he reaches across himself
        ['upper', 'body', 'hand', 'forearm'].forEach(function (name) {
            var part = BOSS_PARTS[name], bone = ['upper', 'forearm', 'hand'].indexOf(name), sheet = sheets[0];
            sheet.save();
            if (bone >= 0) {
                var from = BOSS_JOINTS[bone], to = BOSS_JOINTS[bone + 1];
                sheet.translate(joints[bone][0], joints[bone][1]);
                sheet.rotate(angles[bone] - Math.atan2(to[1] - from[1], to[0] - from[0]));
                sheet.translate(-from[0], -from[1]);
            }
            sheet.drawImage(boss, part[0], part[1], part[2], part[3], part[4] / 2, part[5] / 2, part[2] / 2, part[3] / 2);
            sheet.restore();
        });
        // The line is his shape, moved a little each way and coloured in, with the shape itself then cut out
        for (var i = 0; i < 16; i++) { sheets[1].drawImage(layers[0], Math.cos(i * Math.PI / 8) * 3, Math.sin(i * Math.PI / 8) * 3); }
        sheets[1].globalCompositeOperation = 'source-in';
        sheets[1].fillStyle = PALE;
        sheets[1].fillRect(0, 0, width, height);
        sheets[1].globalCompositeOperation = 'destination-out';
        sheets[1].drawImage(layers[0], 0, 0);
        pen.globalAlpha = 0.5;
        pen.drawImage(layers[0], 0, 0);
        pen.globalAlpha = 1;
        pen.drawImage(layers[1], 0, 0);
    }

    function arm(pen, width, height, demo) {
        var ik = setting(demo, 'ik', 0);
        var asBoss = setting(demo, 'boss', 0);
        var root = asBoss ? BOSS_JOINTS[0] : [width * 0.24, height * 0.5];
        var lengths = asBoss ? BONES.map(function (length, i) { return away(BOSS_JOINTS[i], BOSS_JOINTS[i + 1]); }) : BONES;
        var angles;
        var target = null;

        if (ik) {
            // Without a pointer, the target draws a slow figure of eight. For The Boss it stays well out in front, so that his arm never folds up
            var path8 = asBoss ? [0.73, 0.06, 0.21] : [0.62, 0.2, 0.3];      // the middle, then how far it goes across and down
            target = demo.pointer ? [demo.pointer[0] * width, demo.pointer[1] * height] :
                [width * (path8[0] + path8[1] * Math.cos(demo.time * 0.8)), height * (0.5 + path8[2] * Math.sin(demo.time * 1.6))];
            // The hand points along the way to the target. The law of cosines then gives the shoulder and the elbow
            var way = Math.atan2(target[1] - root[1], target[0] - root[0]);
            var far = Math.sqrt(Math.pow(target[0] - root[0], 2) + Math.pow(target[1] - root[1], 2));
            var hand = way * 0.6;
            var wristAt = [target[0] - Math.cos(hand) * lengths[2], target[1] - Math.sin(hand) * lengths[2]];
            if (far > lengths[0] + lengths[1]) { hand = way; wristAt = [target[0] - Math.cos(way) * lengths[2], target[1] - Math.sin(way) * lengths[2]]; }
            var toWrist = Math.atan2(wristAt[1] - root[1], wristAt[0] - root[0]);
            var reach = Math.max(40, Math.min(lengths[0] + lengths[1] - 0.5, Math.sqrt(Math.pow(wristAt[0] - root[0], 2) + Math.pow(wristAt[1] - root[1], 2))));
            var shoulder = toWrist + Math.acos(Math.max(-1, Math.min(1, (lengths[0] * lengths[0] + reach * reach - lengths[1] * lengths[1]) / (2 * lengths[0] * reach))));
            var elbowAt = [root[0] + Math.cos(shoulder) * lengths[0], root[1] + Math.sin(shoulder) * lengths[0]];
            var end = [root[0] + Math.cos(toWrist) * reach, root[1] + Math.sin(toWrist) * reach];
            angles = [shoulder, Math.atan2(end[1] - elbowAt[1], end[0] - elbowAt[0]), hand];
        } else {
            // Each bone turns with the one before it, so the angles add up
            var a = -setting(demo, 'shoulder', -30) * RADIANS;
            var b = a - setting(demo, 'elbow', 60) * RADIANS;
            angles = [a, b, b - setting(demo, 'wrist', 15) * RADIANS];
        }

        var joints = [root];
        angles.forEach(function (angle, i) { joints.push([joints[i][0] + Math.cos(angle) * lengths[i], joints[i][1] + Math.sin(angle) * lengths[i]]); });

        // The mesh, see-through so that the bones show
        if (asBoss) { fetchBoss(demo); if (boss) { drawBoss(pen, width, height, joints, angles); } }
        else { pen.fillStyle = themeColour('#26352e'); pen.fillRect(0, root[1] - 95, root[0] - 24, 190); }
        for (var i = 0; i < 3 && !asBoss; i++) {
            var from = joints[i], to = joints[i + 1], n = [-Math.sin(angles[i]), Math.cos(angles[i])];
            pen.fillStyle = themeColour('#3d554a');
            path(pen, [[from[0] + n[0] * THICK[i][0], from[1] + n[1] * THICK[i][0]], [to[0] + n[0] * THICK[i][1], to[1] + n[1] * THICK[i][1]],
                [to[0] - n[0] * THICK[i][1], to[1] - n[1] * THICK[i][1]], [from[0] - n[0] * THICK[i][0], from[1] - n[1] * THICK[i][0]]], true);
            pen.fill();
            dot(pen, from, THICK[i][0], themeColour('#3d554a'));
            dot(pen, to, THICK[i][1], themeColour('#3d554a'));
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

    // A jump: its key poses, and the ones added by hand between them. "ground" is where the toes are planted, and a pose in the air has its hips at x, y instead.
    // "curl" bends the back, "long" squashes or stretches it, and "toes" is the angle of the feet: 90 is flat
    var JUMP = [
        { frame: 0, key: true, ground: 0.17, body: 3, curl: 2, long: 1, thighs: [8, -2], shins: [-2, -10], arms: [8, -8], hands: [20, 4], toes: 90 },
        { frame: 4, ground: 0.17, body: 16, curl: 6, long: 0.99, thighs: [44, 36], shins: [-28, -34], arms: [44, 34], hands: [66, 56], toes: 90 },
        { frame: 9, key: true, ground: 0.17, body: 44, curl: 16, long: 0.95, thighs: [82, 74], shins: [-42, -48], arms: [-62, -72], hands: [-38, -48], toes: 90 },
        { frame: 12, ground: 0.17, body: 24, curl: -6, long: 1.1, thighs: [-14, -22], shins: [-32, -38], arms: [104, 90], hands: [122, 106], toes: 32 },
        { frame: 15, x: 0.385, y: 0.45, body: 14, curl: -10, long: 1.08, thighs: [28, -34], shins: [-34, -66], arms: [158, 142], hands: [168, 152], toes: 40 },
        { frame: 18, key: true, x: 0.50, y: 0.51, body: 10, curl: 6, long: 1, thighs: [72, 34], shins: [-24, -62], arms: [150, 128], hands: [164, 140], toes: 66 },
        { frame: 22, x: 0.655, y: 0.43, body: 24, curl: 12, long: 1, thighs: [70, 56], shins: [28, 12], arms: [104, 88], hands: [116, 100], toes: 100 },
        { frame: 24, ground: 0.83, body: 16, curl: 6, long: 1.04, thighs: [44, 34], shins: [12, 6], arms: [78, 64], hands: [92, 78], toes: 112 },
        { frame: 27, key: true, ground: 0.83, body: 48, curl: 18, long: 0.92, thighs: [88, 80], shins: [-38, -44], arms: [30, 16], hands: [58, 44], toes: 90 },
        { frame: 32, ground: 0.83, body: -3, curl: -5, long: 1.03, thighs: [3, -5], shins: [-3, -9], arms: [-30, -40], hands: [-14, -24], toes: 74 },
        { frame: 37, key: true, ground: 0.83, body: 3, curl: 2, long: 1, thighs: [8, -2], shins: [-2, -10], arms: [8, -8], hands: [20, 4], toes: 90 }
    ];
    var JUMP_END = 37, JUMP_LASTS = 1.9, JUMP_REPEATS = 2.8;      // the last frame, and seconds
    var HAND_MADE = '#6cc4ff', KEYED = '#ffbe46';

    // Where each part of the figure is, measured from the hips
    function joints(pose, size) {
        function out(from, angle, length) { return [from[0] + Math.sin(angle * RADIANS) * length, from[1] + Math.cos(angle * RADIANS) * length]; }
        var spine = out([0, 0], 180 - pose.body + pose.curl, size * 0.7 * pose.long);
        var neck = out(spine, 180 - pose.body - pose.curl, size * 0.7 * pose.long);
        return {
            spine: spine, neck: neck, head: out(neck, 180 - pose.body - pose.curl * 0.5, size * 0.38),
            legs: pose.thighs.map(function (angle, i) {
                var knee = out([0, 0], angle, size * 0.85), ankle = out(knee, pose.shins[i], size * 0.85);
                return [[0, 0], knee, ankle, out(ankle, pose.toes, size * 0.26)];
            }),
            arms: pose.arms.map(function (angle, i) {
                var elbow = out(neck, angle, size * 0.62);
                return [neck, elbow, out(elbow, pose.hands[i], size * 0.58)];
            })
        };
    }

    // The hips of a pose on the canvas. With its toes planted, they are wherever the legs put them
    function hipsOf(pose, size, width, floor) {
        if (pose.ground === undefined) { return [pose.x * width, floor - pose.y * floor]; }
        var legs = joints(pose, size).legs;
        var lowest = Math.max(legs[0][2][1], legs[0][3][1], legs[1][2][1], legs[1][3][1]);
        return [pose.ground * width - (legs[0][3][0] + legs[1][3][0]) / 2, floor - lowest];
    }

    // The value at a frame, on a smooth curve through the poses either side. It levels off at each peak, as Blender's curves do
    function curveThrough(poses, at, frame, read) {
        function slope(i) {
            if (i === 0 || i === poses.length - 1) { return 0; }
            var before = read(poses[i]) - read(poses[i - 1]), after = read(poses[i + 1]) - read(poses[i]);
            return before * after <= 0 ? 0 : (before + after) / (poses[i + 1].frame - poses[i - 1].frame);
        }
        var a = poses[at], b = poses[at + 1], length = b.frame - a.frame, t = (frame - a.frame) / length;
        var t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * read(a) + (t3 - 2 * t2 + t) * length * slope(at) + (3 * t2 - 2 * t3) * read(b) + (t3 - t2) * length * slope(at + 1);
    }

    function jumper(pen, pose, hips, size, colour, farColour, thickness) {
        var parts = joints(pose, size);
        function limb(points, shade) {
            path(pen, points.map(function (point) { return [hips[0] + point[0], hips[1] + point[1]]; }));
            pen.strokeStyle = shade;
            pen.stroke();
        }
        pen.lineCap = pen.lineJoin = 'round';
        pen.lineWidth = thickness;
        limb(parts.arms[1], farColour);
        limb(parts.legs[1], farColour);
        pen.beginPath();
        pen.moveTo(hips[0], hips[1]);
        pen.quadraticCurveTo(hips[0] + parts.spine[0], hips[1] + parts.spine[1], hips[0] + parts.neck[0], hips[1] + parts.neck[1]);
        pen.strokeStyle = colour;
        pen.stroke();
        limb(parts.legs[0], colour);
        limb(parts.arms[0], colour);
        dot(pen, [hips[0] + parts.head[0], hips[1] + parts.head[1]], size * 0.32, colour);
        pen.lineCap = 'butt';
    }

    // Works out a pose. "read" is given a way to look up one number in any pose, and says what that number is now
    function poseFrom(a, b, read, size, width, floor) {
        function one(name) { return read(function (pose) { return pose[name]; }); }
        function pair(name) { return [0, 1].map(function (i) { return read(function (pose) { return pose[name][i]; }); }); }
        var pose = { body: one('body'), curl: one('curl'), long: one('long'), toes: one('toes'), thighs: pair('thighs'), shins: pair('shins'), arms: pair('arms'), hands: pair('hands') };
        if (a.ground !== undefined && a.ground === b.ground) {      // the feet stay put
            pose.ground = a.ground;
            pose.hips = hipsOf(pose, size, width, floor);
        } else { pose.hips = pair('hips'); }
        return pose;
    }

    function diamond(pen, x, y, reach) {
        path(pen, [[x, y - reach], [x + reach, y], [x, y + reach], [x - reach, y]], true);
        pen.fillStyle = KEYED;
        pen.fill();
    }

    function ring(pen, x, y) {
        dot(pen, [x, y], 8, HAND_MADE);
        dot(pen, [x, y], 4, themeColour('#181f1c'));
    }

    // The timeline, and what each mark on it means. "kindOf" says if a frame is a key pose, a manual in-between or interpolated
    function jumpTimeline(pen, width, height, demo, frame, last, kindOf, marks) {
        var bar = height * 0.9;
        function along(at) { return width * lerp(0.08, 0.92, at / last); }
        function mark(kind, x, y, reach) {
            if (kind === 'key pose') { diamond(pen, x, y, reach); }
            else if (kind === 'manual in-between') { ring(pen, x, y); }
            else { dot(pen, [x, y], 3, PALE); }
        }
        pen.fillStyle = themeColour('#181f1c');
        pen.fillRect(width * 0.04, bar - 20, width * 0.92, 40);
        line(pen, [along(frame), bar - 26], [along(frame), bar + 24], WHITE, 3);
        for (var i = 0; i <= last; i++) { mark(kindOf(i), along(i), bar, 12); }
        marks.forEach(function (kind, row) {
            mark(kind, 34, 30 + row * 30, 10);
            label(pen, '', 0, 0, WHITE, 18);        // sets the font
            pen.textAlign = 'left';
            pen.fillText(kind.charAt(0).toUpperCase() + kind.slice(1), 54, 30 + row * 30);
        });
        if (demo.output) { demo.output.textContent = 'Frame ' + (frame + 1) + ' of ' + (last + 1) + '  →  ' + kindOf(frame); }
    }

    // The whole jump always takes as long, so fewer frames means a choppier one. Then it waits
    function jumpFrame(demo, last) { return Math.min(last, Math.floor((demo.time % JUMP_REPEATS) / JUMP_LASTS * (last + 1))); }

    function between(pen, width, height, demo) {
        var curve = setting(demo, 'curve', 'linear');
        var gap = setting(demo, 'between', 5) + 1;      // frames from one key pose to the next
        var floor = height * 0.8, size = floor * 0.17;
        var keys = JUMP.filter(function (pose) { return pose.key; });
        var last = gap * (keys.length - 1);
        keys.forEach(function (pose) { pose.hips = hipsOf(pose, size, width, floor); });

        function poseAt(frame) {
            var at = Math.min(keys.length - 2, Math.floor(frame / gap)), a = keys[at], b = keys[at + 1];
            var t = (frame - at * gap) / gap;
            if (curve === 'constant') { t = Math.floor(t); }
            if (curve === 'bezier') { t = ease(t); }
            return poseFrom(a, b, function (read) { return lerp(read(a), read(b), t); }, size, width, floor);
        }

        line(pen, [0, floor + 4], [width, floor + 4], DIM, 3);
        for (var i = 0; i <= last; i++) {
            if (i % gap === 0 || curve === 'constant') { continue; }       // constant frames would only pile up on the key poses
            var ghost = poseAt(i), faint = themeColour('#41c0901f');
            jumper(pen, ghost, ghost.hips, size, faint, faint, 3);
        }
        keys.forEach(function (pose) { jumper(pen, pose, pose.hips, size, KEYED + '66', KEYED + '66', 3); });
        var frame = jumpFrame(demo, last), now = poseAt(frame);
        jumper(pen, now, now.hips, size, WHITE, '#a9b0ad', 7);
        jumpTimeline(pen, width, height, demo, frame, last, function (at) { return at % gap ? 'interpolated' : 'key pose'; }, ['key pose', 'interpolated']);
    }

    function tweens(pen, width, height, demo) {
        var byHand = setting(demo, 'tweens', 'manual') === 'manual';
        var floor = height * 0.8, size = floor * 0.17;
        var poses = JUMP.filter(function (pose) { return pose.key || byHand; });
        poses.forEach(function (pose) { pose.hips = hipsOf(pose, size, width, floor); });

        function poseAt(frame) {
            var at = 0;
            while (at < poses.length - 2 && poses[at + 1].frame <= frame) { at++; }
            return poseFrom(poses[at], poses[at + 1], function (read) { return curveThrough(poses, at, frame, read); }, size, width, floor);
        }

        line(pen, [0, floor + 4], [width, floor + 4], DIM, 3);
        poses.forEach(function (pose) {
            var shade = pose.key ? KEYED + '66' : HAND_MADE + '4d';
            jumper(pen, pose, pose.hips, size, shade, shade, 3);
        });
        var frame = jumpFrame(demo, JUMP_END), now = poseAt(frame);
        jumper(pen, now, now.hips, size, WHITE, '#a9b0ad', 7);
        jumpTimeline(pen, width, height, demo, frame, JUMP_END, function (at) {
            var set = poses.filter(function (pose) { return pose.frame === at; })[0];
            return !set ? 'interpolated' : set.key ? 'key pose' : 'manual in-between';
        }, ['key pose', 'manual in-between', 'interpolated']);
    }

    return { space: space, planes: planes, transform: transform, projection: projection, arm: arm, weights: weights, between: between, tweens: tweens };
})();
