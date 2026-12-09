/* Smooth Scroll.js
 *
 * Gives mouse-wheel scrolling a short glide: each wheel step moves a target position, and the page
 * eases towards it, slowing down as it arrives.
 *
 * Left alone, so they behave as normal:
 *   - touchpads and touch screens (they already have their own momentum)
 *   - sideways scrolling, and ctrl + wheel (zoom)
 *   - wheeling over an element that scrolls by itself (a dropdown, a code block, ...)
 *   - visitors who prefer reduced motion
 * Any other scroll (keys, scrollbar, links, scripts) takes over at once and cancels the glide.
 */
(function () {
    'use strict';

    var CONFIG = {
        ease: 0.12,         // share of the remaining distance covered each frame (at 60fps): lower glides longer
        lineHeight: 40      // pixels per "line", for wheels that report lines instead of pixels
    };

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }

    var target = 0;         // where the page is heading
    var position = 0;       // where it is now, kept as a fraction for smooth easing
    var lastSet = -1;       // the scroll position last set here, to notice anything else moving the page
    var frame = null;
    var lastTime = 0;

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('scroll', onScroll, { passive: true });
    ['keydown', 'mousedown', 'touchstart'].forEach(function (type) {
        window.addEventListener(type, stop, { passive: true });
    });

    function onWheel(event) {
        if (event.ctrlKey || event.shiftKey || event.defaultPrevented) { return; }
        if (document.querySelector('dialog[open]')) { return; }   // a modal (e.g. the gallery viewer) is open
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) { return; }
        if (!isMouseWheel(event)) { return; }
        if (scrollsItself(event.target, event.deltaY)) { return; }

        event.preventDefault();

        if (!frame) {
            position = target = window.scrollY;
            lastTime = performance.now();
            frame = requestAnimationFrame(tick);
        }

        var delta = event.deltaMode === 1 ? event.deltaY * CONFIG.lineHeight
                  : event.deltaMode === 2 ? event.deltaY * window.innerHeight
                  : event.deltaY;
        var max = document.documentElement.scrollHeight - window.innerHeight;
        target = Math.max(0, Math.min(max, target + delta));
    }

    // Mouse wheels report whole lines, or large whole-pixel steps; touchpads report many small ones.
    function isMouseWheel(event) {
        if (event.deltaMode !== 0) { return true; }
        var dy = Math.abs(event.deltaY);
        return dy >= 40 && Math.abs(dy - Math.round(dy)) < 0.01;
    }

    // True if an element under the pointer can still scroll in this direction, so it should get the wheel.
    function scrollsItself(node, deltaY) {
        for (; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
            if (node.nodeType !== 1) { continue; }
            var overflow = getComputedStyle(node).overflowY;
            if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) {
                if (deltaY < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1) {
                    return true;
                }
            }
        }
        return false;
    }

    function tick(now) {
        // the same feel at any frame rate
        var step = 1 - Math.pow(1 - CONFIG.ease, (now - lastTime) / (1000 / 60));
        lastTime = now;

        position += (target - position) * step;
        if (Math.abs(target - position) < 0.5) { position = target; }

        lastSet = Math.round(position);
        try {
            window.scrollTo({ top: lastSet, left: window.scrollX, behavior: 'instant' });
        } catch (error) {
            window.scrollTo(window.scrollX, lastSet);
        }

        frame = position === target ? null : requestAnimationFrame(tick);
    }

    // Something else moved the page (a link, the scrollbar, a script): let it, and drop the glide.
    function onScroll() {
        if (frame && Math.abs(window.scrollY - lastSet) > 2) { stop(); }
    }

    function stop() {
        if (frame) {
            cancelAnimationFrame(frame);
            frame = null;
        }
    }
})();
