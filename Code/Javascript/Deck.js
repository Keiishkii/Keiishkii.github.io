/* Deck.js  (styles: Deck.css)
 *
 * The Complex view as a presentation: each .page_section fills the window as a slide, and moving between
 * them plays a transition. In the Simple view the same sections are a normal page, and this does nothing.
 *
 * Moving around: mouse wheel or trackpad, arrow keys, Page Up / Down, Space, Home / End, swiping, the buttons
 * in the bottom left, or the rail on the right. A slide taller than the window scrolls first, then moves on.
 *
 * Markup, all optional, on a .page_section:
 *   data-slide-label="<text>"        its name in the rail and counter (otherwise its heading)
 *   data-transition="<name>"         how it arrives: push (the default), cube, zoom, stack or wipe.
 *                                    Going back plays the same transition in reverse.
 *   data-code="<code>"               a line typed in the bottom left as it arrives (and across the wipe)
 * On an element inside it:
 *   data-steps                       its children are shown one at a time, before moving to the next slide
 *
 * The slide's id is kept in the address, so a link such as /#section_projects opens on it.
 * Visitors who prefer reduced motion get the slides without the transitions.
 */
(function () {
    'use strict';

    var DURATION = 850;             // ms for a slide transition
    // The wipe lasts as long as its line of code needs: cover, type, time to read, uncover
    var WIPE_SWEEP = 600;           // ms for the panels to cover the window, and again to leave
    var WIPE_TYPE = 20;             // ms to type each character
    var WIPE_READ = 700;            // ms the finished line stays up, plus WIPE_READ_CHAR for each character
    var WIPE_READ_CHAR = 16;
    var WHEEL_REPEAT = 1500;        // ms before a wheel that keeps turning moves on again
    var STEP_DURATION = 600;        // moving between steps in a slide
    var EASING = 'cubic-bezier(0.7, 0, 0.2, 1)';
    var EASING_IN = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
    var GESTURE_GAP = 160;          // ms without wheel events that ends a scroll gesture
    var SWIPE = 50;                 // pixels a swipe must cover

    // What the leaving slide (out) and the arriving slide (in) do. Reversed when going back.
    var P = 'perspective(1600px) ';
    var TRANSITIONS = {
        push: {
            out: [{ transform: P + 'none' }, { transform: P + 'translateX(-105vw) rotateY(35deg)', opacity: 0.2 }],
            in:  [{ transform: P + 'translateX(105vw) rotateY(-35deg)', opacity: 0.2 }, { transform: P + 'none' }]
        },
        cube: {
            out: [{ transform: P + 'translateZ(-50vw) rotateY(0deg) translateZ(50vw)' },
                  { transform: P + 'translateZ(-90vw) rotateY(-45deg) translateZ(50vw)', offset: 0.5 },
                  { transform: P + 'translateZ(-50vw) rotateY(-90deg) translateZ(50vw)' }],
            in:  [{ transform: P + 'translateZ(-50vw) rotateY(90deg) translateZ(50vw)' },
                  { transform: P + 'translateZ(-90vw) rotateY(45deg) translateZ(50vw)', offset: 0.5 },
                  { transform: P + 'translateZ(-50vw) rotateY(0deg) translateZ(50vw)' }]
        },
        zoom: {
            out: [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(3.2)', opacity: 0, offset: 0.75 }, { transform: 'scale(4)', opacity: 0 }],
            in:  [{ transform: 'scale(0.3)', opacity: 0 }, { transform: 'scale(0.45)', opacity: 0, offset: 0.25 }, { transform: 'scale(1)', opacity: 1 }]
        },
        stack: {
            out: [{ transform: P + 'none', opacity: 1 }, { transform: P + 'translateY(-12%) scale(0.7) rotateX(18deg)', opacity: 0 }],
            in:  [{ transform: P + 'translateY(100vh)' }, { transform: P + 'none' }]
        },
        wipe: {     // the slides swap while the panels cover the window
            out: [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.501 }, { opacity: 0 }],
            in:  [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.501 }, { opacity: 1 }]
        }
    };

    var root = document.documentElement;
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
        typeof Element.prototype.animate !== 'function';

    // The sigil in the navigation has hidden the page (Content Toggle.js)
    function contentHidden() { return root.classList.contains('content_hidden'); }

    function isComplex() { return root.getAttribute('data-view') === 'complex'; }

    // Set before the page paints, so the normal page never flashes on screen.
    if (isComplex()) { root.classList.add('deck_on'); }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function element(tag, className, text) {
        var node = document.createElement(tag);
        node.className = className;
        if (text) { node.textContent = text; }
        return node;
    }

    function button(className, label, onClick) {
        var node = element('button', className);
        node.type = 'button';
        node.setAttribute('aria-label', label);
        node.addEventListener('click', onClick);
        return node;
    }

    // Keyframes played backwards
    function reversed(frames) {
        return frames.slice().reverse().map(function (frame) {
            var copy = Object.assign({}, frame);
            if (copy.offset !== undefined) { copy.offset = 1 - copy.offset; }
            return copy;
        });
    }

    function init() {
        var slides = Array.prototype.map.call(document.querySelectorAll('#content_container .page_section'), function (section) {
            var heading = section.querySelector('h1, h2');
            return {
                section: section,
                label: section.getAttribute('data-slide-label') || (heading ? heading.textContent.trim() : ''),
                transition: TRANSITIONS[section.getAttribute('data-transition')] ? section.getAttribute('data-transition') : 'push',
                code: section.getAttribute('data-code') || '',
                holder: section.querySelector('[data-steps]'),
                steps: [],
                step: 0
            };
        });
        if (!slides.length) { root.classList.remove('deck_on'); return; }

        var on = false;
        var current = 0;
        var running = [];           // animations being played
        var finishMove = null;      // tidies up the transition being played
        var hud = buildHud();
        slides.forEach(buildSteps);

        document.addEventListener('viewmodechange', function (event) {
            if (event.detail.mode === 'complex') {
                start(indexOf(event.detail.section));
            } else {
                stop();
            }
        });
        window.addEventListener('hashchange', function () {
            var index = indexOf(document.getElementById(location.hash.slice(1)));
            if (on && index > -1) { go(index, 0); }
        });
        window.addEventListener('wheel', onWheel, { passive: false, capture: true });
        document.addEventListener('keydown', onKey);
        document.addEventListener('touchstart', onTouchStart, { passive: true });
        document.addEventListener('touchend', onTouchEnd, { passive: true });

        if (isComplex()) { start(indexOf(document.getElementById(location.hash.slice(1)))); }

        /* ---------- turning the deck on and off ---------- */

        function indexOf(section) {
            for (var i = 0; i < slides.length; i++) {
                if (section && slides[i].section === section) { return i; }
            }
            return -1;
        }

        function start(index) {
            on = true;
            root.classList.add('deck_on');
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

            // Read here rather than once: a scrolling row changes the order of its cards in the Simple view
            slides.forEach(function (slide) {
                slide.steps = slide.holder ? Array.prototype.slice.call(slide.holder.children) : [];
                slide.steps.forEach(function (step) {
                    var details = step.querySelector('details');
                    if (details) { details.open = true; }
                });
                showStep(slide, 0);
                slide.section.inert = true;
                slide.section.classList.remove('is_current');
            });

            current = Math.max(0, index);
            slides[current].section.inert = false;
            slides[current].section.classList.add('is_current');
            slides[current].section.scrollTop = 0;
            updateHud();
            enterContent(slides[current].section, 0);
        }

        function stop() {
            settle();
            on = false;
            root.classList.remove('deck_on');

            slides.forEach(function (slide) {
                slide.section.inert = false;
                slide.section.classList.remove('is_current');
                slide.steps.forEach(function (step) {
                    var details = step.querySelector('details');
                    if (details) { details.open = false; }
                    step.inert = false;
                    step.classList.remove('is_current');
                });
            });

            // Carry on reading from the same section
            if (current > 0) {
                slides[current].section.scrollIntoView({ behavior: 'instant', block: 'start' });
            } else {
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            }
        }

        /* ---------- moving ---------- */

        function next() {
            var slide = slides[current];
            if (slide.step < slide.steps.length - 1) { go(current, slide.step + 1); }
            else if (current < slides.length - 1) { go(current + 1, 0); }
        }

        function previous() {
            var slide = slides[current];
            if (slide.step > 0) { go(current, slide.step - 1); }
            else if (current > 0) { go(current - 1, Math.max(0, slides[current - 1].steps.length - 1)); }
        }

        function go(index, step) {
            settle();       // asked to move again part-way through: jump to the end of the last move

            var from = slides[current];
            var to = slides[index];
            if (index === current) {
                if (step !== from.step) { moveStep(from, step); }
                return;
            }

            var forward = index > current;
            var name = (forward ? to : from).transition;
            var motion = TRANSITIONS[name];
            var wipeCode = (forward ? to : from).code;
            var duration = name === 'wipe' ? wipeLength(wipeCode) : DURATION;

            current = index;
            showStep(to, step);
            from.section.inert = true;
            to.section.inert = false;
            to.section.classList.add('is_current');
            to.section.scrollTop = 0;
            // replaceState, so the back button leaves the page rather than walking back through the slides
            history.replaceState(history.state, '', to.section.id && index > 0 ? '#' + to.section.id : location.pathname + location.search);
            updateHud();

            from.section.classList.add('is_leaving');
            finishMove = function () {
                from.section.classList.remove('is_current', 'is_leaving');
                hud.wipe.classList.remove('is_running');
            };
            if (reducedMotion) { settle(); return; }

            var options = { duration: duration, easing: name === 'wipe' ? 'linear' : EASING, fill: 'both' };
            var lead = play(from.section, forward ? motion.out : reversed(motion.in), options);
            play(to.section, forward ? motion.in : reversed(motion.out), options);
            if (name === 'wipe') { playWipe(wipeCode, forward, duration); }
            enterContent(to.section, name === 'wipe' ? duration - WIPE_SWEEP * 0.7 : duration * 0.55);

            lead.onfinish = settle;
        }

        function moveStep(slide, step) {
            var forward = step > slide.step;
            var from = slide.steps[slide.step];
            var to = slide.steps[step];

            showStep(slide, step);
            slide.section.scrollTop = 0;
            updateHud();
            if (reducedMotion) { return; }

            from.classList.add('is_leaving');
            finishMove = function () { from.classList.remove('is_leaving'); };

            var options = { duration: STEP_DURATION, easing: EASING, fill: 'both' };
            var side = forward ? 1 : -1;
            var lead = play(from, [
                { transform: 'none', opacity: 1 },
                { transform: P + 'translateX(' + (-45 * side) + '%) rotateY(' + (30 * side) + 'deg) scale(0.85)', opacity: 0 }
            ], options);
            play(to, [
                { transform: P + 'translateX(' + (60 * side) + '%) rotateY(' + (-30 * side) + 'deg) scale(0.85)', opacity: 0 },
                { transform: 'none', opacity: 1 }
            ], options);
            lead.onfinish = settle;
        }

        function showStep(slide, step) {
            slide.step = step;
            slide.steps.forEach(function (node, i) {
                node.classList.toggle('is_current', i === step);
                node.inert = i !== step;
            });
            if (slide.pips) {
                Array.prototype.forEach.call(slide.pips.children, function (pip, i) {
                    pip.classList.toggle('is_done', i <= step);
                    if (i === step) { pip.setAttribute('aria-current', 'step'); } else { pip.removeAttribute('aria-current'); }
                });
            }
        }

        function play(node, frames, options) {
            var animation = node.animate(frames, options);
            running.push(animation);
            return animation;
        }

        // Ends whatever is playing, leaving everything where it was heading.
        function settle() {
            var finish = finishMove;
            finishMove = null;
            running.forEach(function (animation) { animation.onfinish = null; });
            running.forEach(function (animation) { animation.cancel(); });
            running = [];
            if (finish) { finish(); }
        }

        // The pieces of a slide arrive one after another. Not tracked in "running": they outlast the transition.
        function enterContent(section, delay) {
            if (reducedMotion) { return; }
            var pieces = section.querySelectorAll('h1, h2, .page_section > p, .deck_pips, .page_stats > li, ' +
                '.page_cards:not([data-steps]) > .page_card, .profile_skills > div, .page_section > ul:not(.page_stats) > li, [data-steps] > .is_current > *');
            Array.prototype.forEach.call(pieces, function (piece, i) {
                piece.animate(
                    [{ opacity: 0, transform: 'translateY(50px)' }, { opacity: 1, transform: 'none' }],
                    { duration: 650, delay: delay + i * 65, easing: EASING_IN, fill: 'backwards' }
                );
            });
        }

        function wipeLength(code) {
            return WIPE_SWEEP * 2 + WIPE_READ + code.length * (WIPE_TYPE + WIPE_READ_CHAR);
        }

        // Slanted panels sweep across the window, the front one carrying the slide's line of code.
        function playWipe(code, forward, duration) {
            hud.wipe.classList.add('is_running');
            hud.wipeCode.textContent = code;
            type(hud.wipeCode, code, WIPE_SWEEP, code.length * WIPE_TYPE);

            var side = forward ? 1 : -1;
            var sweep = WIPE_SWEEP / duration;      // as a share of the whole wipe
            Array.prototype.forEach.call(hud.wipe.children, function (panel, i) {
                var lag = i * sweep * 0.15;     // the later panels arrive later and leave sooner, so the first frames them
                play(panel, [
                    { transform: 'translateX(' + (125 * side) + '%)', offset: 0 },
                    { transform: 'translateX(' + (125 * side) + '%)', offset: lag, easing: 'cubic-bezier(0.3, 0, 0.1, 1)' },
                    { transform: 'none', offset: sweep * 0.7 + lag },
                    { transform: 'none', offset: 1 - sweep * 0.7 - lag, easing: 'cubic-bezier(0.8, 0, 0.6, 1)' },
                    { transform: 'translateX(' + (-125 * side) + '%)', offset: 1 - lag },
                    { transform: 'translateX(' + (-125 * side) + '%)', offset: 1 }
                ], { duration: duration, fill: 'both' });
            });
        }

        // Types a line by uncovering one (monospaced) character at a time.
        function type(node, text, delay, duration) {
            node.getAnimations().forEach(function (animation) { animation.cancel(); });
            if (reducedMotion || !text) { return; }
            node.animate([{ width: '0ch' }, { width: text.length + 'ch' }],
                { duration: duration, delay: delay, easing: 'steps(' + text.length + ')', fill: 'backwards' });
        }

        /* ---------- controls ---------- */

        function buildSteps(slide) {
            if (!slide.holder) { return; }
            slide.pips = element('div', 'deck_pips');
            Array.prototype.forEach.call(slide.holder.children, function (item, i) {
                var title = item.querySelector('h3');
                slide.pips.appendChild(button('deck_pip', title ? title.textContent : 'Step ' + (i + 1), function () {
                    go(current, i);
                }));
            });
            slide.holder.parentNode.insertBefore(slide.pips, slide.holder);
        }

        function buildHud() {
            var backdrop = element('div', 'deck_backdrop');
            backdrop.setAttribute('aria-hidden', 'true');
            backdrop.appendChild(element('span', ''));
            backdrop.appendChild(element('span', ''));
            document.body.appendChild(backdrop);

            var wipe = element('div', 'deck_wipe');
            wipe.setAttribute('aria-hidden', 'true');
            wipe.appendChild(element('div', 'deck_wipe_panel'));
            wipe.appendChild(element('div', 'deck_wipe_panel'));
            var front = element('div', 'deck_wipe_panel');
            var wipeCode = element('span', 'deck_code');
            front.appendChild(wipeCode);
            wipe.appendChild(front);
            document.body.appendChild(wipe);

            var bar = element('nav', 'deck_bar');
            bar.setAttribute('aria-label', 'Slide controls');
            var back = button('deck_button deck_previous', 'Previous', previous);
            var forward = button('deck_button deck_next', 'Next', next);
            var count = element('span', 'deck_count');
            count.setAttribute('aria-live', 'polite');
            var countLabel = element('span', 'deck_count_label');
            var countNumber = element('span', 'deck_count_number');
            count.appendChild(countLabel);
            count.appendChild(countNumber);
            var code = element('span', 'deck_code');
            code.setAttribute('aria-hidden', 'true');
            [back, forward, count, code].forEach(function (node) { bar.appendChild(node); });
            document.body.appendChild(bar);

            var rail = element('nav', 'deck_rail');
            rail.setAttribute('aria-label', 'Slides');
            slides.forEach(function (slide, i) {
                var tick = button('deck_tick', slide.label, function () { go(i, 0); });
                tick.appendChild(element('span', 'deck_tick_label', slide.label));
                rail.appendChild(tick);
            });
            document.body.appendChild(rail);

            return { backdrop: backdrop, wipe: wipe, wipeCode: wipeCode, back: back, forward: forward, countLabel: countLabel, countNumber: countNumber, code: code, rail: rail };
        }

        function updateHud() {
            var slide = slides[current];
            var last = slides.length - 1;

            hud.countLabel.textContent = slide.label + '  ';
            hud.countNumber.textContent = (current + 1) + ' / ' + slides.length;
            hud.back.disabled = current === 0 && slide.step === 0;
            hud.forward.disabled = current === last && slide.step >= slide.steps.length - 1;
            hud.backdrop.style.setProperty('--deck_progress', last ? current / last : 0);
            if (hud.code.textContent !== slide.code) {
                hud.code.textContent = slide.code;
                type(hud.code, slide.code, 200, 600);
            }
            Array.prototype.forEach.call(hud.rail.children, function (tick, i) {
                if (i === current) { tick.setAttribute('aria-current', 'true'); } else { tick.removeAttribute('aria-current'); }
            });
        }

        /* ---------- wheel, keys and touch ---------- */

        function canScroll(direction) {
            var section = slides[current].section;
            return direction > 0
                ? section.scrollTop + section.clientHeight < section.scrollHeight - 2
                : section.scrollTop > 2;
        }

        var lastWheel = 0;
        var lastSize = 0;
        var lastMove = 0;

        function onWheel(event) {
            if (!on || contentHidden() || event.ctrlKey || event.target.closest('header, nav[aria-label="Site"]')) { return; }

            var vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
            var delta = vertical ? event.deltaY : event.deltaX;
            var size = Math.abs(delta);
            var now = performance.now();
            if (!size) { return; }

            // One gesture moves one slide. A trackpad keeps sending ever smaller events after the fingers
            // lift, so only a pause, or a clear increase, counts as a new gesture. A wheel that keeps
            // turning moves on again once the last transition has had time to finish.
            var fresh = now - lastWheel > GESTURE_GAP || size > lastSize * 1.5 + 10 ||
                (size >= 100 && size === lastSize && now - lastMove > WHEEL_REPEAT);
            lastWheel = now;
            lastSize = size;

            if (vertical && !finishMove && canScroll(delta)) { lastMove = now; return; }     // the slide itself scrolls

            event.preventDefault();
            if (!fresh || finishMove) { return; }
            lastMove = now;
            if (delta > 0) { next(); } else { previous(); }
        }

        function onKey(event) {
            if (!on || contentHidden() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) { return; }
            if (event.target.closest('input, textarea, select, header, nav[aria-label="Site"]')) { return; }

            var key = event.key;
            if (key === ' ' && event.target.closest('a, button')) { return; }

            if (key === 'ArrowRight' || key === 'PageDown' || (key === ' ' && !event.shiftKey)) { next(); }
            else if (key === 'ArrowLeft' || key === 'PageUp' || key === ' ') { previous(); }
            else if (key === 'Home') { go(0, 0); }
            else if (key === 'End') { go(slides.length - 1, 0); }
            else if (key === 'ArrowDown' || key === 'ArrowUp') {
                var direction = key === 'ArrowDown' ? 1 : -1;
                if (canScroll(direction)) { slides[current].section.scrollBy({ top: direction * 120, behavior: reducedMotion ? 'auto' : 'smooth' }); }
                else if (direction > 0) { next(); } else { previous(); }
            }
            else { return; }
            event.preventDefault();
        }

        var touch = null;

        function onTouchStart(event) {
            touch = null;
            if (!on || contentHidden() || event.touches.length !== 1 || !event.target.closest('.page_section')) { return; }
            touch = { x: event.touches[0].clientX, y: event.touches[0].clientY, down: canScroll(1), up: canScroll(-1) };
        }

        function onTouchEnd(event) {
            if (!on || !touch) { return; }
            var dx = event.changedTouches[0].clientX - touch.x;
            var dy = event.changedTouches[0].clientY - touch.y;
            var sideways = Math.abs(dx) > Math.abs(dy);
            var distance = sideways ? dx : dy;
            // A slide that still had room to scroll when the finger went down was being read, not swiped
            var scrolled = !sideways && (dy < 0 ? touch.down : touch.up);
            touch = null;
            if (Math.abs(distance) < SWIPE || scrolled) { return; }
            if (distance < 0) { next(); } else { previous(); }
        }
    }
})();
