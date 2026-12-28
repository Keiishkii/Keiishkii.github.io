/* Viewing Mode Banner.js  (markup: _includes/viewing-mode.html, styles: Viewing Mode Banner.css)
 *
 * The views of a page, such as Simple / Complex, or Slides / Exercise 1 on a lesson. For pages with "view_modes"
 * in their front matter.
 * The view lives in one place, <html data-view="simple">, "complex" or "exercise_1":
 *   - stylesheets read it, e.g. [data-view="simple"] (see Viewing Modes.css)
 *   - scripts read the same attribute, and listen for "viewmodechange" on the document:
 *       event.detail.mode    the new view
 *       event.detail.atTop   true if the visitor was at the top of the page when they switched
 *       event.detail.section the .page_section they were reading, or null at the top
 *
 * The layout writes the page's views in data-views, and starts it in the first. The visitor's own choice is
 * remembered and restored here, in the <head>, before the page is painted. Pages with different views remember
 * separately, so picking Slides on a lesson doesn't change how the profile opens.
 *
 * A link can ask for a view:
 *   /Lessons/VertexShaderGraphs?view=exercise_1         from anywhere. Not remembered as the visitor's choice
 *   <a href="?view=exercise_1#id" data-view-link="exercise_1">   within the page: switches without reloading
 */
(function () {
    'use strict';

    var DEFAULT_VIEWS = 'simple complex';
    var TOP_DISTANCE = 60;          // pixels scrolled that still count as "at the top"
    var READING_LINE = 160;         // pixels from the top of the window, just below the fixed banners

    var root = document.documentElement;
    if (!root.hasAttribute('data-view')) { return; }     // this page has only one view

    var list = root.getAttribute('data-views') || DEFAULT_VIEWS;
    var views = list.split(' ');
    var storageKey = 'viewing_mode' + (list === DEFAULT_VIEWS ? '' : ': ' + list);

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
        // Where the highlight in the switch goes
        root.style.setProperty('--view_index', views.indexOf(mode));
        root.style.setProperty('--view_count', views.length);
    }

    // Storage can be blocked by the browser's privacy settings; the switch still works without it.
    function load() {
        try { return localStorage.getItem(storageKey); } catch (error) { return null; }
    }

    function save(mode) {
        try { localStorage.setItem(storageKey, mode); } catch (error) { /* not remembered */ }
    }

    function init() {
        var options = document.querySelectorAll('[data-view-option]');
        updateOptions();

        document.addEventListener('click', function (event) {
            if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) { return; }

            var option = event.target.closest('[data-view-option]');
            if (option) { choose(option.getAttribute('data-view-option')); return; }

            var link = event.target.closest('a[data-view-link]');
            if (link && views.indexOf(link.getAttribute('data-view-link')) > -1) {
                event.preventDefault();
                choose(link.getAttribute('data-view-link'));
                goTo(link.hash);
            }
        });

        function choose(mode) {
            if (mode === root.getAttribute('data-view')) { return; }
            save(mode);
            change(mode);
        }

        function updateOptions() {
            Array.prototype.forEach.call(options, function (option) {
                option.setAttribute('aria-pressed', option.getAttribute('data-view-option') === root.getAttribute('data-view') ? 'true' : 'false');
            });
        }

        // The views have different heights, so the section being read is kept where it is on screen.
        function change(mode) {
            var atTop = window.scrollY < TOP_DISTANCE;
            var section = atTop ? null : sectionBeingRead();
            var before = section ? section.getBoundingClientRect().top : 0;

            root.classList.add('view_switching');   // the browser must not correct the scroll position as well
            setView(mode);
            updateOptions();
            forgetAddress();
            document.dispatchEvent(new CustomEvent('viewmodechange', { detail: { mode: mode, atTop: atTop, section: section } }));

            if (section && section.getClientRects().length) {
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

        function goTo(hash) {
            var target = hash && document.getElementById(hash.slice(1));
            if (target && target.getClientRects().length) { target.scrollIntoView({ behavior: 'instant', block: 'start' }); }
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
