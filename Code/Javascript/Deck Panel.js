/* Deck Panel.js  (used by Deck.js, styles: .deck_panel in Deck.css)
 *
 * The dark panel behind a slide's text: a plate with two slanted corners, whose other two corners break up
 * into halftone dots. It is drawn on a canvas, so it needs no image files.
 *
 * Deck.js moves it along with its slide. It can also grow out from its centre, as dots that swell until they
 * join up. It is only redrawn for that, or when the window changes size, so moving it costs very little.
 * The colours, opacity and the space for the dots are the --deck_panel properties in Deck.css.
 *
 *   var panel = createDeckPanel(parent);
 *   panel.show(size)                      0 is nothing, 1 is the whole panel
 *   panel.animate([{ to: <size>, duration: <ms>, delay: <ms> }, ...])      one after another, from where it is now
 *   panel.hurry()                         if it is waiting out a delay, starts now instead
 *   panel.hide()
 *   panel.node                            the canvas
 */
window.createDeckPanel = function (parent) {
    'use strict';

    var DOT_GAP = 18;               // halftone spacing, in pixels
    var BAND = 0.55;                // how wide the ring of growing dots is, as a share of the panel
    var MARGIN = 14;                // how far the plate reaches past the slide's own box
    var CUT_X = 30;                 // the slanted corners
    var CUT_Y = 48;
    var MAX_PIXELS = 2600000;       // keeps the canvas affordable on large, high density screens

    var canvas = document.createElement('canvas');
    canvas.className = 'deck_panel';
    canvas.setAttribute('aria-hidden', 'true');
    parent.appendChild(canvas);
    var pen = canvas.getContext('2d');

    var plate = null;               // its edges, in pixels from the corner of the canvas
    var dots = [];                  // { x, y, far, size, outside }: far is 0 at the centre and 1 at the corners
    var colour = '';
    var opacity = 1;
    var line = null;
    var size = 0;
    var frame = 0;
    var start = 0;                  // when the move being played begins
    var visible = false;
    var laidOut = '';               // the size of canvas the dots were worked out for
    var drawn = -1;                 // the size the panel was last drawn at

    window.addEventListener('resize', function () {
        if (visible) { refresh(); }
    });

    function clamp(value) { return Math.max(0, Math.min(1, value)); }
    function smooth(value) { value = clamp(value); return value * value * (3 - 2 * value); }

    function snap(length) { return Math.max(1, Math.round(length / DOT_GAP * 2)) * DOT_GAP / 2; }

    function layout() {
        var width = canvas.offsetWidth;
        var height = canvas.offsetHeight;
        var style = getComputedStyle(canvas);
        var space = parseFloat(style.getPropertyValue('--deck_panel_space')) || 0;
        var ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / Math.max(1, width * height)));

        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
        pen.setTransform(ratio, 0, 0, ratio, 0, 0);

        var reach = space - MARGIN;
        // A whole number of dots across, so that every edge runs through the middle of a row of them
        plate = { x: width / 2, y: height / 2, halfWidth: snap(width / 2 - reach), halfHeight: snap(height / 2 - reach) };
        plate.left = plate.x - plate.halfWidth;
        plate.right = plate.x + plate.halfWidth;
        plate.top = plate.y - plate.halfHeight;
        plate.bottom = plate.y + plate.halfHeight;

        // The outline fades away towards the corners made of dots
        colour = style.getPropertyValue('--deck_panel_colour').trim();
        opacity = parseFloat(style.getPropertyValue('--deck_panel_opacity')) || 1;
        var lineColour = style.getPropertyValue('--deck_panel_line').trim();
        line = pen.createLinearGradient(plate.right, plate.top, plate.left, plate.bottom);
        line.addColorStop(0.3, lineColour + '00');
        line.addColorStop(0.5, lineColour);
        line.addColorStop(0.7, lineColour + '00');

        dots = [];
        var startX = plate.left % DOT_GAP - DOT_GAP;
        for (var row = 0, y = plate.top % DOT_GAP - DOT_GAP; y < height + DOT_GAP; y += DOT_GAP / 2, row++) {
            for (var x = startX + (row % 2 ? DOT_GAP / 2 : 0); x < width + DOT_GAP; x += DOT_GAP) {
                var dx = Math.max(plate.left - x, 0, x - plate.right);
                var dy = Math.max(plate.top - y, 0, y - plate.bottom);
                var outside = x < plate.left + 1 || x > plate.right - 1 || y < plate.top + 1 || y > plate.bottom - 1;
                var full = 1;
                if (outside) {
                    // Only the top right and bottom left have dots, which shrink with distance
                    var across = (x - plate.left) / (plate.right - plate.left);
                    var down = (y - plate.top) / (plate.bottom - plate.top);
                    var spread = reach * smooth((Math.abs(across - down) - 0.3) / 0.45);
                    full = spread ? 1 - Math.sqrt(dx * dx + dy * dy) / spread : 0;
                    if (full < 0.12) { continue; }
                }
                dots.push({ x: x, y: y, far: distance(x, y), size: full, outside: outside });
            }
        }
    }

    function distance(x, y) {
        var dx = (x - plate.x) / plate.halfWidth;
        var dy = (y - plate.y) / plate.halfHeight;
        return Math.sqrt((dx * dx + dy * dy) / 2);
    }

    function tracePlate() {
        pen.beginPath();
        pen.moveTo(plate.left + CUT_X, plate.top);
        pen.lineTo(plate.right, plate.top);
        pen.lineTo(plate.right, plate.bottom - CUT_Y);
        pen.lineTo(plate.right - CUT_X, plate.bottom);
        pen.lineTo(plate.left, plate.bottom);
        pen.lineTo(plate.left, plate.top + CUT_Y);
        pen.closePath();
    }

    function draw() {
        drawn = size;

        // Dots nearer than "solid" have joined up; from there to the front they get smaller
        var front = size * (1.12 + BAND);
        var solid = front - BAND;

        pen.clearRect(0, 0, canvas.width, canvas.height);
        pen.fillStyle = colour;

        traceDots(true, front, solid);
        pen.fill();

        pen.save();
        tracePlate();
        if (size >= 1) {
            pen.fill();
        } else {
            pen.clip();
            traceDots(false, front, solid);
            if (solid > 0) {
                var reach = solid * Math.SQRT2;
                pen.moveTo(plate.x + plate.halfWidth * reach, plate.y);
                pen.ellipse(plate.x, plate.y, plate.halfWidth * reach, plate.halfHeight * reach, 0, 0, 6.2832);
            }
            pen.fill();
        }
        pen.restore();

        pen.globalAlpha = smooth((size - 0.8) / 0.2);
        pen.strokeStyle = line;
        pen.lineWidth = 1;
        tracePlate();
        pen.stroke();

        // Made see-through all at once, so that overlapping dots don't show. Not CSS opacity: the transitions animate that.
        pen.globalAlpha = opacity;
        pen.globalCompositeOperation = 'destination-in';
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.globalCompositeOperation = 'source-over';
        pen.globalAlpha = 1;
    }

    function traceDots(outside, front, solid) {
        pen.beginPath();
        dots.forEach(function (dot) {
            if (dot.outside !== outside || dot.far >= front || (!outside && dot.far < solid - 0.03)) { return; }
            var radius = DOT_GAP * 0.52 * dot.size * smooth((front - dot.far) / BAND);     // 0.5 is just enough to join up
            if (radius < 0.4) { return; }
            pen.moveTo(dot.x + radius, dot.y);
            pen.arc(dot.x, dot.y, radius, 0, 6.2832);
        });
    }

    function show(newSize) {
        cancelAnimationFrame(frame);
        size = newSize;
        visible = true;
        canvas.classList.add('is_shown');
        refresh();
    }

    // Only does the work that is needed: usually none
    function refresh() {
        var fit = [canvas.offsetWidth, canvas.offsetHeight, window.devicePixelRatio].join();
        if (fit !== laidOut) { layout(); laidOut = fit; drawn = -1; }
        if (size !== drawn) { draw(); }
    }

    function hide() {
        cancelAnimationFrame(frame);
        visible = false;
        canvas.classList.remove('is_shown');
    }

    function animate(moves) {
        cancelAnimationFrame(frame);
        if (!moves.length) { return; }
        var move = moves[0];
        var from = size;
        start = performance.now() + (move.delay || 0);

        function step(now) {
            var progress = clamp((now - start) / move.duration);
            size = from + (move.to - from) * smooth(progress);
            if (progress > 0) { draw(); }
            if (progress < 1) { frame = requestAnimationFrame(step); } else { animate(moves.slice(1)); }
        }
        frame = requestAnimationFrame(step);
    }

    function hurry() { start = Math.min(start, performance.now()); }

    return { node: canvas, show: show, hide: hide, animate: animate, hurry: hurry };
};
