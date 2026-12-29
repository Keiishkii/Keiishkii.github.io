/* Content Toggle.js  (markup: the sigil in _includes/navigation.html, styles: Content Toggle.css)
 *
 * The sigil at the start of the navigation hides the page's content, leaving just the background, and brings
 * it back. The title bar, navigation and footer stay. Every page opens with its content showing.
 * For anyone who hid it by accident, these bring it back too, in the same place and without reloading:
 *   - clicking the background
 *   - choosing the page they are already on in the menu
 *   - Esc, or following a link to a section of the page
 *
 * While hidden, <html> has the class content_hidden. The content keeps its place: nothing is removed, and
 * it can't be scrolled, clicked or reached with Tab. Scripts with their own controls (Deck.js) check the class.
 */
(function () {
    'use strict';

    // Everything that belongs to the page's content, including what Deck.js adds
    var CONTENT = '#content_container_root, #viewing_mode_banner_container, ' +
        '.deck_bar, .deck_rail, .deck_progress, .deck_wipe, .deck_backdrop';

    var root = document.documentElement;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        var button = document.getElementById('content_toggle');
        if (!button) { return; }

        button.addEventListener('click', function () { setHidden(!isHidden()); });

        // An open menu closes first. preventDefault tells the page's own Esc handling (Page Cards.js) to leave it.
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && isHidden() && !document.querySelector('#dropdown.open')) {
                event.preventDefault();
                setHidden(false);
            }
        });
        // preventDefault stops the menu link reloading the page, and tells Page Cards.js to leave open cards alone
        document.addEventListener('click', function (event) {
            if (!isHidden() || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) { return; }

            var currentPage = event.target.closest('#dropdown a[aria-current="page"]');
            var background = !event.target.closest('header, nav, footer') && !document.querySelector('#dropdown.open');
            if (currentPage || background) {
                event.preventDefault();
                setHidden(false);
            }
        });

        window.addEventListener('hashchange', function () { setHidden(false); });

        // Smooth Scroll.js would otherwise still move the page
        window.addEventListener('wheel', function (event) {
            if (isHidden() && !event.target.closest('#dropdown, #search_panel')) { event.preventDefault(); }
        }, { passive: false, capture: true });

        function isHidden() { return root.classList.contains('content_hidden'); }

        function setHidden(hidden) {
            root.classList.toggle('content_hidden', hidden);
            button.setAttribute('aria-pressed', hidden ? 'true' : 'false');
            button.title = hidden ? 'Show the page' : 'Show only the background';
            Array.prototype.forEach.call(document.querySelectorAll(CONTENT), function (node) { node.inert = hidden; });
        }
    }
})();
