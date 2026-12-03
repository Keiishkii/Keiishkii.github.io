/* Page Cards.js
 *
 * 1. Auto-scrolling card rows
 *    Add data-autoscroll to a .page_scroll row (optionally data-autoscroll="24", in pixels per second).
 *    The row drifts slowly to the left. When the first card has fully left the view it is moved to the
 *    end of the row, so the list loops without ever running out. If the cards don't fill enough width to
 *    loop (very wide screens), the set is copied once or twice; copies are hidden from assistive tech and
 *    can't be tabbed to.
 *    It pauses while the mouse is over the row, while a card is keyboard-focused, while any card is
 *    expanded, and while the visitor is touching the row. It does nothing for visitors who prefer
 *    reduced motion.
 *
 * 2. Click-to-expand cards
 *    A card containing <details class="page_more"> expands when it is clicked anywhere (links,
 *    buttons and the revealed text are ignored). The "Read more" summary still works on its own,
 *    including with the keyboard.
 */
(function () {
    'use strict';

    var DEFAULT_SPEED = 24;     // pixels per second
    var RESUME_DELAY = 700;     // ms to wait after the mouse leaves before drifting again
    var TOUCH_RESUME = 3000;    // ms after a touch ends
    var MAX_COPIES = 3;         // how many extra copies of the card set may be added on very wide screens

    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        setupCardToggles();
        if (reducedMotion) { return; }
        Array.prototype.forEach.call(document.querySelectorAll('[data-autoscroll]'), setupAutoScroll);
    }

    /* ---------- click to expand ---------- */

    function setupCardToggles() {
        document.addEventListener('click', function (event) {
            var card = event.target.closest('.page_card');
            if (!card) { return; }

            var details = card.querySelector('details.page_more');
            if (!details) { return; }

            // Leave links, buttons, the summary itself and the revealed text alone.
            if (event.target.closest('a, button, summary, .page_more > :not(summary)')) { return; }

            details.open = !details.open;
        });
    }

    /* ---------- auto-scrolling row ---------- */

    function setupAutoScroll(row) {
        var speed = parseFloat(row.getAttribute('data-autoscroll')) || DEFAULT_SPEED;
        var originals = Array.prototype.slice.call(row.children);
        if (originals.length < 2) { return; }

        var pos = row.scrollLeft;   // our own position, so slow speeds are not lost to pixel rounding
        var last = 0;
        var resumeAt = 0;
        var touching = false;
        var touchTimer = null;
        var visible = true;
        var copies = 0;

        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (entries) {
                visible = entries[0].isIntersecting;
            }).observe(row);
        }

        row.addEventListener('touchstart', function () {
            touching = true;
            clearTimeout(touchTimer);
        }, { passive: true });

        function endTouch() {
            clearTimeout(touchTimer);
            touchTimer = setTimeout(function () { touching = false; }, TOUCH_RESUME);
        }
        row.addEventListener('touchend', endTouch, { passive: true });
        row.addEventListener('touchcancel', endTouch, { passive: true });

        requestAnimationFrame(frame);

        function isPaused() {
            return touching ||
                row.matches(':hover') ||
                row.matches(':focus-visible') ||
                !!row.querySelector(':focus-visible') ||
                !!row.querySelector('details[open]');
        }

        function frame(now) {
            requestAnimationFrame(frame);

            var dt = last ? Math.min(now - last, 100) : 0;
            last = now;

            // Skip while off screen, in a background tab, or while the row is hidden (e.g. before the intro runs)
            if (!visible || document.hidden || row.clientWidth < 200) { return; }

            var first = row.firstElementChild;
            var second = first ? first.nextElementSibling : null;
            if (!second) { return; }

            var step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
            if (step <= 0) { return; }

            ensureLength(step);

            var paused = isPaused();

            if (paused) {
                resumeAt = now + RESUME_DELAY;
                pos = row.scrollLeft;
            } else if (now >= resumeAt) {
                pos += speed * dt / 1000;
                row.scrollLeft = pos;
            } else {
                pos = row.scrollLeft;
            }

            // Forward wrap: the first card has fully left the view, so move it to the end.
            if (first.getBoundingClientRect().right <= row.getBoundingClientRect().left) {
                row.appendChild(first);
                pos -= step;
                row.scrollLeft = pos;
            }
            // Backward wrap (manual scrolling only): bring the last card round to the front.
            else if (paused && row.scrollLeft <= 0) {
                row.insertBefore(row.lastElementChild, first);
                pos = row.scrollLeft + step;
                row.scrollLeft = pos;
            }
        }

        // The loop needs a little more content than the row can show. Copy the set if it doesn't.
        function ensureLength(step) {
            while (copies < MAX_COPIES && (row.scrollWidth - row.clientWidth) < (step + 60)) {
                originals.forEach(function (card) {
                    var copy = card.cloneNode(true);
                    copy.setAttribute('aria-hidden', 'true');
                    Array.prototype.forEach.call(copy.querySelectorAll('a, button, summary, [tabindex]'), function (node) {
                        node.setAttribute('tabindex', '-1');
                    });
                    Array.prototype.forEach.call(copy.querySelectorAll('details'), function (node) {
                        node.removeAttribute('open');
                    });
                    row.appendChild(copy);
                });
                copies++;
            }
        }
    }
})();