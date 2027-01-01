/* Parametric Renderer.js  (markup: _includes/parametric-renderer.html, styles: Dev Log.css)
 *
 * Draws a pair of parametric equations, x and y, by scattering dots. Each dot picks a random u (0 to 12 pi) and a random
 * v (0 to 1), and the equations say where it lands. The more dots land on a pixel, the brighter it is.
 *
 *   - The equations are read here and turned into a vertex shader, so the GPU works out where every dot goes. They are
 *     never run as JavaScript: the site's security policy blocks that, and only the names listed below get through.
 *   - Dots are added up in a texture of floating point numbers, a batch each frame, so the picture starts grainy and
 *     settles. A second shader turns the count into a colour.
 *   - It stops once there are enough dots, and while it is off the screen.
 *
 * In an equation: u, v, a (the slider), pi, e, + - * / ^, and the functions below.
 */
(function () {
    'use strict';

    var CONFIG = {
        batch: { start: 150000, min: 20000, max: 1000000 },     // dots a frame. Changes to suit the computer
        dotsPerPixel: 24,                                       // when to stop
        slowMs: 30, fastMs: 19,                                 // a frame slower or faster than these changes the batch
        loopSeconds: 24                                         // how long "Animate a" takes, there and back
    };

    var DISTANCE = '(exp(cos(u)) - 2cos(a*u) - sin(u/12)^5)';       // the butterfly curve: how far out it is at each u
    var PRESETS = [
        { name: 'Circle',     x: 'sin(u)',                              y: 'cos(u)',                              a: 4, shift: 0,    zoom: 1.2,  brightness: -1 },
        { name: 'Butterfly',  x: 'sin(u) * ' + DISTANCE,                y: 'cos(u) * ' + DISTANCE,                a: 4, shift: 0,    zoom: -0.3, brightness: 0 },
        { name: 'Tan',        x: 'tan(sin(u) * ' + DISTANCE + ')',      y: 'tan(cos(u) * ' + DISTANCE + ')',      a: 4, shift: 0,    zoom: -0.5, brightness: 0 },
        { name: 'Filled',     x: 'tan(sin(u) * ' + DISTANCE + ') * v',  y: 'tan(cos(u) * ' + DISTANCE + ') * v',  a: 4, shift: 0,    zoom: -0.5, brightness: 0 },
        { name: 'Background', x: 'tan(sin(u) * ' + DISTANCE + ') * v',  y: 'tan(cos(u) * ' + DISTANCE + ') * v',  a: 4, shift: 0.45, zoom: -0.5, brightness: 0 }
    ];
    var FIRST = 4;

    var FUNCTIONS = {       // name: [how many values it takes, what it is in the shader]
        sin: [1, 'sin'], cos: [1, 'cos'], tan: [1, 'tan'], asin: [1, 'asin'], acos: [1, 'acos'], atan: [1, 'atan'],
        sinh: [1, 'sinh'], cosh: [1, 'cosh'], tanh: [1, 'tanh'], exp: [1, 'exp'], ln: [1, 'log'], log: [1, 'log'],
        sqrt: [1, 'sqrt'], abs: [1, 'abs'], floor: [1, 'floor'], fract: [1, 'fract'], sign: [1, 'sign'],
        min: [2, 'min'], max: [2, 'max'], mod: [2, 'mod']
    };
    var NAMES = { u: 'u', v: 'v', a: 'uA', pi: '3.14159265359', e: '2.71828182846' };

    /* ---------- reading an equation ---------- */

    // Turns an equation into the same thing for the shader. Throws an Error that says what is wrong with it
    function translate(text) {
        var tokens = [];
        var pattern = /\s*(?:(\d+\.?\d*|\.\d+)|([a-z]+)|([-+*\/^(),]))/iy;
        var source = text.toLowerCase().replace(/π/g, ' pi ').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').trim();
        while (pattern.lastIndex < source.length) {
            var at = pattern.lastIndex;
            var found = pattern.exec(source);
            if (!found) { throw new Error('I can’t read “' + source.slice(at).trim().charAt(0) + '”'); }
            tokens.push(found[1] ? { number: found[1] } : found[2] ? { name: found[2] } : { sign: found[3] });
        }
        if (!tokens.length) { throw new Error('it is empty'); }
        if (tokens.length > 300) { throw new Error('it is too long'); }

        var i = 0;
        function is(sign) { return !!tokens[i] && tokens[i].sign === sign; }
        function expect(sign) {
            if (!is(sign)) { throw new Error('a “' + sign + '” is missing'); }
            i++;
        }

        function sum() {
            var left = product();
            while (is('+') || is('-')) { var sign = tokens[i++].sign; left = '(' + left + sign + product() + ')'; }
            return left;
        }
        // 2u and 2 sin(u) multiply too, without a sign between them
        function product() {
            var left = negative();
            while (i < tokens.length && !is('+') && !is('-') && !is(')') && !is(',')) {
                if (is('/')) { i++; left = '(' + left + '/' + negative() + ')'; }
                else { if (is('*')) { i++; } left = '(' + left + '*' + negative() + ')'; }
            }
            return left;
        }
        function negative() {
            if (is('-')) { i++; return '(-' + negative() + ')'; }
            if (is('+')) { i++; return negative(); }
            return power();
        }
        function power() {
            var base = value();
            if (!is('^')) { return base; }
            i++;
            return 'raise(' + base + ',' + negative() + ')';
        }
        function value() {
            var token = tokens[i++];
            if (!token) { throw new Error('it isn’t finished'); }
            if (token.number) { return token.number.indexOf('.') < 0 ? token.number + '.0' : '0' + token.number + '0'; }
            if (token.sign === '(') { var inside = sum(); expect(')'); return '(' + inside + ')'; }
            if (token.sign) { throw new Error('“' + token.sign + '” is out of place'); }

            if (Object.prototype.hasOwnProperty.call(FUNCTIONS, token.name)) {
                var wanted = FUNCTIONS[token.name];
                if (!is('(')) { throw new Error(token.name + ' needs brackets after it'); }
                i++;
                var values = [sum()];
                while (is(',')) { i++; values.push(sum()); }
                expect(')');
                if (values.length !== wanted[0]) { throw new Error(token.name + ' takes ' + (wanted[0] === 1 ? 'one value' : 'two values')); }
                return wanted[1] + '(' + values.join(',') + ')';
            }
            if (!Object.prototype.hasOwnProperty.call(NAMES, token.name)) { throw new Error('I don’t know “' + token.name + '”'); }
            return NAMES[token.name];
        }

        var result = sum();
        if (i < tokens.length) { throw new Error('“' + (tokens[i].sign || tokens[i].name) + '” is out of place'); }
        return result;
    }

    /* ---------- shaders ---------- */

    function dotShader(x, y) {
        return '#version 300 es\nprecision highp float; precision highp int;\n' +
            'uniform uint uSeed; uniform float uA, uShift; uniform vec2 uScale, uCentre;\n' +
            'uint mixUp(uint n) { n = n * 747796405u + 2891336453u; n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u; return (n >> 22u) ^ n; }\n' +
            'float raise(float b, float p) { if (b >= 0.0) return pow(b, p); float s = pow(-b, p); return fract(p) != 0.0 ? 1e30 : mod(p, 2.0) == 1.0 ? -s : s; }\n' +
            'void main() {\n' +
            '  uint n = mixUp(uint(gl_VertexID) + uSeed); uint m = mixUp(n);\n' +
            '  float u = float(n >> 8u) / 16777216.0 * 37.6991118431, v = float(m >> 8u) / 16777216.0;\n' +
            '  vec2 p = vec2(' + x + ', ' + y + ');\n' +
            '  p.x += (gl_VertexID & 1) == 0 ? uShift : -uShift;\n' +
            '  p = (p - uCentre) * uScale;\n' +
            // Off the edge. Written this way round to catch a dot that is not a number, too
            '  if (!(abs(p.x) < 1.0 && abs(p.y) < 1.0)) p = vec2(2.0);\n' +
            '  gl_Position = vec4(p, 0.0, 1.0); gl_PointSize = 1.0;\n}';
    }
    var DOT_COLOUR = '#version 300 es\nprecision highp float; out vec4 c; void main() { c = vec4(1.0); }';
    var SCREEN = '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }';
    // From nearly black to white, through the colours of the page's background
    var COLOUR = '#version 300 es\nprecision highp float; uniform sampler2D uCount; uniform float uLight; out vec4 c;\n' +
        'void main() {\n' +
        '  float light = 4.0 * (1.0 - exp(-0.6 * pow(texelFetch(uCount, ivec2(gl_FragCoord.xy), 0).r * uLight, 0.6)));\n' +
        '  vec3 k = mix(vec3(.008, .027, .031), vec3(.075, .25, .275), clamp(light, 0.0, 1.0));\n' +
        '  k = mix(k, vec3(.20, .52, .56), clamp(light - 1.0, 0.0, 1.0));\n' +
        '  k = mix(k, vec3(.66, .89, .74), clamp(light - 2.0, 0.0, 1.0));\n' +
        '  c = vec4(mix(k, vec3(1.0), clamp(light - 3.0, 0.0, 1.0)), 1.0);\n}';

    function buildProgram(gl, vertex, fragment) {
        var program = gl.createProgram();
        [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(function (part) {
            var shader = gl.createShader(part[0]);
            gl.shaderSource(shader, part[1]);
            gl.compileShader(shader);
            gl.attachShader(program, shader);
            gl.deleteShader(shader);
        });
        gl.linkProgram(program);
        if (gl.getProgramParameter(program, gl.LINK_STATUS)) { return program; }
        gl.deleteProgram(program);
        return null;
    }

    /* ---------- one renderer ---------- */

    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
    function init() { Array.prototype.forEach.call(document.querySelectorAll('[data-parametric]'), setup); }

    function setup(root) {
        var canvas = root.querySelector('canvas');
        var message = root.querySelector('.parametric_message');
        var presetList = root.querySelector('.parametric_presets');
        var playButton = root.querySelector('[data-action="play"]');
        var equations = {}, sliders = {};
        Array.prototype.forEach.call(root.querySelectorAll('[data-equation]'), function (input) { equations[input.dataset.equation] = input; });
        Array.prototype.forEach.call(root.querySelectorAll('[data-slider]'), function (input) { sliders[input.dataset.slider] = input; });

        var gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
        if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
            root.classList.add('is_unavailable');
            message.textContent = 'This needs WebGL 2, which your browser or graphics card doesn’t have turned on.';
            return;
        }

        var dots = null, colour, texture, target, empty;
        var centre = [0, 0];
        var preset = PRESETS[FIRST];
        var batch = CONFIG.batch.start;
        var drawn = 0, seed = 1, frame = null, last = 0, visible = true;
        var playing = false, phase = 0;

        function createResources() {
            colour = buildProgram(gl, SCREEN, COLOUR);
            empty = gl.createVertexArray();
            texture = target = null;
            dots = null;
        }

        function resize() {
            var box = canvas.getBoundingClientRect();
            var scale = Math.min(window.devicePixelRatio || 1, 2);
            var width = Math.max(1, Math.min(1800, Math.round(box.width * scale)));
            var height = Math.round(width * 0.5625);
            if (texture && canvas.width === width && canvas.height === height) { return; }
            canvas.width = width;
            canvas.height = height;
            gl.deleteTexture(texture);
            gl.deleteFramebuffer(target);
            texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, width, height);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            target = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, target);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
            restart();
        }

        function halfHeight() { return 3 * Math.pow(2, -sliders.zoom.value); }

        function restart() { drawn = 0; start(); }
        function start() { if (!frame && visible && !gl.isContextLost()) { last = 0; frame = requestAnimationFrame(tick); } }

        function compile() {
            var parts = {};
            for (var key in equations) {
                try {
                    parts[key] = translate(equations[key].value);
                    equations[key].removeAttribute('aria-invalid');
                } catch (error) {
                    equations[key].setAttribute('aria-invalid', 'true');
                    message.textContent = key + ': ' + error.message + '.';
                    return;
                }
            }
            var program = buildProgram(gl, dotShader(parts.x, parts.y), DOT_COLOUR);
            if (!program) { message.textContent = 'Your graphics card couldn’t use that one.'; return; }
            gl.deleteProgram(dots);
            dots = program;
            message.textContent = '';
            restart();
        }

        function tick(now) {
            frame = null;
            if (!dots || !visible) { return; }
            var took = last ? now - last : 0;
            last = now;
            if (took > CONFIG.slowMs && took < 1000) { batch = Math.max(CONFIG.batch.min, Math.round(batch * 0.7)); }
            else if (took && took < CONFIG.fastMs) { batch = Math.min(CONFIG.batch.max, Math.round(batch * 1.1)); }

            if (playing) {
                phase = (phase + Math.min(took, 100) / 1000 / CONFIG.loopSeconds) % 1;
                sliders.a.value = sliders.a.max * (0.5 - 0.5 * Math.cos(phase * 2 * Math.PI));
                label('a');
                drawn = 0;
            }
            draw();
            if (playing || drawn < canvas.width * canvas.height * CONFIG.dotsPerPixel) { frame = requestAnimationFrame(tick); }
        }

        function draw() {
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.bindVertexArray(empty);
            gl.bindFramebuffer(gl.FRAMEBUFFER, target);
            if (!drawn) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }

            var half = halfHeight();
            var at = function (name) { return gl.getUniformLocation(dots, name); };
            gl.useProgram(dots);
            gl.uniform1ui(at('uSeed'), seed);
            gl.uniform1f(at('uA'), sliders.a.value);
            gl.uniform1f(at('uShift'), sliders.shift.value);
            gl.uniform2f(at('uCentre'), centre[0], centre[1]);
            gl.uniform2f(at('uScale'), canvas.height / canvas.width / half, 1 / half);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE);
            gl.drawArrays(gl.POINTS, 0, batch);
            gl.disable(gl.BLEND);
            seed = (seed + batch) >>> 0;
            drawn += batch;
            show();
        }

        function show() {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.useProgram(colour);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            // As a share of the dots, so that it stays as bright while more are added, and at any size
            gl.uniform1f(gl.getUniformLocation(colour, 'uLight'), canvas.width * canvas.height / drawn * Math.pow(2, sliders.brightness.value));
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        /* ---------- controls ---------- */

        function label(name) {
            var value = Number(sliders[name].value);
            sliders[name].nextElementSibling.textContent = name === 'zoom' ? Math.pow(2, value).toFixed(2) + '×' : value.toFixed(2);
        }

        // The boxes are as tall as their equations, which wrap on a narrow screen
        function fit() {
            Object.keys(equations).forEach(function (key) {
                equations[key].style.height = 'auto';
                equations[key].style.height = equations[key].scrollHeight + 2 + 'px';       // and its border
            });
        }

        function setPlaying(on) {
            playing = on;
            playButton.setAttribute('aria-pressed', on ? 'true' : 'false');
            playButton.textContent = on ? 'Stop' : 'Animate a';
            if (on) { phase = Math.acos(1 - 2 * sliders.a.value / sliders.a.max) / (2 * Math.PI); }      // carries on from where it is
            restart();
        }

        function load(next) {
            preset = next;
            centre = [0, 0];
            Object.keys(equations).forEach(function (key) { equations[key].value = preset[key]; });
            Object.keys(sliders).forEach(function (key) { sliders[key].value = preset[key]; label(key); });
            Array.prototype.forEach.call(presetList.children, function (button, i) { button.setAttribute('aria-pressed', PRESETS[i] === preset ? 'true' : 'false'); });
            fit();
            setPlaying(false);
            compile();
        }

        PRESETS.forEach(function (item) {
            var button = document.createElement('button');
            button.type = 'button';
            button.textContent = item.name;
            button.addEventListener('click', function () { load(item); });
            presetList.appendChild(button);
        });

        Object.keys(equations).forEach(function (key) { equations[key].addEventListener('input', function () { fit(); compile(); }); });
        Object.keys(sliders).forEach(function (key) {
            sliders[key].addEventListener('input', function () {
                label(key);
                if (key === 'a' && playing) { setPlaying(false); }
                if (key === 'brightness' && drawn) { show(); start(); } else { restart(); }
            });
        });
        playButton.addEventListener('click', function () { setPlaying(!playing); });
        root.querySelector('[data-action="reset"]').addEventListener('click', function () { load(preset); });
        root.querySelector('[data-action="save"]').addEventListener('click', function () {
            if (!drawn) { return; }
            show();         // the browser may have cleared the last one
            canvas.toBlob(function (blob) {
                var link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = 'Parametric.png';
                link.click();
                setTimeout(function () { URL.revokeObjectURL(link.href); }, 10000);
            });
        });

        // Dragging moves the picture. Not with a finger, which scrolls the page
        canvas.addEventListener('pointerdown', function (event) {
            if (event.pointerType === 'touch' || event.button !== 0) { return; }
            canvas.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        canvas.addEventListener('pointermove', function (event) {
            if (!canvas.hasPointerCapture(event.pointerId)) { return; }
            var size = 2 * halfHeight() / canvas.getBoundingClientRect().height;
            centre[0] -= event.movementX * size;
            centre[1] += event.movementY * size;
            restart();
        });

        canvas.addEventListener('webglcontextlost', function (event) { event.preventDefault(); cancelAnimationFrame(frame); frame = null; });
        canvas.addEventListener('webglcontextrestored', function () {
            gl.getExtension('EXT_color_buffer_float');
            createResources(); resize(); compile();
        });
        new IntersectionObserver(function (entries) {
            visible = entries[entries.length - 1].isIntersecting;
            start();
        }).observe(canvas);
        new ResizeObserver(function () { resize(); fit(); }).observe(canvas);
        document.fonts.ready.then(fit);

        createResources();
        resize();
        load(preset);
    }
})();
