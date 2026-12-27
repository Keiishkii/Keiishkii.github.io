/* View Reveal.js  (styles: Viewing Modes.css)
 *
 * Animates content in as it is scrolled to, on pages with "view_modes: true". What moves depends on the mode:
 *   Simple:   each section fades in
 *   Complex:  tiles, cards, timeline entries and panels arrive one after another
 * Switching modes plays the new mode's entrance for whatever is on screen.
 *
 * This only adds .is_shown to things that have been reached (and --reveal_i, their place in the queue);
 * the hidden states and animations are in the stylesheet. Not used for visitors who prefer reduced motion.
 */
(function () {
    'use strict';

    // Keep these in step with the "Entrances" selectors in Viewing Modes.css
    var TARGETS = {
        simple: '.page_section',
        complex: '.page_stats > li, .page_cards:not(.page_scroll) > .page_card, .page_cards.page_scroll, ' +
                 '.page_timeline > li, .profile_skills > div'
    };

    var root = document.documentElement;
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (reducedMotion || !('IntersectionObserver' in window)) { return; }

    // Set before the page paints, so nothing shows and then disappears.
    root.classList.add('view_reveal');

    var observer = new IntersectionObserver(function (entries) {
        var place = 0;
        entries.forEach(function (entry) {
            if (!entry.isIntersecting) { return; }
            entry.target.style.setProperty('--reveal_i', place++);
            entry.target.classList.add('is_shown');
            observer.unobserve(entry.target);
        });
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
    document.addEventListener('viewmodechange', start);

    function start() {
        observer.disconnect();
        document.querySelectorAll('.is_shown').forEach(function (node) { node.classList.remove('is_shown'); });
        document.querySelectorAll(TARGETS[root.getAttribute('data-view')]).forEach(function (node) {
            observer.observe(node);
        });
    }
})();
