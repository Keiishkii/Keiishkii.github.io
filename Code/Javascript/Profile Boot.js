/* Profile Boot.js
 *
 * The code window on the profile page "runs" line by line. Each line marked
 * data-init="<group>" reveals the sections tagged data-boot="<group>" and adds
 * a matching item to the side navigation.
 *
 * Markup it relies on (see MyProfile.html):
 *   .page_stage > .page_code        the code window, with one span.code_line per line
 *   .page_code_controls             contains [data-boot-run] and [data-boot-skip] buttons, and a
 *                                 .page_run_hint; styled by the data-state set here
 *   #content_container              the content panel, hidden until the first group appears
 *   [data-boot="<group>"]           sections that belong to a group
 *   [data-boot-label="<text>"]      on the first section of a group: the navigation label
 *
 * Each time a group is revealed, the bottom edge of the window flashes briefly, so something
 * happening below the fold is noticed. When the sequence has finished, a "More below" cue
 * appears at the bottom of the window until the visitor scrolls.
 *
 * The page content always stays in the HTML. This script only hides it visually,
 * and the intro is skipped automatically when:
 *   - the visitor prefers reduced motion
 *   - the URL has a #hash (a direct link to a section)
 *   - the intro has already played in this browser session
 *   - keyboard focus moves into the content, or the page is printed
 */
(function () {
    'use strict';

    var CONFIG = {
        storageKey: 'profileBootSeen',
        toastMs: 1900,          // how long a new navigation item shows "initialised"
        delays: { line: 150, brace: 90, blank: 50, comment: 100, init: 550 }
    };

    var root = document.documentElement;
    root.classList.add('boot_js');

    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var gated = !(reducedMotion || location.hash.length > 1 || wasSeen());

    // Set before the page paints, so hidden sections never flash on screen.
    if (gated) {
        root.classList.add('boot_pending');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function wasSeen() {
        try { return sessionStorage.getItem(CONFIG.storageKey) === '1'; } catch (e) { return false; }
    }

    function markSeen() {
        try { sessionStorage.setItem(CONFIG.storageKey, '1'); } catch (e) { /* storage unavailable */ }
    }

    function sleep(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    function element(tag, className, text) {
        var node = document.createElement(tag);
        node.className = className;
        if (text) { node.textContent = text; }
        return node;
    }

    function init() {
        var stage = document.querySelector('.page_stage');
        var panel = document.getElementById('content_container');
        var code = stage ? stage.querySelector('.page_code') : null;
        var controls = stage ? stage.querySelector('.page_code_controls') : null;

        if (!stage || !panel || !code || !controls) {
            root.classList.remove('boot_pending');
            return;
        }

        var lines = Array.prototype.slice.call(code.querySelectorAll('.code_line'));
        var runButton = controls.querySelector('[data-boot-run]');
        var skipButton = controls.querySelector('[data-boot-skip]');
        var runText = runButton.querySelector('.page_run_text');

        var groups = buildGroups();
        var navList = buildNav();
        var spy = createScrollSpy();
        var cue = buildCue();

        var state = 'ready';     // 'ready' | 'running' | 'done'
        var runId = 0;           // changes whenever a run is cancelled

        /* ---------- setup ---------- */

        runButton.addEventListener('click', run);
        window.addEventListener('scroll', onScroll, { passive: true });
        skipButton.addEventListener('click', skip);

        // Moving keyboard focus into hidden content, or following a link to it, skips the intro.
        document.addEventListener('focusin', function (event) {
            if (isPending() && panel.contains(event.target)) { skip(); }
        });
        window.addEventListener('hashchange', function () {
            if (isPending()) { skip(); }
        });

        if (gated) {
            setState('ready');
        } else {
            revealEverything(false);
            lines.forEach(function (line) { line.classList.add('is_done'); });
            setState('done');
        }

        /* ---------- sequence ---------- */

        function isPending() {
            return root.classList.contains('boot_pending');
        }

        function setState(next) {
            state = next;
            controls.setAttribute('data-state', next);
            runButton.disabled = (next === 'running');
            runText.textContent = next === 'ready' ? 'Run' : (next === 'running' ? 'Running' : 'Replay');
            updateCue();
        }

        function run() {
            if (state === 'running') { return; }
            if (state === 'done') { reset(); }

            root.classList.add('boot_pending');
            setState('running');
            execute(++runId);
        }

        async function execute(id) {
            for (var i = 0; i < lines.length; i++) {
                var line = lines[i];
                line.classList.add('is_current');

                await sleep(delayFor(line));
                if (id !== runId) { return; }

                var groupId = line.getAttribute('data-init');
                if (groupId && groups.map[groupId]) {
                    revealGroup(groups.map[groupId], true);
                    await sleep(CONFIG.delays.init);
                    if (id !== runId) { return; }
                }

                line.classList.remove('is_current');
                line.classList.add('is_done');
            }
            finish();
        }

        function delayFor(line) {
            var text = line.textContent.trim();
            if (text === '') { return CONFIG.delays.blank; }
            if (text.indexOf('//') === 0) { return CONFIG.delays.comment; }
            if (/^[{};,]+$/.test(text)) { return CONFIG.delays.brace; }
            return CONFIG.delays.line;
        }

        function skip() {
            runId++;   // cancels a run that is in progress
            lines.forEach(function (line) {
                line.classList.remove('is_current');
                line.classList.add('is_done');
            });
            finish();
        }

        function finish() {
            revealEverything(false);   // safety net: nothing may stay hidden
            root.classList.remove('boot_pending');
            markSeen();
            setState('done');
        }

        function reset() {
            root.classList.add('boot_pending');
            panel.classList.remove('boot_revealed', 'boot_animate');
            if (spy) { spy.disconnect(); }

            groups.list.forEach(function (group) {
                group.revealed = false;
                group.link = null;
                group.sections.forEach(function (section) {
                    section.classList.remove('boot_revealed', 'boot_animate');
                });
            });

            while (navList.firstChild) { navList.removeChild(navList.firstChild); }
            lines.forEach(function (line) { line.classList.remove('is_done', 'is_current'); });
        }

        /* ---------- revealing ---------- */

        function revealGroup(group, animate) {
            if (group.revealed) { return; }
            group.revealed = true;

            if (!panel.classList.contains('boot_revealed')) {
                panel.classList.add('boot_revealed');
                if (animate) { panel.classList.add('boot_animate'); }
            }

            group.sections.forEach(function (section) {
                section.classList.add('boot_revealed');
                if (animate) { section.classList.add('boot_animate'); }
                if (spy) { spy.observe(section); }
            });

            addNavItem(group, animate);
            if (animate) { flashBottom(); }
        }

        // A brief glow along the bottom of the window: something has appeared below.
        var flash = null;

        function flashBottom() {
            if (reducedMotion) { return; }

            if (!flash) {
                flash = element('div', 'page_scroll_flash');
                flash.setAttribute('aria-hidden', 'true');
                document.body.appendChild(flash);
            }

            flash.classList.remove('is_flashing');
            void flash.offsetWidth;   // restart the animation if one is still fading
            flash.classList.add('is_flashing');
        }

        function revealEverything(animate) {
            panel.classList.add('boot_revealed');
            groups.list.forEach(function (group) { revealGroup(group, animate); });
        }

        /* ---------- groups and navigation ---------- */

        function buildGroups() {
            var map = {};
            var list = [];
            Array.prototype.forEach.call(document.querySelectorAll('[data-boot]'), function (section) {
                var id = section.getAttribute('data-boot');
                if (!map[id]) {
                    map[id] = {
                        id: id,
                        label: section.getAttribute('data-boot-label') || id,
                        target: section,
                        sections: [],
                        revealed: false,
                        link: null
                    };
                    list.push(map[id]);
                }
                map[id].sections.push(section);
            });
            return { map: map, list: list };
        }

        function buildNav() {
            var nav = element('nav', 'page_nav');
            nav.setAttribute('aria-label', 'Page sections');
            var list = document.createElement('ol');
            nav.appendChild(list);
            document.body.appendChild(nav);
            return list;
        }

        function addNavItem(group, announce) {
            if (group.link) { return; }

            var item = document.createElement('li');
            var link = element('a', 'page_nav_link');
            link.href = '#' + (group.target.id || '');

            link.appendChild(element('span', 'page_nav_dot'));
            link.appendChild(element('span', 'page_nav_label', group.label));
            link.appendChild(element('span', 'page_nav_status', 'initialised'));

            link.addEventListener('click', function (event) {
                event.preventDefault();
                group.target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
            });

            item.appendChild(link);
            navList.appendChild(item);
            group.link = link;

            if (announce) {
                link.classList.add('is_new');
                setTimeout(function () { link.classList.remove('is_new'); }, CONFIG.toastMs);
            }
        }

        /* ---------- "More below" cue ---------- */

        function buildCue() {
            var wrapper = element('div', 'page_scroll_cue');
            var link = element('a', 'page_scroll_cue_link');
            link.href = '#content_container';
            link.setAttribute('aria-label', 'Scroll down to the content');
            link.appendChild(element('span', 'page_scroll_cue_text', 'More below'));
            link.appendChild(element('span', 'page_scroll_cue_arrow'));

            link.addEventListener('click', function (event) {
                event.preventDefault();
                panel.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
            });

            wrapper.appendChild(link);
            document.body.appendChild(wrapper);
            return wrapper;
        }

        // Shown once the sequence is finished, and only while the visitor is still near the top.
        function updateCue() {
            cue.classList.toggle('is_visible', state === 'done' && window.scrollY < 60);
        }

        var cueFrame = null;
        function onScroll() {
            if (cueFrame) { return; }
            cueFrame = requestAnimationFrame(function () {
                cueFrame = null;
                updateCue();
            });
        }

        /* ---------- highlight the item for the section being read ---------- */

        function createScrollSpy() {
            if (!('IntersectionObserver' in window)) { return null; }
            return new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (!entry.isIntersecting) { return; }
                    var group = groups.map[entry.target.getAttribute('data-boot')];
                    if (group && group.revealed && group.link) { setActive(group); }
                });
            }, { rootMargin: '-30% 0px -60% 0px' });
        }

        function setActive(activeGroup) {
            groups.list.forEach(function (group) {
                if (!group.link) { return; }
                var isActive = (group === activeGroup);
                group.link.classList.toggle('is_active', isActive);
                if (isActive) {
                    group.link.setAttribute('aria-current', 'true');
                } else {
                    group.link.removeAttribute('aria-current');
                }
            });
        }
    }
})();