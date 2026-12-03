/* Page Cards.js
 *
 * 1. Click-to-expand cards
 *    A card containing <details class="page_more"> opens and closes when it is clicked anywhere (links
 *    and buttons are ignored, and so is a click that ends a text selection). The "Read more" summary
 *    still works and shows the state. The height animates, and the page scrolls by the same amount the
 *    card's centre moves, so the card grows upward and downward together. Visitors who prefer reduced
 *    motion get an instant toggle.
 *
 * 2. Draggable rows
 *    Rows with data-autoscroll or data-drag can be dragged sideways with the mouse. The row trails the
 *    pointer slightly, and a quick flick carries on and glides to a stop. A drag never counts as a
 *    click. Touch screens use their normal swipe scrolling.
 *
 * 3. Auto-scrolling, looping rows
 *    Add data-autoscroll to a .page_scroll row (optionally data-autoscroll="24", in pixels per second).
 *    The row eases up to speed, drifts to the left, and eases to a stop while the mouse is over it, a
 *    card is keyboard-focused or expanded, or the visitor is touching it. When the first card has fully
 *    left the view it is moved to the end, so the list loops. If the cards don't fill enough width to
 *    loop (very wide screens), the set is copied once or twice; copies are hidden from assistive tech
 *    and can't be tabbed to. Add data-loop to make a draggable row loop without auto-scrolling.
 *
 *    Visitors who prefer reduced motion get no auto-scroll, no easing and no momentum.
 */
(function () {
    'use strict';

    var DEFAULT_SPEED = 24;     // auto-scroll speed, pixels per second
    var RESUME_DELAY = 500;     // ms to wait after the mouse leaves before drifting again
    var TOUCH_RESUME = 3000;    // ms after a touch ends
    var MAX_COPIES = 3;         // extra copies of the card set allowed on very wide screens
    var DRAG_THRESHOLD = 6;     // pixels the mouse must move before a press counts as a drag
    var DRAG_LAG = 70;          // ms: how closely the row follows the mouse while dragging (lower = tighter)
    var ACCEL_MS = 900;         // time constant for speeding up (higher = gentler start)
    var DECEL_MS = 420;         // time constant for slowing down, and the length of a flick's glide
    var MAX_FLICK = 3000;       // cap on flick speed, pixels per second
    var EXPAND_MS = 420;        // how long a card takes to open or close
    var EXPAND_EASING = 'cubic-bezier(0.22, 0.7, 0.2, 1)';

    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        setupCardToggles();
        Array.prototype.forEach.call(document.querySelectorAll('[data-autoscroll], [data-drag]'), setupRow);
    }

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    /* ---------- click to expand ---------- */

    function setupCardToggles() {
        document.addEventListener('click', function (event) {
            var card = event.target.closest('.page_card');
            if (!card) { return; }

            var details = card.querySelector('details.page_more');
            if (!details) { return; }

            // The "Read more" summary: take over the native toggle so it can be animated.
            if (event.target.closest('summary')) {
                event.preventDefault();
                toggleDetails(details);
                return;
            }

            // Leave links and buttons alone.
            if (event.target.closest('a, button')) { return; }

            // A click that finishes selecting text should not close the card.
            var selection = window.getSelection ? window.getSelection() : null;
            if (selection && String(selection).length > 0 && card.contains(selection.anchorNode)) { return; }

            toggleDetails(details);
        });
    }

    function centreOf(node) {
        var rect = node.getBoundingClientRect();
        return rect.top + rect.height / 2;
    }

    function toggleDetails(details) {
        if (details.hasAttribute('data-animating')) { return; }

        if (reducedMotion || typeof details.animate !== 'function') {
            details.open = !details.open;
            return;
        }

        var card = details.closest('.page_card') || details;
        var opening = !details.open;
        var startCentre = centreOf(card);

        // Measure the collapsed and expanded heights without painting either.
        var startHeight = details.offsetHeight;
        var endHeight;
        if (opening) {
            details.open = true;
            endHeight = details.offsetHeight;
        } else {
            details.open = false;
            endHeight = details.offsetHeight;
            details.open = true;   // stays open until the animation has finished
        }

        details.style.overflow = 'hidden';
        details.setAttribute('data-animating', '');

        var animation = details.animate(
            [{ height: startHeight + 'px' }, { height: endHeight + 'px' }],
            { duration: EXPAND_MS, easing: EXPAND_EASING }
        );

        var running = true;

        // Each frame, scroll the page by however far the card's centre has drifted, which keeps the
        // centre still: the card grows (or shrinks) equally upward and downward.
        (function follow() {
            var drift = centreOf(card) - startCentre;
            if (Math.abs(drift) >= 0.5) { scrollPage(drift); }
            if (running) { requestAnimationFrame(follow); }
        })();

        function done() {
            running = false;
            details.style.overflow = '';
            details.removeAttribute('data-animating');
            if (!opening) { details.open = false; }
            var drift = centreOf(card) - startCentre;
            if (Math.abs(drift) >= 0.5) { scrollPage(drift); }
        }

        animation.onfinish = done;
        animation.oncancel = done;
    }

    function scrollPage(amount) {
        try {
            window.scrollBy({ top: amount, left: 0, behavior: 'instant' });
        } catch (error) {
            window.scrollBy(0, amount);
        }
    }

    /* ---------- draggable, auto-scrolling, looping rows ---------- */

    function setupRow(row) {
        var auto = !reducedMotion && row.hasAttribute('data-autoscroll');
        var loop = auto || row.hasAttribute('data-loop');
        var smooth = !reducedMotion;
        var speed = auto ? (parseFloat(row.getAttribute('data-autoscroll')) || DEFAULT_SPEED) : 0;

        var originals = Array.prototype.slice.call(row.children);
        if (originals.length < 2) { return; }

        var pos = row.scrollLeft;      // our own float position, so slow speeds aren't lost to pixel rounding
        var assigned = pos;            // the last value we wrote, to notice when something else moves the row
        var velocity = 0;              // pixels per second; positive scrolls towards later cards
        var last = 0;
        var resumeAt = 0;
        var visible = true;
        var copies = 0;

        var touching = false;
        var touchTimer = null;

        var pressed = false;
        var dragging = false;
        var pointerId = null;
        var startX = 0;
        var lastX = 0;
        var dragTarget = 0;
        var pointerVelocity = 0;
        var lastMoveTime = 0;
        var suppressClick = false;

        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (entries) {
                visible = entries[0].isIntersecting;
            }).observe(row);
        }

        /* ----- touch: pause while a finger is on the row ----- */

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

        /* ----- mouse drag ----- */

        row.addEventListener('pointerdown', function (event) {
            if (event.pointerType !== 'mouse' || event.button !== 0) { return; }
            // Let people select the revealed text instead of dragging it.
            if (event.target.closest('.page_more > :not(summary)')) { return; }

            pressed = true;
            dragging = false;
            pointerId = event.pointerId;
            startX = lastX = event.clientX;
        });

        row.addEventListener('pointermove', function (event) {
            if (!pressed || event.pointerId !== pointerId) { return; }

            if (!dragging) {
                if (Math.abs(event.clientX - startX) < DRAG_THRESHOLD) { return; }
                dragging = true;
                row.classList.add('is_dragging');
                try { row.setPointerCapture(pointerId); } catch (error) { /* not supported */ }
                if (window.getSelection) { window.getSelection().removeAllRanges(); }

                dragTarget = pos;
                pointerVelocity = 0;
                lastMoveTime = performance.now();
                lastX = event.clientX;   // start from here, so the row doesn't jump
                return;
            }

            var dx = event.clientX - lastX;
            lastX = event.clientX;
            dragTarget -= dx;

            // Track how fast the pointer is moving, for the flick when it is let go.
            var now = performance.now();
            var elapsed = now - lastMoveTime;
            if (elapsed > 0) {
                pointerVelocity = pointerVelocity * 0.6 + (dx / elapsed * 1000) * 0.4;
            }
            lastMoveTime = now;
        });

        function release(event) {
            if (!pressed || (event && event.pointerId !== pointerId)) { return; }
            pressed = false;

            if (dragging) {
                dragging = false;
                suppressClick = true;
                setTimeout(function () { suppressClick = false; }, 0);
                row.classList.remove('is_dragging');
                try { row.releasePointerCapture(pointerId); } catch (error) { /* already released */ }

                // A flick carries on and glides to a stop; a pointer that was still when released doesn't.
                var moving = (performance.now() - lastMoveTime) < 80;
                velocity = (smooth && moving) ? clamp(-pointerVelocity, -MAX_FLICK, MAX_FLICK) : 0;
            }
        }

        row.addEventListener('pointerup', release);
        row.addEventListener('pointercancel', release);

        // A drag must not count as a click on the card underneath.
        row.addEventListener('click', function (event) {
            if (suppressClick) {
                event.stopPropagation();
                event.preventDefault();
            }
        }, true);

        // Stop the browser starting its own image drag-and-drop.
        row.addEventListener('dragstart', function (event) { event.preventDefault(); });

        /* ----- the frame loop: dragging, momentum, auto-scroll and looping ----- */

        requestAnimationFrame(frame);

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

            if (auto) { ensureLength(step); }

            // If something else moved the row (wheel, keys, touch), follow it and drop our momentum.
            var current = row.scrollLeft;
            if (!dragging && Math.abs(current - assigned) > 1.5) {
                pos = current;
                assigned = current;
                velocity = 0;
            }

            var hovering = row.matches(':hover');

            if (dragging) {
                // The row trails the pointer a little, which is what makes it feel fluid.
                var follow = smooth ? 1 - Math.exp(-dt / DRAG_LAG) : 1;
                pos += (dragTarget - pos) * follow;
                velocity = 0;
                resumeAt = now + RESUME_DELAY;
            } else {
                var held = touching ||
                    row.matches(':focus-visible') ||
                    !!row.querySelector(':focus-visible') ||
                    !!row.querySelector('details[open]');

                if (hovering || held) { resumeAt = now + RESUME_DELAY; }

                var target = (auto && now >= resumeAt) ? speed : 0;

                if (smooth) {
                    var tau = target > velocity ? ACCEL_MS : DECEL_MS;
                    velocity += (target - velocity) * (1 - Math.exp(-dt / tau));
                } else {
                    velocity = target;
                }
                if (target === 0 && Math.abs(velocity) < 0.5) { velocity = 0; }

                pos += velocity * dt / 1000;
            }

            var wrapped = false;

            if (loop) {
                // Forward: the first card has fully left the view, so move it to the end.
                if (first.getBoundingClientRect().right <= row.getBoundingClientRect().left) {
                    row.appendChild(first);
                    pos -= step;
                    dragTarget -= step;
                    wrapped = true;
                }
                // Backward (manual scrolling only): bring the last card round to the front.
                else if (pos <= 0 && (dragging || hovering)) {
                    row.insertBefore(row.lastElementChild, first);
                    pos += step;
                    dragTarget += step;
                    wrapped = true;
                }
            } else {
                var max = Math.max(0, row.scrollWidth - row.clientWidth);
                pos = clamp(pos, 0, max);
                dragTarget = clamp(dragTarget, 0, max);
            }

            if (wrapped || pos !== assigned) {
                row.scrollLeft = pos;
                assigned = pos;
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