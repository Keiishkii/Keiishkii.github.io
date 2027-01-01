/* Model Viewer.js  (used by Gallery.js)
 *
 * Shows one 3D model on a canvas, which can be turned by dragging it.
 *
 *   var viewer = window.ModelViewer(canvas);     // null if the browser cannot draw in 3D
 *   viewer.show('/Assets/Models/Gallery/Scythe', { yaw: 18, pitch: 6, distance: 1, glow: 0 });   // a promise
 *                        // it gives { triangles }, or false. options.version is added to the files' addresses
 *   viewer.wireframe(true);      // shows the model's triangles in place of its textures. Stays on for the next model
 *   viewer.reset();      // back to the first view
 *   viewer.stop();       // nothing is drawn until the next show()
 *
 * Mouse: drag to turn, wheel to zoom. Touch: drag with one finger, pinch with two.
 * Keyboard, with the canvas focused: arrow keys turn, + and - zoom, 0 or Home resets.
 *
 * Each model is one .glb file with a single mesh and no materials, centred, and 1 across from its middle to its
 * furthest point. Its materials are pictures next to it:
 *   "<name> - Colour.webp"     the colour. Its see-through parts are holes, such as in wings, or between the hairs of fur
 *   "<name> - Surface.webp"    red: how much light reaches it, green: roughness, blue: metal
 *   "<name> - Glow.webp"       the light from its own glowing parts, on them and on what is around them. options.glow
 *                              is how bright that is (only if it is above 0)
 *
 * The lights and the camera are the ones that the renders were made with in Blender, so that a render can
 * turn into the model without a jump. The lights stay with the viewer: it is the model that seems to turn.
 */
(function () {
    'use strict';

    var RADIANS = Math.PI / 180;
    var VIEW = 28 * RADIANS;                    // the camera's angle, as in Blender
    var ZOOM = { min: 0.5, max: 1.6 };        // compared with the first view
    var TILT = 88 * RADIANS;                    // not quite straight up or down, where turning would flip over
    var IDLE_TURN = 0.22;                       // radians a second, until the model is touched

    var VERTEX = [
        '#version 300 es',
        'layout(location = 0) in vec3 position; layout(location = 1) in vec3 normal; layout(location = 2) in vec2 uv;',
        'uniform mat4 view; uniform mat4 projection;',
        'out vec3 at; out vec3 facing; out vec2 map;',
        'void main() { at = position; facing = normal; map = uv; gl_Position = projection * view * vec4(position, 1.0); }'
    ].join('\n');

    var FRAGMENT = [
        '#version 300 es',
        'precision highp float;',
        'in vec3 at; in vec3 facing; in vec2 map;',
        'uniform sampler2D colourMap; uniform sampler2D surfaceMap; uniform sampler2D glowMap;',
        'uniform vec3 eye; uniform float glow; uniform float exposure; uniform mat3 rig;',      // rig: turns the lights with the viewer
        'out vec4 pixel;',

        // The five soft boxes of the Blender scene: where they are, half their size, and their colour times their power
        'const int LIGHTS = 5;',
        'const vec3 PLACE[LIGHTS] = vec3[](vec3(-3.2, 3.6, 3.4), vec3(4.2, 1.0, 2.6), vec3(2.6, 2.6, -3.4), vec3(-3.6, 1.4, -2.6), vec3(0.0, 4.6, -0.3));',
        'const vec2 HALF[LIGHTS] = vec2[](vec2(1.3), vec2(1.6), vec2(0.7, 1.6), vec2(0.5, 1.5), vec2(1.5));',
        'const vec3 POWER[LIGHTS] = vec3[](vec3(330.0, 313.0, 290.0), vec3(60.0, 67.0, 75.0), vec3(108.0, 300.0, 234.0), vec3(153.0, 161.0, 170.0), vec3(110.0));',

        // How strongly a surface mirrors, by angle and roughness (Karis, "Physically Based Shading on Mobile")
        'vec3 mirrored(vec3 base, float rough, float nv) {',
        '    vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);',
        '    float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;',
        '    vec2 ab = vec2(-1.04, 1.04) * a + r.zw;',
        '    return base * ab.x + ab.y;',
        '}',

        // Blender\'s AgX look, so that bright colours fade out in the same way (fit by Benjamin Wrensch)
        'vec3 agx(vec3 c) {',
        '    c = mat3(0.842479, 0.0423283, 0.0423757, 0.0784336, 0.878469, 0.0784336, 0.0792237, 0.0791661, 0.879143) * c;',
        '    c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);',
        '    vec3 s = c * c, q = s * s;',
        '    c = 15.5 * q * s - 40.14 * q * c + 31.96 * q - 6.868 * s * c + 0.4298 * s + 0.1191 * c - 0.00232;',
        '    c = pow(max(c, 0.0), vec3(1.2));',                                                  // "Medium High Contrast"
        '    float grey = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = grey + (c - grey) * 1.1;',
        '    c = mat3(1.19688, -0.0528969, -0.0529716, -0.0980209, 1.1519, -0.0980435, -0.0990297, -0.0989612, 1.15107) * c;',
        '    return clamp(c, 0.0, 1.0);',
        '}',

        'void main() {',
        '    vec4 colour = texture(colourMap, map);',
        '    float solid = clamp((colour.a - 0.4) / max(fwidth(colour.a), 0.001) + 0.5, 0.0, 1.0);',    // a smooth edge, one dot wide
        '    if (solid < 0.05) { discard; }',
        '    vec3 base = pow(colour.rgb, vec3(2.2));',
        '    vec3 surface = texture(surfaceMap, map).rgb;',
        '    float open = surface.r, rough = clamp(surface.g, 0.08, 1.0), metal = surface.b;',
        '    vec3 v = normalize(eye - at);',
        '    vec3 n = normalize(facing); if (!gl_FrontFacing) { n = -n; }',
        '    vec3 r = reflect(-v, n);',
        '    float nv = clamp(dot(n, v), 0.0, 1.0);',
        '    vec3 shine = mirrored(mix(vec3(0.04), base, metal), rough, nv);',
        '    vec3 body = base * (1.0 - metal);',
        '    vec3 lit = body * vec3(0.085, 0.095, 0.092) * open + shine * mix(vec3(0.06, 0.068, 0.066), vec3(0.42, 0.43, 0.42), smoothstep(-0.5, 0.9, r.y)) * open;',

        '    for (int i = 0; i < LIGHTS; i++) {',
        '        vec3 place = rig * PLACE[i], out_ = normalize(place);',
        '        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.001), out_)), up = cross(out_, side);',
        '        vec3 to = place - at; float far = dot(to, to); vec3 l = to / sqrt(far);',
        '        float area = 4.0 * HALF[i].x * HALF[i].y;',
        '        vec3 bright = POWER[i] / (area * 3.14159);',                                     // of the soft box itself
        // The light that lands on the surface. A large light reaches a little way round a corner, but not into one
        '        float wrap = 0.12, facingLight = clamp((dot(n, l) + wrap) / (1.0 + wrap), 0.0, 1.0);',
        '        float shade = mix(open * open, 1.0, 0.25 * open);',
        '        lit += body * bright * area * facingLight * max(dot(out_, l), 0.0) / (far * 3.14159) * shade * SCALE;',
        // The reflection of the soft box, blurred by the roughness
        '        float ahead = dot(r, out_);',
        '        if (ahead > 0.0) {',
        '            vec3 hit = at + r * (dot(place - at, out_) / ahead) - place;',
        '            vec2 p = abs(vec2(dot(hit, side), dot(hit, up)));',
        '            float blur = rough * rough * sqrt(far) * 2.2 + 0.05;',
        '            vec2 cover = smoothstep(HALF[i] + blur, HALF[i] - blur, p);',
        '            float spread = area / ((2.0 * HALF[i].x + blur) * (2.0 * HALF[i].y + blur));',
        '            lit += shine * bright * 1.5 * cover.x * cover.y * spread * mix(open, 1.0, 0.3) * SCALE;',
        '        }',
        '    }',
        '    if (glow > 0.0) { lit += pow(texture(glowMap, map).rgb, vec3(2.2)) * glow; }',
        '    pixel = vec4(agx(lit * exposure), solid);',
        '}'
    ].join('\n').replace(/SCALE/g, '0.62');         // Blender\'s watts to brightness

    // The wireframe: a plain grey model, then its edges in the page's accent colour
    var WIRE_FRAGMENT = [
        '#version 300 es',
        'precision highp float;',
        'in vec3 at; in vec3 facing; in vec2 map;',
        'uniform vec3 eye; uniform vec4 line;',                 // line: the colour of the edges, or 0 for the grey model
        'out vec4 pixel;',
        'void main() {',
        '    float light = abs(dot(normalize(facing), normalize(eye - at)));',
        '    pixel = line.a > 0.0 ? line : vec4(vec3(0.05, 0.06, 0.058) + 0.13 * light, 1.0);',
        '}'
    ].join('\n');

    // The dark studio behind the model
    var BACK_VERTEX = '#version 300 es\nout vec2 at; void main() { at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0; gl_Position = vec4(at, 0.9999, 1.0); }';
    var BACK_FRAGMENT = [
        '#version 300 es',
        'precision highp float; in vec2 at; out vec4 pixel;',
        'float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
        'void main() {',
        '    float top = smoothstep(1.9, 0.0, length(at - vec2(-0.3, 1.3))), floor_ = smoothstep(1.5, 0.0, length((at - vec2(0.0, -1.1)) * vec2(0.6, 1.0)));',
        '    vec3 c = vec3(0.036, 0.046, 0.044) + vec3(0.075, 0.08, 0.077) * top * top + vec3(0.05) * floor_ * floor_;',
        '    pixel = vec4(c + (noise(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);',                     // the noise hides bands
        '}'
    ].join('\n');

    /* ---------- small helpers ---------- */

    function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }

    function program(gl, vertex, fragment) {
        var made = gl.createProgram();
        [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(function (part) {
            var shader = gl.createShader(part[0]);
            gl.shaderSource(shader, part[1]);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(shader)); }
            gl.attachShader(made, shader);
        });
        gl.linkProgram(made);
        if (!gl.getProgramParameter(made, gl.LINK_STATUS)) { throw new Error(gl.getProgramInfoLog(made)); }
        return made;
    }

    function picture(url) {
        return new Promise(function (resolve, reject) {
            var image = new Image();
            image.onload = function () { resolve(image); };
            image.onerror = function () { reject(new Error('Could not load ' + url)); };
            image.src = url;
        });
    }

    // Reads the one mesh of a .glb: a list of what is in the file, then the numbers themselves
    function readMesh(buffer) {
        var data = new DataView(buffer);
        if (data.getUint32(0, true) !== 0x46546C67) { throw new Error('Not a .glb file'); }
        var length = data.getUint32(12, true);
        var list = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length)));
        var start = 20 + length + 8;
        var shape = list.meshes[0].primitives[0];

        function numbers(index, parts) {
            var item = list.accessors[index], from = list.bufferViews[item.bufferView];
            var Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[item.componentType];
            var at = start + (from.byteOffset || 0) + (item.byteOffset || 0);
            return new Type(buffer.slice(at, at + item.count * parts * Type.BYTES_PER_ELEMENT));
        }

        return {
            attributes: [numbers(shape.attributes.POSITION, 3), numbers(shape.attributes.NORMAL, 3), numbers(shape.attributes.TEXCOORD_0, 2)],
            indices: numbers(shape.indices, 1)
        };
    }

    // Each edge of the triangles once, as pairs of points. Points in the same place count as one: the file has
    // a copy of a point for each side of a seam
    function findEdges(points, indices) {
        var places = new Map(), same = new Uint32Array(points.length / 3), i;
        for (i = 0; i < same.length; i++) {
            var key = points[i * 3] + ' ' + points[i * 3 + 1] + ' ' + points[i * 3 + 2];
            if (!places.has(key)) { places.set(key, i); }
            same[i] = places.get(key);
        }
        var found = new Set(), pairs = [];
        for (i = 0; i < indices.length; i++) {
            var a = same[indices[i]], b = same[indices[i % 3 === 2 ? i - 2 : i + 1]];
            var edge = Math.min(a, b) * same.length + Math.max(a, b);
            if (a !== b && !found.has(edge)) { found.add(edge); pairs.push(a, b); }
        }
        return new Uint32Array(pairs);
    }

    /* ---------- the viewer ---------- */

    window.ModelViewer = function (canvas) {
        var gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
        if (!gl) { return null; }

        var paint, back, wire, places = {}, wirePlaces = {}, empty, wired = false;
        var models = {};                // by address, so that going back to one is instant
        var model = null, first = null, asked = 0;
        var view = { yaw: 0, pitch: 0, distance: 1 }, goal = { yaw: 0, pitch: 0, distance: 1 };
        var touched = true, frame = 0, last = 0;
        var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

        try { prepare(); } catch (error) { if (window.console) { console.warn(error); } return null; }

        function prepare() {
            paint = program(gl, VERTEX, FRAGMENT);
            back = program(gl, BACK_VERTEX, BACK_FRAGMENT);
            ['view', 'projection', 'eye', 'rig', 'glow', 'exposure', 'colourMap', 'surfaceMap', 'glowMap'].forEach(function (name) {
                places[name] = gl.getUniformLocation(paint, name);
            });
            wire = program(gl, VERTEX, WIRE_FRAGMENT);
            ['view', 'projection', 'eye', 'line'].forEach(function (name) { wirePlaces[name] = gl.getUniformLocation(wire, name); });
            empty = gl.createVertexArray();
            gl.enable(gl.DEPTH_TEST);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        }

        function texture(image) {
            var made = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, made);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            var sharper = gl.getExtension('EXT_texture_filter_anisotropic');
            if (sharper) { gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
            return made;
        }

        function load(address, glowing, version) {
            if (models[address]) { return models[address]; }
            var path = address.split('/').map(encodeURIComponent).join('/'), end = version ? '?v=' + version : '';
            models[address] = Promise.all([
                fetch(path + '.glb' + end).then(function (reply) {
                    if (!reply.ok) { throw new Error('Could not load ' + address); }
                    return reply.arrayBuffer();
                }),
                picture(path + '%20-%20Colour.webp' + end),
                picture(path + '%20-%20Surface.webp' + end),
                glowing ? picture(path + '%20-%20Glow.webp' + end) : null
            ]).then(function (parts) {
                var mesh = readMesh(parts[0]);
                var made = { array: gl.createVertexArray(), count: mesh.indices.length };
                gl.bindVertexArray(made.array);
                mesh.attributes.forEach(function (numbers, i) {
                    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
                    gl.bufferData(gl.ARRAY_BUFFER, numbers, gl.STATIC_DRAW);
                    gl.enableVertexAttribArray(i);
                    gl.vertexAttribPointer(i, i === 2 ? 2 : 3, gl.FLOAT, false, 0, 0);
                });
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
                gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
                gl.bindVertexArray(null);
                made.type = mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
                made.mesh = mesh;
                made.about = { triangles: mesh.indices.length / 3 };
                made.maps = parts.slice(1).map(function (image) { return image ? texture(image) : null; });
                return made;
            });
            models[address].catch(function () { delete models[address]; });     // so that it can be tried again
            return models[address];
        }

        /* ---------- drawing ---------- */

        function draw() {
            var box = canvas.getBoundingClientRect(), dots = Math.min(window.devicePixelRatio || 1, 2);
            // offsetWidth is not changed by the viewer's opening zoom, as the box is
            var width = Math.round((canvas.offsetWidth || box.width) * dots), height = Math.round((canvas.offsetHeight || box.height) * dots);
            if (!width || !height || !model) { return; }
            if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
            gl.viewport(0, 0, width, height);
            gl.clear(gl.DEPTH_BUFFER_BIT);

            gl.disable(gl.DEPTH_TEST);
            gl.useProgram(back);
            gl.bindVertexArray(empty);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.enable(gl.DEPTH_TEST);

            // The camera goes round the middle of the model
            var cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
            var away = view.distance / Math.sin(VIEW / 2);
            var near = 0.05, far = away + 3, zoom = 1 / Math.tan(VIEW / 2), shape = width / height;
            if (shape < 1) { zoom *= shape; }
            var at = wired ? wirePlaces : places;
            gl.useProgram(wired ? wire : paint);
            gl.uniformMatrix4fv(at.view, false, [cy, -sy * sp, sy * cp, 0, 0, cp, sp, 0, -sy, -cy * sp, cy * cp, 0, 0, 0, -away, 1]);
            gl.uniformMatrix4fv(at.projection, false, [zoom / shape, 0, 0, 0, 0, zoom, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
            gl.uniform3f(at.eye, sy * cp * away, sp * away, cy * cp * away);
            if (wired) { drawWireframe(); return; }
            gl.uniformMatrix3fv(places.rig, false, [cy, 0, -sy, 0, 1, 0, sy, 0, cy]);
            gl.uniform1f(places.glow, model.maps[2] ? first.glow : 0);
            gl.uniform1f(places.exposure, first.exposure || 1);
            [places.colourMap, places.surfaceMap, places.glowMap].forEach(function (place, i) {
                gl.activeTexture(gl.TEXTURE0 + i);
                gl.bindTexture(gl.TEXTURE_2D, model.maps[i] || model.maps[0]);
                gl.uniform1i(place, i);
            });
            gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
            gl.bindVertexArray(model.array);
            gl.drawElements(gl.TRIANGLES, model.count, model.type, 0);
            gl.bindVertexArray(null);
            gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        }

        function drawWireframe() {
            if (!model.edges) {         // made the first time that they are needed
                var pairs = findEdges(model.mesh.attributes[0], model.mesh.indices);
                model.edges = { array: gl.createVertexArray(), count: pairs.length };
                gl.bindVertexArray(model.edges.array);
                gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
                gl.bufferData(gl.ARRAY_BUFFER, model.mesh.attributes[0], gl.STATIC_DRAW);
                gl.enableVertexAttribArray(0);
                gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
                gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, pairs, gl.STATIC_DRAW);
            }
            // The grey model is pushed back a little, so that it only hides the edges behind it
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(1, 2);
            gl.uniform4f(wirePlaces.line, 0, 0, 0, 0);
            gl.bindVertexArray(model.array);
            gl.drawElements(gl.TRIANGLES, model.count, model.type, 0);
            gl.disable(gl.POLYGON_OFFSET_FILL);

            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(false);
            gl.uniform4f(wirePlaces.line, 0.45, 0.9, 0.72, 0.6);
            gl.bindVertexArray(model.edges.array);
            gl.drawElements(gl.LINES, model.edges.count, gl.UNSIGNED_INT, 0);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
            gl.bindVertexArray(null);
        }

        function wireframe(on) {
            wired = on;
            wake();
        }

        function step(time) {
            frame = 0;
            if (!model) { return; }
            var passed = Math.min(0.05, (time - last) / 1000 || 0.016);
            last = time;
            if (!touched) { goal.yaw += IDLE_TURN * passed; }

            // Follows the pointer closely, and glides to a stop when it lets go
            var part = still && still.matches ? 1 : 1 - Math.exp(-passed * 14), moving = !touched;
            ['yaw', 'pitch', 'distance'].forEach(function (name) {
                var gap = goal[name] - view[name];
                if (Math.abs(gap) > 0.0004) { moving = true; view[name] += gap * part; } else { view[name] = goal[name]; }
            });
            draw();
            if (moving) { frame = requestAnimationFrame(step); }
        }

        function wake() {
            if (!frame && model) { last = performance.now(); frame = requestAnimationFrame(step); }
        }

        function turn(x, y) {
            touched = true;
            goal.yaw -= x;
            goal.pitch = clamp(goal.pitch + y, -TILT, TILT);
            wake();
        }

        function zoomBy(amount) {
            touched = true;
            goal.distance = clamp(goal.distance * amount, first.distance * ZOOM.min, first.distance * ZOOM.max);
            wake();
        }

        function reset() {
            if (!first) { return; }
            touched = true;
            // the short way round
            goal.yaw = first.yaw + Math.round((view.yaw - first.yaw) / (Math.PI * 2)) * Math.PI * 2;
            goal.pitch = first.pitch;
            goal.distance = first.distance;
            wake();
        }

        /* ---------- mouse, touch and keyboard ---------- */

        var held = {};          // where each finger, or the mouse, was last

        function apart() {
            var ids = Object.keys(held);
            return Math.hypot(held[ids[0]][0] - held[ids[1]][0], held[ids[0]][1] - held[ids[1]][1]);
        }

        canvas.addEventListener('pointerdown', function (event) {
            if (event.button) { return; }
            held[event.pointerId] = [event.clientX, event.clientY];
            canvas.setPointerCapture(event.pointerId);
            canvas.classList.add('is_held');
            touched = true;
        });
        canvas.addEventListener('pointermove', function (event) {
            var before = held[event.pointerId];
            if (!before) { return; }
            var two = Object.keys(held).length === 2, gap = two ? apart() : 0;
            var x = event.clientX - before[0], y = event.clientY - before[1];
            held[event.pointerId] = [event.clientX, event.clientY];
            if (two) { zoomBy(gap / Math.max(20, apart())); return; }
            var speed = 3.6 / Math.max(200, canvas.offsetWidth);        // across the picture is a little over half a turn
            turn(x * speed, y * speed);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (name) {
            canvas.addEventListener(name, function (event) {
                delete held[event.pointerId];
                if (!Object.keys(held).length) { canvas.classList.remove('is_held'); }
            });
        });
        canvas.addEventListener('wheel', function (event) {
            event.preventDefault();
            var lines = event.deltaMode === 1 ? 30 : event.deltaMode === 2 ? 300 : 1;
            zoomBy(Math.exp(clamp(event.deltaY * lines, -200, 200) * 0.0012));
        }, { passive: false });
        canvas.addEventListener('dblclick', reset);
        canvas.addEventListener('keydown', function (event) {
            var moves = {
                ArrowLeft: function () { turn(-0.2, 0); }, ArrowRight: function () { turn(0.2, 0); },
                ArrowUp: function () { turn(0, -0.2); }, ArrowDown: function () { turn(0, 0.2); },
                '+': function () { zoomBy(0.88); }, '=': function () { zoomBy(0.88); }, '-': function () { zoomBy(1.14); },
                '0': reset, Home: reset
            };
            if (!moves[event.key] || event.ctrlKey || event.metaKey || event.altKey) { return; }
            event.preventDefault();
            event.stopPropagation();        // the arrow keys would also go to the next picture
            moves[event.key]();
        });
        if (window.ResizeObserver) { new ResizeObserver(function () { wake(); }).observe(canvas); }

        // The graphics card can be taken away, such as when a laptop sleeps. Everything on it has to be made again
        canvas.addEventListener('webglcontextlost', function (event) { event.preventDefault(); models = {}; model = null; });
        canvas.addEventListener('webglcontextrestored', function () {
            prepare();
            if (first) { show(first.address, first.options); }
        });

        /* ---------- used by the gallery ---------- */

        function show(address, options) {
            var mine = ++asked;
            model = null;
            return load(address, options.glow > 0, options.version).then(function (loaded) {
                if (mine !== asked) { return false; }          // another one was asked for in the meantime
                first = {
                    address: address, options: options, yaw: options.yaw * RADIANS, pitch: options.pitch * RADIANS,
                    distance: options.distance || 1, glow: options.glow || 0, exposure: options.exposure
                };
                model = loaded;
                ['yaw', 'pitch', 'distance'].forEach(function (name) { view[name] = goal[name] = first[name]; });
                touched = !!(still && still.matches);
                draw();
                wake();
                return loaded.about;
            });
        }

        function stop() {
            asked++;
            model = null;
            held = {};
            if (frame) { cancelAnimationFrame(frame); frame = 0; }
        }

        return { show: show, stop: stop, reset: reset, wireframe: wireframe };
    };
})();
