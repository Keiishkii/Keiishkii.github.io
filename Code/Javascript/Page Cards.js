/* Page Cards.js
 *
 * 1. Focus mode for expandable cards
 *    A card containing <details class="page_more"> becomes the "active" card when it is clicked
 *    anywhere (links and buttons are ignored, and so is a click that ends a text selection). It opens,
 *    slides to the middle of its row, and the page scrolls so it sits in the middle of the screen,
 *    while the other cards in its row dim. Clicking another card makes that the active card and
 *    closes the previous one. While two cards change at once, the row holds the larger of the two
 *    sizes and eases from one to the other, so the cards don't shrink and re-grow. The active card
 *    also widens (and the card it replaces narrows) in step with the height change. Clicking the
 *    active card again, clicking elsewhere, or pressing Escape
 *    closes it and brings the other cards back. Visitors who prefer reduced motion get the same
 *    states without the animation.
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
 *
 * A row that also has data-steps becomes slides in the Complex view (Deck.js). While it does, everything here
 * leaves it alone: its cards go back to their original order and don't open, drag, scroll or loop.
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
    var CENTRE_LAG = 160;       // ms: how quickly a clicked card slides to the middle of its row
    var SEEK_LAG = 140;         // ms: how quickly the page scrolls to put the active card mid-screen
    var VIEW_INSET_TOP = 100;   // pixels at the top of the window covered by the fixed banner
    var EXPAND_MS = 420;        // how long a card takes to open or close
    var EXPAND_EASING = 'cubic-bezier(0.22, 0.7, 0.2, 1)';

    var SUBGRID = !!(window.CSS && CSS.supports && CSS.supports('grid-template-rows', 'subgrid'));

    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function inDeck(node) {
        return document.documentElement.getAttribute('data-view') === 'complex' && !!node.closest('[data-steps]');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        setupCardFocus();
        Array.prototype.forEach.call(document.querySelectorAll('[data-autoscroll], [data-drag]'), setupRow);
    }

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    /* ---------- cards: click to focus ---------- */

    var active = null;      // the card currently in focus
    var steering = 0;       // id of the running page-scroll animation, so a newer one replaces it

    function setupCardFocus() {
        document.addEventListener('click', onDocumentClick);

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && active && !event.defaultPrevented) { deactivate(active); }
        });

        // Taking over the wheel or touch ends any automatic page movement.
        window.addEventListener('wheel', stopSteering, { passive: true });
        window.addEventListener('touchstart', stopSteering, { passive: true });
    }

    function stopSteering() {
        steering++;
    }

    function detailsOf(card) {
        return card ? card.querySelector('details.page_more') : null;
    }

    function onDocumentClick(event) {
        // The page is hidden, or this click just brought it back (Content Toggle.js)
        if (event.defaultPrevented || document.documentElement.classList.contains('content_hidden')) { return; }

        // Switching the viewing mode, or hiding the page, leaves an open card open, so the page keeps its place.
        if (event.target.closest('#viewing_mode_toggle, #content_toggle, #bars_toggle') || inDeck(event.target)) { return; }

        var card = event.target.closest('.page_card');

        // Not an expandable card: a click elsewhere puts the active card away.
        if (!detailsOf(card)) {
            if (active) { deactivate(active); }
            return;
        }

        if (event.target.closest('summary')) {
            event.preventDefault();   // take over the native toggle so it can be animated
        } else {
            // Leave links and buttons alone.
            if (event.target.closest('a, button')) { return; }

            // A click that finishes selecting text should not change the card.
            var selection = window.getSelection ? window.getSelection() : null;
            if (selection && String(selection).length > 0 && card.contains(selection.anchorNode)) { return; }
        }

        if (card === active) {
            deactivate(card);
        } else {
            activate(card);
        }
    }

    function markActive(card) {
        var container = card.closest('.page_cards');
        card.classList.add('is_active');
        if (container) { container.classList.add('has_active'); }
        active = card;
    }

    function markInactive(card, clearDimming) {
        var container = card.closest('.page_cards');
        card.classList.remove('is_active');
        if (container && clearDimming) { container.classList.remove('has_active'); }
        if (active === card) { active = null; }
    }

    function activate(card) {
        var container = card.closest('.page_cards');
        var previous = (active && active !== card) ? active : null;
        var sameRow = !!previous && previous.closest('.page_cards') === container;

        if (sameRow) {
            // One smooth hand-over: the dimming stays, one card narrows as the other widens.
            changeCards(card, previous, function () {
                markInactive(previous, false);
                markActive(card);
            });
        } else {
            changeCards(card, null, function () { markActive(card); });
            if (previous) {
                changeCards(null, previous, function () { markInactive(previous, true); });
            }
        }

        centreInRow(card);
        steer(card, 'centre');
    }

    function deactivate(card) {
        changeCards(null, card, function () { markInactive(card, true); });
        steer(card, 'hold');
    }

    // Ask a scrolling row to slide so the card is in the middle of it.
    function centreInRow(card) {
        var row = card.closest('[data-autoscroll], [data-drag]');
        if (row) { row.dispatchEvent(new CustomEvent('page-centre', { detail: { card: card } })); }
    }

    // The card's centre, measured from layout rather than from where it is drawn. Hover and focus
    // effects move and scale cards, and measuring those would feed back into the scrolling.
    function centreOf(node) {
        var top = 0;
        for (var element = node; element; element = element.offsetParent) { top += element.offsetTop; }
        return top - window.scrollY + node.offsetHeight / 2;
    }

    /* ----- opening and closing ----- */

    // Opens one card and/or closes another. applyState() makes the real change (the is_active and
    // has_active classes, which also set each card's final width); it is called once the starting
    // sizes have been read and before the final sizes are measured.
    //
    // When two cards change together (a hand-over), or a row is already being held, the row's own
    // size is eased from where it is to where it ends up. Without that, the row would be only as tall
    // as the taller of the two animations at each moment, which dips and re-grows as one card
    // shrinks while the other grows. Widths need no such help: the two widths change by the same
    // amount at the same pace, so their total stays steady.
    function changeCards(openCard, closeCard, applyState) {
        var openDetails = detailsOf(openCard);
        var closeDetails = detailsOf(closeCard);

        if (!openDetails && !closeDetails) { applyState(); return; }

        if (reducedMotion || typeof Element.prototype.animate !== 'function') {
            applyState();
            if (openDetails) { openDetails.open = true; }
            if (closeDetails) { closeDetails.open = false; }
            return;
        }

        var container = (openCard || closeCard).closest('.page_cards');
        var useHold = !!container && ((openDetails && closeDetails) || container._pageHold === true);

        // 1. Where everything is right now, including anything mid-animation.
        var fromRow = useHold ? measureRow(container) : 0;
        var startOpen = openDetails ? freeze(openDetails) : 0;
        var startClose = closeDetails ? freeze(closeDetails) : 0;
        var widthOpen = openCard ? freezeWidth(openCard) : 0;
        var widthClose = closeCard ? freezeWidth(closeCard) : 0;

        // 2. Make the change, then measure where everything will end up, without painting either.
        applyState();
        if (useHold) { clearHold(container); }

        var closeWasOpen = closeDetails ? closeDetails.open : false;
        if (openDetails) { openDetails.open = true; }
        if (closeDetails) { closeDetails.open = false; }

        var endOpen = openDetails ? openDetails.offsetHeight : 0;
        var endClose = closeDetails ? closeDetails.offsetHeight : 0;
        var endWidthOpen = openCard ? openCard.offsetWidth : 0;
        var endWidthClose = closeCard ? closeCard.offsetWidth : 0;
        var toRow = useHold ? measureRow(container) : 0;

        if (closeDetails) { closeDetails.open = closeWasOpen; }   // stays open until its animation ends

        // 3. Play heights and widths together, and ease the row between its two sizes.
        var openAnimation = openDetails ? play(openDetails, true, startOpen, endOpen) : null;
        var closeAnimation = (closeDetails && closeWasOpen) ? play(closeDetails, false, startClose, endClose) : null;

        if (openCard) { playWidth(openCard, widthOpen, endWidthOpen); }
        if (closeCard) { playWidth(closeCard, widthClose, endWidthClose); }

        var lead = openAnimation || closeAnimation;
        if (useHold && lead) { holdRow(container, fromRow, toRow, lead); }
    }

    // The height on screen now, after stopping any animation already running on it.
    function freeze(details) {
        var height = details.offsetHeight;
        var running = details._pageAnimation;
        if (running) {
            running.onfinish = null;
            running.oncancel = null;
            running.cancel();
            details._pageAnimation = null;
        }
        details.style.overflow = '';
        details.removeAttribute('data-animating');
        return height;
    }

    function play(details, open, startHeight, endHeight) {
        details.style.overflow = 'hidden';
        details.setAttribute('data-animating', '');

        var animation = details.animate(
            [{ height: startHeight + 'px' }, { height: endHeight + 'px' }],
            { duration: EXPAND_MS, easing: EXPAND_EASING }
        );
        details._pageAnimation = animation;

        function done() {
            if (details._pageAnimation !== animation) { return; }   // replaced by a newer animation
            details._pageAnimation = null;
            details.style.overflow = '';
            details.removeAttribute('data-animating');
            if (!open) { details.open = false; }
        }

        animation.onfinish = done;
        animation.oncancel = done;
        return animation;
    }

    // The width on screen now, after stopping any width animation already running on the card.
    function freezeWidth(card) {
        var width = card.offsetWidth;
        var running = card._pageWidthAnimation;
        if (running) {
            running.onfinish = null;
            running.oncancel = null;
            running.cancel();
            card._pageWidthAnimation = null;
        }
        return width;
    }

    // The card's width changes by class, so once this ends it simply returns to its CSS width.
    function playWidth(card, startWidth, endWidth) {
        if (Math.abs(startWidth - endWidth) < 1) { return null; }

        var animation = card.animate(
            [{ width: startWidth + 'px' }, { width: endWidth + 'px' }],
            { duration: EXPAND_MS, easing: EXPAND_EASING }
        );
        card._pageWidthAnimation = animation;

        function done() {
            if (card._pageWidthAnimation === animation) { card._pageWidthAnimation = null; }
        }

        animation.onfinish = done;
        animation.oncancel = done;
        return animation;
    }

    /* ----- holding a row's size steady while its cards change ----- */

    function isAligned(row) {
        return SUBGRID && row.classList.contains('page_cards_aligned');
    }

    // Aligned rows: the height of the shared bottom row. Other rows: the row's own height.
    function measureRow(row) {
        if (isAligned(row)) {
            var tracks = window.getComputedStyle(row).gridTemplateRows.split(' ');
            return parseFloat(tracks[tracks.length - 1]) || 0;
        }
        return parseFloat(window.getComputedStyle(row).height) || 0;
    }

    function setHold(row, pixels) {
        if (isAligned(row)) {
            row.style.setProperty('--page_card_last', pixels + 'px');
        } else {
            row.style.minHeight = pixels + 'px';
        }
    }

    function clearHold(row) {
        row.style.removeProperty('--page_card_last');
        row.style.minHeight = '';
    }

    // Follows the card animation's own progress, so the row and the cards stay in step.
    function holdRow(row, from, to, animation) {
        var id = (row._pageHoldId || 0) + 1;
        row._pageHoldId = id;
        row._pageHold = true;

        setHold(row, from);

        function stop() {
            if (row._pageHoldId !== id) { return; }
            row._pageHold = false;
            clearHold(row);   // back to the natural size, which is where this ended up
        }

        function tick() {
            if (row._pageHoldId !== id) { return; }

            var state = animation.playState;
            if (state === 'finished' || state === 'idle') { stop(); return; }

            var progress = animation.effect.getComputedTiming().progress;
            if (progress !== null && progress !== undefined) {
                setHold(row, from + (to - from) * progress);
            }
            requestAnimationFrame(tick);
        }

        requestAnimationFrame(tick);
    }

    /* ----- scrolling the page ----- */

    // Scrolls the page while cards open and close.
    //   'centre': glide until the card sits in the middle of the visible window
    //   'hold':   keep the card's centre exactly where it is while it shrinks
    function steer(card, mode) {
        var id = ++steering;
        var held = centreOf(card);
        var started = performance.now();
        var lastTime = started;
        var lastY = window.scrollY;
        var stalled = 0;

        function wantedCentre() {
            if (mode === 'hold') { return held; }

            var height = card.offsetHeight;
            var visible = window.innerHeight - VIEW_INSET_TOP;

            // A card taller than the window lines up with the top instead of the middle.
            if (height > visible - 40) { return VIEW_INSET_TOP + 20 + height / 2; }
            return VIEW_INSET_TOP + visible / 2;
        }

        function tick(now) {
            if (id !== steering) { return; }

            var dt = Math.min(now - lastTime, 100);
            lastTime = now;

            var animating = !!document.querySelector('details[data-animating]');
            var drift = centreOf(card) - wantedCentre();

            // Close enough: stop, and don't chase small differences.
            if (Math.abs(drift) < 2 && !animating) { return; }

            var move = (mode === 'hold' || reducedMotion) ? drift : drift * (1 - Math.exp(-dt / SEEK_LAG));
            if (Math.abs(move) >= 0.25) { scrollPage(move); }

            // Give up if the page can't scroll any further (top or bottom of the page).
            if (!animating) {
                stalled = (Math.abs(window.scrollY - lastY) < 0.5) ? stalled + 1 : 0;
                if (stalled > 6 || now - started > 3000) { return; }
            }
            lastY = window.scrollY;

            requestAnimationFrame(tick);
        }

        requestAnimationFrame(tick);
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

        var centreCard = null;     // a card the row is currently sliding to the middle
        var centreUntil = 0;

        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (entries) {
                visible = entries[0].isIntersecting;
            }).observe(row);
        }

        /* ----- viewing mode: the deck gets the original cards, closed, in their original order ----- */

        var tabindex = row.getAttribute('tabindex');

        function applyView() {
            var deck = inDeck(row);

            if (deck) {
                if (active && row.contains(active)) {
                    freeze(detailsOf(active));
                    freezeWidth(active);
                    detailsOf(active).open = false;
                    markInactive(active, true);
                }
                Array.prototype.slice.call(row.children).forEach(function (card) {
                    if (originals.indexOf(card) === -1) { row.removeChild(card); }
                });
                originals.forEach(function (card) { row.appendChild(card); });
                copies = 0;
                pressed = dragging = false;
                row.classList.remove('is_dragging');
                centreCard = null;
            }

            row.scrollLeft = pos = assigned = velocity = 0;

            // Only a row that scrolls needs to be reachable by keyboard
            if (tabindex !== null) {
                if (deck) { row.removeAttribute('tabindex'); } else { row.setAttribute('tabindex', tabindex); }
            }
        }

        applyView();
        document.addEventListener('viewmodechange', applyView);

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

        /* ----- slide a clicked card to the middle of the row ----- */

        row.addEventListener('page-centre', function (event) {
            centreCard = event.detail.card;
            centreUntil = performance.now() + 2500;
            velocity = 0;
        });

        /* ----- mouse drag ----- */

        row.addEventListener('pointerdown', function (event) {
            if (event.pointerType !== 'mouse' || event.button !== 0 || inDeck(row)) { return; }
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

                centreCard = null;   // the visitor has taken over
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
            if (inDeck(row) || !visible || document.hidden || row.clientWidth < 200) { return; }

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
            } else if (centreCard) {
                // Slide so the clicked card ends up in the middle of the row. Measuring the card each
                // frame means this keeps working while cards are moved round the loop.
                var cardBox = centreCard.getBoundingClientRect();
                var rowBox = row.getBoundingClientRect();
                var offset = (cardBox.left + cardBox.width / 2) - (rowBox.left + rowBox.width / 2);

                var glide = smooth ? 1 - Math.exp(-dt / CENTRE_LAG) : 1;
                pos += offset * glide;
                velocity = 0;
                resumeAt = now + RESUME_DELAY;

                if (Math.abs(offset) < 0.5 || now > centreUntil) { centreCard = null; }
            } else {
                var held = touching ||
                    row.matches(':focus-visible') ||
                    !!row.querySelector(':focus-visible') ||
                    !!row.querySelector('details[open]');

                if (hovering || held) { resumeAt = now + RESUME_DELAY; }

                var target = (auto && now >= resumeAt) ? speed : 0;

                if (smooth) {
                    // Compare speeds, not directions, so a flick glides equally far both ways.
                    var tau = target > Math.abs(velocity) ? ACCEL_MS : DECEL_MS;
                    velocity += (target - velocity) * (1 - Math.exp(-dt / tau));
                } else {
                    velocity = target;
                }
                if (target === 0 && Math.abs(velocity) < 0.5) { velocity = 0; }

                pos += velocity * dt / 1000;
            }

            var wrapped = false;

            if (loop) {
                // Forward: the first card has fully left the view, so move it to the end. Only once there is
                // room to scroll back by its width: otherwise a card just brought round to the front (below)
                // would be sent straight back, and the row would hit its start and lose its speed.
                if (pos > step && first.getBoundingClientRect().right <= row.getBoundingClientRect().left &&
                    !first.classList.contains('is_active')) {
                    row.appendChild(first);
                    pos -= step;
                    dragTarget -= step;
                    wrapped = true;
                }
                // Backward (manual scrolling, or a flick still gliding): bring the last card round to the front.
                else if (pos <= 0 && (dragging || hovering || velocity < 0) &&
                    !row.lastElementChild.classList.contains('is_active')) {
                    // The room to make is that card's own width (plus the gap), which is no longer
                    // the same for every card.
                    var lastCard = row.lastElementChild;
                    var shift = lastCard.offsetWidth + (parseFloat(window.getComputedStyle(row).columnGap) || 0);
                    row.insertBefore(lastCard, first);
                    pos += shift;
                    dragTarget += shift;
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