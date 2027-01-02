/* Viewing Mode Banner.js  (markup: _includes/viewing-mode.html, styles: Viewing Mode Banner.css)
 *
 * The views of a page, such as Simple / Complex, or Slides / Exercise 1 on a lesson. For pages with "view_modes"
 * in their front matter.
 * The view lives in one place, <html data-view="simple">, "complex" or "exercise_1":
 *   - stylesheets read it, e.g. [data-view="simple"] (see Viewing Modes.css)
 *   - scripts read the same attribute, and listen for "viewmodechange" on the document:
 *       event.detail.mode    the new view
 *       event.detail.atTop   true if the visitor was at the top of the page when they switched
 *       event.detail.section the .page_section to go to, or that they were reading, or null at the top
 *       event.detail.faded   true if the page is about to fade in, so nothing else needs to make an entrance of it
 *
 * The page fades out, changes while it can't be seen, and fades back in: while it is out, <html> has the class
 * view_fading (see Viewing Modes.css). Visitors who prefer reduced motion get the new view straight away.
 *
 * The layout writes the page's views in data-views, and starts it in the first. What the visitor picked is restored
 * here, in the <head>, before the page is painted:
 *   - Simple / Complex is remembered while the visitor looks around the site in the same tab. Opening the site afresh
 *     always starts in the first
 *   - a page with its own views, such as a lesson, always opens in the first. Only refreshing it, or coming back to it
 *     with the browser's Back button, keeps the view, so nobody loses their place in an exercise
 *
 * A link can ask for a view:
 *   /Lessons/VertexShaderGraphs?view=exercise_1         from anywhere. Not remembered as the visitor's choice
 *   <a href="?view=exercise_1#id" data-view-link="exercise_1">   within the page: switches without reloading
 */
(function () {
    'use strict';

    var DEFAULT_VIEWS = 'complex simple';     // in the order of _data/view_modes.yml
    var TOP_DISTANCE = 60;          // pixels scrolled that still count as "at the top"
    var FADE_OUT = 200;             // ms: keep in step with .view_fading in Viewing Modes.css
    var READING_LINE = 160;         // pixels from the top of the window, just below the fixed banners

    var root = document.documentElement;
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!root.hasAttribute('data-view')) { return; }     // this page has only one view

    var list = root.getAttribute('data-views') || DEFAULT_VIEWS;
    var views = list.split(' ');
    var ownViews = list !== DEFAULT_VIEWS;
    var storageKey = 'viewing_mode' + (ownViews ? ': ' + location.pathname : '');

    var asked = new URLSearchParams(location.search).get('view');
    var saved = load();
    if (views.indexOf(asked) > -1) { setView(asked); }
    else { setView(views.indexOf(saved) > -1 ? saved : root.getAttribute('data-view')); }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function setView(mode) {
        root.setAttribute('data-view', mode);
        highlight(mode);
    }

    // Where the highlight in the switch goes
    function highlight(mode) {
        root.style.setProperty('--view_index', views.indexOf(mode));
        root.style.setProperty('--view_count', views.length);
    }

    // Storage can be blocked by the browser's privacy settings; the switch still works without it.
    // Only this tab remembers it, and a page with its own views forgets it when it is opened from a link.
    function load() {
        try {
            if (ownViews && !isReturning()) { sessionStorage.removeItem(storageKey); }
            return sessionStorage.getItem(storageKey);
        } catch (error) { return null; }
    }

    function save(mode) {
        try { sessionStorage.setItem(storageKey, mode); } catch (error) { /* not remembered */ }
    }

    // Refreshed, or reached with Back or Forward, rather than opened from a link
    function isReturning() {
        var entry = performance.getEntriesByType('navigation')[0];
        return !!entry && (entry.type === 'reload' || entry.type === 'back_forward');
    }

    function init() {
        var options = document.querySelectorAll('[data-view-option]');
        var pending = null;         // the view being faded to: { mode, hash }
        var timer = 0;
        updateOptions(root.getAttribute('data-view'));

        document.addEventListener('click', function (event) {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) { return; }

            var option = event.target.closest('[data-view-option]');
            if (option) { choose(option.getAttribute('data-view-option')); return; }

            var link = event.target.closest('a[data-view-link]');
            if (link && views.indexOf(link.getAttribute('data-view-link')) > -1) {
                event.preventDefault();
                choose(link.getAttribute('data-view-link'), link.hash);
            }
        });

        // The switch answers at once; the page follows when it has faded out
        function choose(mode, hash) {
            var now = root.getAttribute('data-view');
            if (mode === (pending ? pending.mode : now)) { return; }
            save(mode);
            highlight(mode);
            updateOptions(mode);

            if (mode === now) {         // changed their mind before it had gone: fade back in
                clearTimeout(timer);
                pending = null;
                root.classList.remove('view_fading');
                return;
            }
            if (reducedMotion) { change(mode, hash); return; }
            if (!pending) {
                root.classList.add('view_fading');
                timer = setTimeout(finish, FADE_OUT);
            }
            pending = { mode: mode, hash: hash };
        }

        function finish() {
            var next = pending;
            pending = null;
            change(next.mode, next.hash);
            // The new view is laid out once while it is still invisible, so that there is something to fade in from
            requestAnimationFrame(function () {
                requestAnimationFrame(function () {
                    if (!pending) { root.classList.remove('view_fading'); }
                });
            });
        }

        function updateOptions(mode) {
            Array.prototype.forEach.call(options, function (option) {
                option.setAttribute('aria-pressed', option.getAttribute('data-view-option') === mode ? 'true' : 'false');
            });
        }

        // The views have different heights, so the section being read is kept where it is on screen.
        // A link can name another section to go to instead.
        function change(mode, hash) {
            var target = hash ? document.getElementById(hash.slice(1)) : null;
            var atTop = !target && window.scrollY < TOP_DISTANCE;
            var section = target || (atTop ? null : sectionBeingRead());
            var before = section ? section.getBoundingClientRect().top : 0;

            root.classList.add('view_switching');   // the browser must not correct the scroll position as well
            setView(mode);
            forgetAddress();
            document.dispatchEvent(new CustomEvent('viewmodechange', { detail: { mode: mode, atTop: atTop, section: section, faded: !reducedMotion } }));

            if (target) {
                if (target.getClientRects().length) { target.scrollIntoView({ behavior: 'instant', block: 'start' }); }
            } else if (section && section.getClientRects().length) {
                window.scrollBy({ top: section.getBoundingClientRect().top - before, left: 0, behavior: 'instant' });
            } else if (section) {       // it isn't in this view: start at the top
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            }
            requestAnimationFrame(function () {
                requestAnimationFrame(function () { root.classList.remove('view_switching'); });
            });
        }

        // The address described the last view: drop the view it asked for, and the section if it isn't in this one
        function forgetAddress() {
            var search = new URLSearchParams(location.search);
            var target = location.hash && document.getElementById(location.hash.slice(1));
            var hash = target && target.getClientRects().length ? location.hash : '';
            search.delete('view');
            history.replaceState(history.state, '', location.pathname + (search.toString() ? '?' + search : '') + hash);
        }
    }

    function sectionBeingRead() {
        var sections = document.querySelectorAll('.page_section');
        for (var i = 0; i < sections.length; i++) {
            if (sections[i].getBoundingClientRect().bottom > READING_LINE) { return sections[i]; }
        }
        return null;
    }
})();
