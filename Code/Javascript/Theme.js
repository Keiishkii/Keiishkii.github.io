/* Theme.js  (colours: Variables.css, and Themes.css for the pages with a theme)
 *
 * Stylesheets follow the page's theme by themselves, but pictures drawn by scripts can't. This gives them
 *
 *   themeColour('#41c090')         the site's teal version of a colour, turned into the theme's version of it
 *   themeColour('#41c09038')       the same, see-through
 *   themeColour([65, 192, 144])    the same, as red, green and blue
 *
 * It turns the hue by as much as the highlight colour differs from the usual mint, and keeps the lightness, so light and
 * dark shades still go together. Without a theme, colours come back as they were. Only use it for the site's own
 * greens: not for those that mean something, such as the axes, or leaves on a tree.
 *
 * It also blends from one theme to the next. Each page is loaded afresh, so the colours of the last one are kept for the
 * tab: a page with other colours starts in those, and changes to its own. Visitors who prefer reduced motion get the new
 * colours straight away.
 */
(function () {
    'use strict';

    var MINT = [65, 192, 144];      // --UI_hightlight_secondary_colour in Variables.css
    var known = {};
    var style = getComputedStyle(document.documentElement);
    var from = toHue(MINT);
    var to = toHue(parse(style.getPropertyValue('--UI_hightlight_secondary_colour').trim()) || MINT);
    var turn = to.hue - from.hue;
    var strength = to.strength / from.strength;

    window.themeColour = function (colour) {
        if (Math.abs(turn) < 0.001) { return colour; }
        if (known[colour]) { return known[colour]; }

        var text = typeof colour === 'string';
        var at = toHue(text ? parse(colour) : colour);
        var parts = toRGB(at.light, at.strength * strength, at.hue + turn);
        known[colour] = text ? toHex(parts) + colour.slice(7) : parts;
        return known[colour];
    };

    /* ---------- changing theme ---------- */


    var BLENDED = ['hightlight_secondary', 'chrome_back', 'chrome_front', 'chrome_line', 'chrome_text', 'chrome_accent', 'chrome_hover', 'chrome_divider', 'chrome_dim', 'chrome_edge']
        .map(function (name) { return '--UI_' + name + '_colour'; });
    var DURATION = 900;             // ms
    var LONGEST_WAIT = 800;         // ms to wait for the new background, before starting without it
    var KEY = 'theme';

    var root = document.documentElement;
    var own = { name: root.getAttribute('data-theme') || 'teal', colours: BLENDED.map(function (name) { return style.getPropertyValue(name).trim(); }) };
    var frame = 0;
    arrive();
    // Back and Forward can bring a page back as it was left, without running it again
    window.addEventListener('pageshow', function (event) { if (event.persisted) { arrive(); } });

    function arrive() {
        var last = null;
        try {
            last = JSON.parse(sessionStorage.getItem(KEY));
            sessionStorage.setItem(KEY, JSON.stringify(own));
        } catch (error) { /* storage is blocked: no blend */ }
        finish();
        if (!last || last.name === own.name || !last.colours || last.colours.length !== BLENDED.length) { return; }
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }

        var before = last.colours.map(parse), after = own.colours.map(parse);
        if (before.concat(after).indexOf(null) > -1) { return; }
        root.setAttribute('data-theme-from', last.name);
        // Deck Panel.js only reads this once, so it gets the final colour from the start
        root.style.setProperty('--theme_edge', own.colours[BLENDED.length - 1]);
        show(0);

        var started = false;
        function start() {
            if (started) { return; }
            started = true;
            var from = 0;
            frame = requestAnimationFrame(function step(now) {
                from = from || now;
                var t = Math.min(1, (now - from) / DURATION);
                if (t === 1) { finish(); return; }
                show(t * t * (3 - 2 * t));
                frame = requestAnimationFrame(step);
            });
        }
        whenReady(function () {
            var picture = new Image();
            picture.src = getComputedStyle(document.getElementById('background_image')).backgroundImage.replace(/^url\(["']?|["']?\)$/g, '');
            picture.decode().then(start, start);
            setTimeout(start, LONGEST_WAIT);
        });

        function show(t) {
            BLENDED.forEach(function (name, i) {
                root.style.setProperty(name, toHex(before[i].map(function (part, j) { return Math.round(part + (after[i][j] - part) * t); })));
            });
            root.style.setProperty('--theme_from_left', 1 - t);
        }
    }

    function finish() {
        cancelAnimationFrame(frame);
        BLENDED.concat('--theme_from_left', '--theme_edge').forEach(function (name) { root.style.removeProperty(name); });
        root.removeAttribute('data-theme-from');
    }

    function whenReady(run) {
        if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', run); } else { run(); }
    }

    /* ---------- colours ---------- */

    function toHex(rgb) {
        return '#' + rgb.map(function (part) { return (part < 16 ? '0' : '') + part.toString(16); }).join('');
    }

    function parse(hex) {
        return /^#[0-9a-f]{6}/i.test(hex) ? [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }) : null;
    }

    /* The Oklab colour space, where turning the hue doesn't make a colour look lighter or darker:
       https://bottosson.github.io/posts/oklab/ */
    function toHue(rgb) {
        var c = rgb.map(function (part) { part /= 255; return part <= 0.04045 ? part / 12.92 : Math.pow((part + 0.055) / 1.055, 2.4); });
        var l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]);
        var m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]);
        var s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
        var a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
        var b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
        return { light: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, strength: Math.sqrt(a * a + b * b), hue: Math.atan2(b, a) };
    }

    function toRGB(light, strength, hue) {
        var a = strength * Math.cos(hue), b = strength * Math.sin(hue);
        var l = Math.pow(light + 0.3963377774 * a + 0.2158037573 * b, 3);
        var m = Math.pow(light - 0.1055613458 * a - 0.0638541728 * b, 3);
        var s = Math.pow(light - 0.0894841775 * a - 1.2914855480 * b, 3);
        return [
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
        ].map(function (part) {
            part = Math.max(0, Math.min(1, part));
            return Math.round(255 * (part <= 0.0031308 ? part * 12.92 : 1.055 * Math.pow(part, 1 / 2.4) - 0.055));
        });
    }
})();
