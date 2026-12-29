/* Search.js  (markup: _includes/navigation.html, index: /search.json, styles: Search.css)
 *
 * The search at the end of the navigation. It looks through every page, and every section and slide in them, and links
 * straight to the place. The index is written by Jekyll when the site is built, and only fetched once the search is used.
 *
 *   - Every word typed has to be found, at the start of a word: "ver gra" finds Vertex Shader Graphs.
 *   - Titles count for more than other text, and no page can take over the list.
 *   - Up and Down choose a result, Enter opens it (the first, if none is chosen), Esc closes. "/" goes to the search.
 */
(function () {
    'use strict';

    var INDEX = '/search.json';
    var SHORTEST = 2;           // letters before it starts looking
    var MOST = 10;              // results shown
    var MOST_PER_PAGE = 3;
    var BEFORE = 40;            // letters of text shown before the first match, and in all
    var EXCERPT = 130;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        var form = document.getElementById('navigation_search');
        var input = document.getElementById('navigation_search_input');
        var panel = document.getElementById('search_panel');
        var list = document.getElementById('search_results');
        var message = document.getElementById('search_message');
        var bar = document.querySelector('.navigation_banner_content_background');
        if (!form || !input || !panel || !bar) { return; }

        var index = null;       // the entries to look through, once loaded
        var loading = false;
        var failed = false;
        var chosen = -1;

        input.addEventListener('focus', function () { load(); update(); });
        input.addEventListener('input', update);
        form.addEventListener('submit', function (event) {
            event.preventDefault();
            var link = list.children[Math.max(0, chosen)];
            if (link && !panel.hidden) { link.click(); }
        });

        // Kept from the rest of the page, where Esc and the arrow keys do other things
        input.addEventListener('keydown', function (event) {
            event.stopPropagation();
            if (event.isComposing) { return; }
            if (event.key === 'Escape') {
                event.preventDefault();
                if (panel.hidden) { input.value = ''; input.blur(); } else { close(); }
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                if (panel.hidden) { update(); }
                var count = list.children.length;
                if (count) { choose(event.key === 'ArrowDown' ? (chosen + 1) % count : (chosen <= 0 ? count : chosen) - 1); }
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) { return; }
            if (event.target.closest('input, textarea, select, dialog')) { return; }
            event.preventDefault();
            input.focus();
            input.select();
        });

        // Anywhere else on the page closes it. Pressing on a result must not take the focus first
        document.addEventListener('pointerdown', function (event) {
            if (!panel.contains(event.target) && !form.contains(event.target)) { close(); }
        }, true);
        panel.addEventListener('mousedown', function (event) { event.preventDefault(); });
        input.addEventListener('blur', close);
        panel.addEventListener('wheel', function (event) { event.stopPropagation(); }, { passive: true });
        list.addEventListener('click', function (event) {
            if (event.target.closest('a')) { close(); input.blur(); }
        });
        window.addEventListener('resize', place);

        /* ---------- the index ---------- */

        function load() {
            if (index || loading) { return; }
            loading = true;
            failed = false;
            fetch(INDEX).then(function (response) {
                if (!response.ok) { throw new Error(response.status); }
                return response.json();
            }).then(function (pages) {
                index = entries(pages);
            }).catch(function () {
                failed = true;
            }).then(function () {
                loading = false;
                if (document.activeElement === input) { update(); }
            });
        }

        /* ---------- showing results ---------- */

        function update() {
            var typed = plain(input.value).split(/\s+/).filter(Boolean);
            var words = typed.map(function (word) {
                return word.length > 4 ? word.replace(/[es]$/, '') : word;      // "textures" finds texture, "rasterise" rasterisation
            });
            chosen = -1;
            input.removeAttribute('aria-activedescendant');
            list.textContent = '';
            if (words.join('').length < SHORTEST) { close(); return; }

            if (!index) {
                message.textContent = failed ? 'The search could not be loaded' : 'Searching…';
            } else {
                var found = find(index, words);
                found.forEach(function (entry, i) { list.appendChild(result(entry, words, typed, i)); });
                message.textContent = found.length ? '' : 'Nothing found for “' + input.value.trim() + '”';
            }
            panel.hidden = false;
            panel.scrollTop = 0;
            input.setAttribute('aria-expanded', 'true');
            place();
        }

        function close() {
            panel.hidden = true;
            chosen = -1;
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
        }

        // Below the search, level with the bottom of the navigation, and kept on screen
        function place() {
            if (panel.hidden) { return; }
            var left = Math.min(form.getBoundingClientRect().left, document.documentElement.clientWidth - panel.offsetWidth - 8);
            panel.style.left = Math.max(0, left) + 'px';
            panel.style.top = bar.getBoundingClientRect().bottom + 'px';
        }

        function choose(i) {
            chosen = i;
            Array.prototype.forEach.call(list.children, function (link, at) { link.setAttribute('aria-selected', at === i); });
            input.setAttribute('aria-activedescendant', list.children[i].id);
            list.children[i].scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }
    }

    // One entry for each page, and one for each of its sections
    function entries(pages) {
        var all = [];
        pages.forEach(function (page) {
            var title = decode(page.title);
            all.push(entry(page.url, title, '', decode(page.description || ''), page.url, ''));
            page.sections.forEach(function (section) {
                var view = page.views.filter(function (one) { return one.key === section.view; })[0];
                var heading = decode(section.title) || title;
                var text = decode(section.text);
                if (text.indexOf(heading) === 0) { text = text.slice(heading.length).trim(); }
                all.push(entry(page.url, heading, title + (view ? '  ›  ' + view.label : ''), text,
                    page.url + (view ? '?view=' + view.key : '') + '#' + section.id, title));
            });
        });
        return all;
    }

    function entry(page, title, place, text, url, pageTitle) {
        return { page: page, title: title, place: place, text: text, url: url,
            plainTitle: plain(title), plainText: plain(text), plainPage: plain(pageTitle) };
    }

    // The index has the HTML codes for characters such as &amp; and, where a tag was taken out, a space too many
    function decode(html) {
        var text = new DOMParser().parseFromString(html.replace(/\{%.*?%\}/g, ' ').replace(/</g, '&lt;'), 'text/html').body.textContent;
        return text.replace(/\s+/g, ' ').replace(/ ([,.;:!?)])/g, '$1').trim();
    }

    // For comparing: lower case, simple dashes and quotes, and one spelling of -ise and -ize. Never changes the length
    function plain(text) {
        return text.toLowerCase().replace(/[\u2010-\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/iz(?=e|a|i)/g, 'is');
    }

    // Where a word begins with these letters, or -1
    function at(text, word) {
        for (var i = text.indexOf(word); i > -1; i = text.indexOf(word, i + 1)) {
            if (i === 0 || !/[a-z0-9]/.test(text[i - 1])) { return i; }
        }
        return -1;
    }

    function find(all, words) {
        var phrase = words.join(' ');
        var perPage = {};
        return all.map(function (entry, order) {
            return { entry: entry, order: order, score: score(entry, words, phrase) };
        }).filter(function (hit) { return hit.score; }).sort(function (a, b) {
            return b.score - a.score || a.order - b.order;
        }).filter(function (hit) {
            perPage[hit.entry.page] = (perPage[hit.entry.page] || 0) + 1;
            return perPage[hit.entry.page] <= MOST_PER_PAGE;
        }).slice(0, MOST).map(function (hit) { return hit.entry; });
    }

    function score(entry, words, phrase) {
        var isPage = !entry.place;
        var total = 0;
        var own = false;        // the page's title alone would bring up every one of its sections
        for (var i = 0; i < words.length; i++) {
            var inTitle = at(entry.plainTitle, words[i]) > -1;
            var inText = at(entry.plainText, words[i]) > -1;
            var inPage = at(entry.plainPage, words[i]) > -1;
            if (!inTitle && !inText && !inPage) { return 0; }
            own = own || inTitle || inText;
            total += (inTitle ? (isPage ? 12 : 8) : 0) + (inText ? (isPage ? 3 : 1) : 0) + (inPage ? 1 : 0);
        }
        if (at(entry.plainTitle, phrase) > -1) { total += 6; }
        else if (words.length > 1 && at(entry.plainText, phrase) > -1) { total += 4; }
        return own ? total : 0;
    }

    function result(entry, words, typed, i) {
        var marked = words.concat(typed);       // the whole of what was typed, where it is there
        var link = document.createElement('a');
        link.id = 'search_result_' + i;
        link.className = 'search_result';
        link.href = entry.url;
        link.tabIndex = -1;
        link.setAttribute('role', 'option');
        link.setAttribute('aria-selected', 'false');

        if (entry.place) { link.appendChild(line('search_place', entry.place)); }
        link.appendChild(line('search_title', entry.title, marked));
        var text = excerpt(entry, words);
        if (text) { link.appendChild(line('search_text', text, marked)); }
        return link;
    }

    // The part of the text around the first match
    function excerpt(entry, words) {
        var first = words.map(function (word) { return at(entry.plainText, word); }).filter(function (i) { return i > -1; });
        var start = first.length ? Math.max(0, Math.min.apply(null, first) - BEFORE) : 0;
        if (start) { start = entry.text.indexOf(' ', start) + 1; }
        var end = start + EXCERPT;
        if (end < entry.text.length) { end = Math.max(entry.text.lastIndexOf(' ', end), start + 1); }
        return (start ? '… ' : '') + entry.text.slice(start, end) + (end < entry.text.length ? ' …' : '');
    }

    // A line of a result, with the words that were typed marked. Always added as text, never as HTML
    function line(className, text, words) {
        var node = document.createElement('span');
        node.className = className;
        var same = plain(text);
        var from = 0;
        while (words) {
            var next = null;
            words.forEach(function (word) {
                var i = at(same.slice(from), word);
                if (i > -1 && from && i === 0) { i = /[a-z0-9]/.test(same[from - 1]) ? -1 : 0; }
                if (i > -1 && (!next || i < next.i || (i === next.i && word.length > next.length))) { next = { i: i, length: word.length }; }
            });
            if (!next) { break; }
            node.appendChild(document.createTextNode(text.slice(from, from + next.i)));
            var mark = document.createElement('mark');
            mark.textContent = text.slice(from + next.i, from + next.i + next.length);
            node.appendChild(mark);
            from += next.i + next.length;
        }
        node.appendChild(document.createTextNode(text.slice(from)));
        return node;
    }
})();
