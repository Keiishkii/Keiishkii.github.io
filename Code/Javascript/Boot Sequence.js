/* Boot Sequence.js  (styles: Code Window.css and Boot Sequence.css)
 *
 * A page's code window "runs" line by line. Each line marked data-init="<group>" reveals the
 * sections tagged data-boot="<group>" and adds a matching item to the page navigation.
 * Any page can use it: everything it needs is in the markup (the profile used it until it became a slide deck).
 *
 * Markup it relies on:
 *   .page_stage > .page_code        the code window, with one span.code_line per line; it may be
 *                                 wrapped in a .page_code_block (with a .page_run_prompt above it)
 *   .page_code_controls             contains [data-boot-run] and [data-boot-skip] buttons; styled by
 *                                 the data-state set here (ready, running or done)
 *   #content_container              the content panel, hidden until the first group appears
 *   [data-boot="<group>"]           sections that belong to a group
 *   [data-boot-label="<text>"]      on the first section of a group: the navigation label
 *   [data-wire="<shape>"]           optional, on the same section: the shapes for its wireframe block,
 *                                 one of media, cards, timeline, tiles, list or text (the default)
 *
 * While the sequence runs, the code window shifts left at the first developer.Load...() line and an
 * abstract wireframe of the page (.page_wire, built here) is constructed beside it, one block of
 * placeholder shapes per group, headed by the group's label, which types itself in. Its blocks can be
 * clicked to jump to their section; for assistive technology it is hidden (aria-hidden, out of the tab
 * order), as the minimap or dot rail offer the same links. It is hidden on narrow windows.
 *
 * When the code window scrolls out of view, the wireframe slides off to the right and a small copy
 * of it (.page_minimap, also built here) slides in on the left as the page navigation: each block
 * links to its section and the section being read is highlighted. On windows too narrow for it,
 * the dot rail (.page_nav) is used instead.
 *
 * Each time a group is revealed, the bottom edge of the window flashes briefly, so something
 * happening below the fold is noticed. When the sequence has finished, a "More below" cue
 * appears at the bottom of the window until the visitor scrolls.
 *
 * The page content always stays in the HTML. This script only hides it visually,
 * and the intro is skipped automatically when:
 *   - the visitor prefers reduced motion
 *   - the URL has a #hash (a direct link to a section)
 *   - keyboard focus moves into the content, or the page is printed
 *
 * On pages with a Simple view (Viewing Mode Banner.js) the intro belongs to Complex: in Simple nothing is
 * hidden, and switching to Simple part-way through a run finishes it.
 */
(function () {
    'use strict';

    var CONFIG = {
        toastMs: 1900,          // how long a new navigation item shows "initialised"
        delays: { line: 150, brace: 90, blank: 50, comment: 100, init: 550 },
        splitMs: 650,           // time for the code window to shift left before the wireframe builds
        wireNewMs: 1400,        // how long a freshly built wireframe block stays highlighted
        // Abstract shapes for a group's wireframe block, chosen with data-wire="<shape>".
        wire: {
            media: '<span class="w_split"><span class="w_img"></span><span class="w_lines"><span></span><span></span><span class="w_short"></span></span></span>',
            cards: '<span class="w_grid"><span></span><span></span><span></span></span>',
            timeline: '<span class="w_time"><span></span><span></span><span></span></span>',
            tiles: '<span class="w_grid w_grid_small"><span></span><span></span><span></span><span></span></span>',
            list: '<span class="w_lines"><span></span><span class="w_short"></span><span></span><span class="w_short"></span></span>',
            text: '<span class="w_lines"><span></span><span class="w_short"></span></span>'
        }
    };

    var root = document.documentElement;
    root.classList.add('boot_js');

    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var gated = !(reducedMotion || location.hash.length > 1);

    function isSimple() { return root.getAttribute('data-view') === 'simple'; }

    // Set before the page paints, so hidden sections never flash on screen.
    if (gated && !isSimple()) {
        root.classList.add('boot_pending');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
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
        var wire = buildWire();
        watchDocking();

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
            if (!isPending()) { return; }
            skip();
            // the jump happened while the target was hidden, so go to it again now it is shown
            var target = document.getElementById(location.hash.slice(1));
            if (target) { target.scrollIntoView({ block: 'start' }); }
        });

        document.addEventListener('viewmodechange', onViewChange);

        if (gated) {
            setState('ready');
        } else {
            skip();
        }

        function onViewChange(event) {
            if (event.detail.mode === 'simple') {
                if (state === 'running') { skip(); }
                root.classList.remove('boot_pending');
            } else if (state === 'ready') {
                // Offer the intro at the top of the page; further down, don't hide what is being read.
                if (event.detail.atTop) {
                    root.classList.add('boot_pending');
                } else {
                    skip();
                }
            }
            updateCue();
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
                    if (!stage.classList.contains('is_split')) {
                        stage.classList.add('is_split');
                        await sleep(CONFIG.splitMs);
                        if (id !== runId) { return; }
                    }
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
            stage.classList.add('is_split');   // the wireframe shows too, also after Skip
            root.classList.remove('boot_pending');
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
            stage.classList.remove('is_split');
            wire.page.classList.remove('is_built');
            wire.mini.classList.remove('is_built');
            groups.list.forEach(function (group) {
                group.wire.classList.remove('is_built', 'is_new', 'is_active');
                group.mini.classList.remove('is_built', 'is_new', 'is_active');
                group.mini.removeAttribute('aria-current');
            });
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
            buildWireGroup(group, animate);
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

        /* ---------- wireframe of the page, built beside the code window ---------- */

        function buildWire() {
            var row = element('div', 'page_stage_row');
            var block = code.closest('.page_code_block') || code;
            block.parentNode.insertBefore(row, block);
            row.appendChild(block);

            // Large copy beside the code window: clickable, but hidden from assistive technology.
            var stageFrame = buildWireFrame(false);
            stageFrame.frame.setAttribute('aria-hidden', 'true');
            row.appendChild(stageFrame.frame);

            // Small copy docked on the left: the navigation.
            var miniFrame = buildWireFrame(true);
            var mini = element('nav', 'page_minimap');
            mini.setAttribute('aria-label', 'Page sections');
            mini.appendChild(miniFrame.frame);
            document.body.appendChild(mini);

            return { row: row, page: stageFrame.page, mini: mini };
        }

        function buildWireFrame(isMini) {
            var frame = element('div', 'page_wire' + (isMini ? ' page_wire_mini' : ''));

            var bar = element('div', 'page_wire_bar');
            bar.appendChild(element('span', ''));
            bar.appendChild(element('span', ''));
            bar.appendChild(element('span', ''));
            frame.appendChild(bar);

            var page = element('div', 'page_wire_page');
            page.appendChild(element('div', 'page_wire_title'));

            groups.list.forEach(function (group) {
                var block = element('a', 'page_wire_section');

                var label = element('span', 'w_label', group.label);
                label.style.setProperty('--n', group.label.length);
                block.appendChild(label);
                block.insertAdjacentHTML('beforeend', CONFIG.wire[group.target.getAttribute('data-wire')] || CONFIG.wire.text);

                Array.prototype.forEach.call(block.querySelectorAll('span'), function (piece, index) {
                    piece.style.setProperty('--i', index);
                });

                block.href = '#' + (group.target.id || '');
                block.addEventListener('click', function (event) {
                    event.preventDefault();
                    group.target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
                });

                if (isMini) {
                    group.mini = block;
                } else {
                    block.tabIndex = -1;
                    group.wire = block;
                }
                page.appendChild(block);
            });

            frame.appendChild(page);
            return { frame: frame, page: page };
        }

        function buildWireGroup(group, animate) {
            wire.page.classList.add('is_built');   // the title bar appears with the first block
            wire.mini.classList.add('is_built');   // the minimap only shows once it has something in it
            group.wire.classList.add('is_built');
            group.mini.classList.add('is_built');
            if (animate) {
                [group.wire, group.mini].forEach(function (block) {
                    block.classList.add('is_new');
                    setTimeout(function () { block.classList.remove('is_new'); }, CONFIG.wireNewMs);
                });
            }
        }

        // Docked: the code window is mostly scrolled out of view, so the wireframe hands over to the minimap.
        function watchDocking() {
            if (!('IntersectionObserver' in window)) { return; }
            new IntersectionObserver(function (entries) {
                var entry = entries[entries.length - 1];
                root.classList.toggle('wire_docked', !entry.isIntersecting || entry.intersectionRatio < 0.5);
            }, { threshold: [0, 0.25, 0.5, 0.75, 1] }).observe(wire.row);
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
                activateLastAtBottom();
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

        // The last sections can be too short to ever reach the band the scroll spy watches,
        // so at the very bottom of the page the last revealed group is the one being read.
        function activateLastAtBottom() {
            var atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
            if (!atBottom) { return; }
            for (var i = groups.list.length - 1; i >= 0; i--) {
                if (groups.list[i].revealed && groups.list[i].link) {
                    setActive(groups.list[i]);
                    return;
                }
            }
        }

        function setActive(activeGroup) {
            groups.list.forEach(function (group) {
                if (!group.link) { return; }
                var isActive = (group === activeGroup);
                [group.link, group.mini, group.wire].forEach(function (link) {
                    link.classList.toggle('is_active', isActive);
                    if (isActive) {
                        link.setAttribute('aria-current', 'true');
                    } else {
                        link.removeAttribute('aria-current');
                    }
                });
            });
        }
    }
})();