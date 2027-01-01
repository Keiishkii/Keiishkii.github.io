/* Bars Toggle.js  (markup: the last button in _includes/footer.html, styles: Bars Toggle.css)
 *
 * The button in the bottom right corner hides the title bar, navigation, view switch and footer, so that nothing is
 * in the way of a presentation. The same button brings them back, as does Esc, or / for the search.
 * Every page opens with them showing.
 *
 * While hidden, <html> has the class bars_hidden. A presentation's own controls (Deck.js) stay.
 */
(function () {
    'use strict';

    var BARS = '#title_banner_container, nav[aria-label="Site"], #viewing_mode_banner_container';

    var root = document.documentElement;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        var button = document.getElementById('bars_toggle');
        if (!button) { return; }

        button.addEventListener('click', function (event) {
            setHidden(!isHidden());
            // After a click with the mouse, Space should move the slides on rather than press the button again
            if (event.detail) { button.blur(); }
        });

        document.addEventListener('keydown', function (event) {
            if (!isHidden() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) { return; }
            if (document.querySelector('dialog[open]') || event.target.closest('input, textarea, select')) { return; }

            if (event.key === 'Escape') {
                event.preventDefault();         // the page's own Esc handling leaves it
                setHidden(false);
            } else if (event.key === '/') {
                setHidden(false);               // Search.js then moves to the search
            }
        });

        function isHidden() { return root.classList.contains('bars_hidden'); }

        function setHidden(hidden) {
            root.classList.toggle('bars_hidden', hidden);
            button.setAttribute('aria-pressed', hidden ? 'true' : 'false');
            button.title = hidden ? 'Show the menu and footer (Esc)' : 'Hide the menu and footer';
            Array.prototype.forEach.call(document.querySelectorAll(BARS), function (node) { node.inert = hidden; });
            // Slides have a different amount of room now: whatever measures them (Deck Panel.js, Riddle.js) does so again
            window.dispatchEvent(new Event('resize'));
        }
    }
})();
