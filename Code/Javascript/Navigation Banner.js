/* Navigation Banner.js  (markup: _includes/navigation.html, menus: _data/navigation.yml, styles: Navigation Banner.css)
 *
 * The menus are already in the page (Jekyll writes them in, along with which tab and link belong to
 * the current page). This script only opens, places and closes them:
 *   - Clicking a tab opens its menu below it; clicking it again, clicking elsewhere, or Esc closes it.
 *   - Tabs report their menu as open or closed to screen readers (aria-expanded).
 *   - Opening from the keyboard (Enter / Space) moves focus to the menu's first entry.
 *   - Entries with children open and close their sub-menu.
 *   - Following a link in a menu closes it (needed for links to a section of the current page).
 */
(function () {
    'use strict';

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        var dropdown = document.getElementById('dropdown');
        var bar = document.querySelector('.navigation_banner_content_background');
        if (!dropdown || !bar) { return; }

        var openTab = null;

        Array.prototype.forEach.call(document.querySelectorAll('.navigation_group'), function (tab) {
            tab.addEventListener('click', function (event) {
                event.stopPropagation();
                if (openTab === tab) {
                    close();
                } else {
                    open(tab, event.detail === 0);
                }
            });
        });

        // Sub-menus
        Array.prototype.forEach.call(dropdown.querySelectorAll('.has-children'), function (button) {
            button.addEventListener('click', function (event) {
                event.stopPropagation();
                var submenu = button.nextElementSibling;
                var isOpen = submenu.classList.toggle('open');
                button.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                setHeight();
            });
        });

        document.addEventListener('click', function (event) {
            if (openTab && !dropdown.contains(event.target)) { close(); }
        });

        // A link to a section of the current page doesn't load a new page, so close the menu ourselves
        dropdown.addEventListener('click', function (event) {
            if (openTab && event.target.closest('a.dropdown_item')) { close(); }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && openTab) {
                var tab = openTab;
                close();
                tab.focus();
            }
        });

        function open(tab, focusFirst) {
            if (openTab) { openTab.setAttribute('aria-expanded', 'false'); }

            var menu = document.getElementById(tab.getAttribute('data-menu'));
            if (!menu) { return; }
            Array.prototype.forEach.call(dropdown.children, function (child) { child.hidden = (child !== menu); });

            // Below the tab, level with the bottom of the navigation, and kept on screen
            var tabRect = tab.getBoundingClientRect();
            var left = Math.min(tabRect.left, window.innerWidth - dropdown.offsetWidth - 8);
            dropdown.style.left = Math.max(0, left) + 'px';
            dropdown.style.top = bar.getBoundingClientRect().bottom + 'px';
            setHeight();

            dropdown.classList.add('open');
            tab.setAttribute('aria-expanded', 'true');
            openTab = tab;

            if (focusFirst) {
                var first = menu.querySelector('.dropdown_item');
                if (first) { first.focus(); }
            }
        }

        function close() {
            dropdown.classList.remove('open');
            if (openTab) { openTab.setAttribute('aria-expanded', 'false'); }
            openTab = null;
        }

        // The closed menu slides up behind the navigation by its own height
        function setHeight() {
            document.documentElement.style.setProperty('--navigation_dropdown_height', dropdown.scrollHeight + 'px');
        }
    }
})();
