/* Navigation Banner.js  (markup: _includes/navigation.html, menus: _data/navigation.yml, styles: Navigation Banner.css)
 *
 * The menus are already in the page (Jekyll writes them in, along with which tab and link belong to
 * the current page). This script only opens, places and closes them:
 *   - Clicking a tab opens its menu below it; clicking it again, clicking elsewhere, or Esc closes it.
 *   - Tabs report their menu as open or closed to screen readers (aria-expanded).
 *   - Opening from the keyboard (Enter / Space) moves focus to the menu's first entry.
 *   - Entries with children open and close their sub-menu, at any depth. Only one is open at a time beside its neighbours,
 *     so that the menu stays short, and a menu opens with the sub-menus around the current page already open.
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
                var opening = button.getAttribute('aria-expanded') !== 'true';
                Array.prototype.forEach.call(button.parentNode.children, function (other) {
                    if (other.classList.contains('has-children')) { expand(other, other === button && opening); }
                });
                place();
            });
        });

        document.addEventListener('click', function (event) {
            if (openTab && !dropdown.contains(event.target)) { close(); }
        });

        // Moving on with the keyboard, such as to the search, closes it too
        document.addEventListener('focusin', function (event) {
            if (openTab && !dropdown.contains(event.target) && !event.target.closest('.navigation_group')) { close(); }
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

            Array.prototype.forEach.call(menu.querySelectorAll('.has-children'), function (button) {
                expand(button, !!button.nextElementSibling.querySelector('[aria-current]'));
            });
            openTab = tab;
            place();

            dropdown.scrollTop = 0;
            dropdown.classList.add('open');
            tab.setAttribute('aria-expanded', 'true');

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

        function expand(button, isOpen) {
            button.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            button.nextElementSibling.classList.toggle('open', isOpen);
        }

        // Below the tab, level with the bottom of the navigation, and kept on screen
        function place() {
            var left = Math.min(openTab.getBoundingClientRect().left, window.innerWidth - dropdown.offsetWidth - 8);
            dropdown.style.left = Math.max(0, left) + 'px';
            dropdown.style.top = bar.getBoundingClientRect().bottom + 'px';
            setHeight();
        }

        // The closed menu slides up behind the navigation by its own height
        function setHeight() {
            document.documentElement.style.setProperty('--navigation_dropdown_height', dropdown.offsetHeight + 'px');
        }
    }
})();
