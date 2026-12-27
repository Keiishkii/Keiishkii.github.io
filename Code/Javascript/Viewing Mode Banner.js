/* Viewing Mode Banner.js  (markup: _includes/viewing-mode.html, styles: Viewing Mode Banner.css)
 *
 * The Simple / Complex viewing mode, for pages with "view_modes: true" in their front matter.
 * The mode lives in one place, <html data-view="simple"> or <html data-view="complex">:
 *   - stylesheets read it with [data-view="simple"] or [data-view="complex"] (see Viewing Modes.css)
 *   - scripts read the same attribute, and listen for "viewmodechange" on the document:
 *       event.detail.mode    the new mode
 *       event.detail.atTop   true if the visitor was at the top of the page when they switched
 *       event.detail.section the .page_section they were reading, or null at the top
 *
 * The layout writes data-view="simple", so pages start in Simple. The visitor's own choice is remembered
 * and restored here, in the <head>, before the page is painted.
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'viewing_mode';
    var TOP_DISTANCE = 60;          // pixels scrolled that still count as "at the top"
    var READING_LINE = 160;         // pixels from the top of the window, just below the fixed banners

    var root = document.documentElement;
    if (!root.hasAttribute('data-view')) { return; }     // this page has only one view

    var saved = load();
    if (saved === 'simple' || saved === 'complex') { root.setAttribute('data-view', saved); }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    // Storage can be blocked by the browser's privacy settings; the switch still works without it.
    function load() {
        try { return localStorage.getItem(STORAGE_KEY); } catch (error) { return null; }
    }

    function save(mode) {
        try { localStorage.setItem(STORAGE_KEY, mode); } catch (error) { /* not remembered */ }
    }

    function init() {
        var toggle = document.getElementById('viewing_mode_toggle');
        if (!toggle) { return; }

        updateToggle();
        toggle.addEventListener('click', function () {
            var mode = root.getAttribute('data-view') === 'simple' ? 'complex' : 'simple';
            save(mode);
            change(mode);
        });

        function updateToggle() {
            toggle.setAttribute('aria-checked', root.getAttribute('data-view') === 'simple' ? 'true' : 'false');
        }

        // The two views have different heights, so the section being read is kept where it is on screen.
        function change(mode) {
            var atTop = window.scrollY < TOP_DISTANCE;
            var section = atTop ? null : sectionBeingRead();
            var before = section ? section.getBoundingClientRect().top : 0;

            root.classList.add('view_switching');   // the browser must not correct the scroll position as well
            root.setAttribute('data-view', mode);
            updateToggle();
            document.dispatchEvent(new CustomEvent('viewmodechange', { detail: { mode: mode, atTop: atTop, section: section } }));

            if (section) {
                window.scrollBy({ top: section.getBoundingClientRect().top - before, left: 0, behavior: 'instant' });
            }
            requestAnimationFrame(function () {
                requestAnimationFrame(function () { root.classList.remove('view_switching'); });
            });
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
