/* Exercises.js  (styles: Lesson.css)
 *
 * Tick boxes for the steps of an exercise, remembered on this device so students can carry on where they left off.
 *
 *   <section id="..." class="page_section">
 *       <span data-exercise-count></span>              optional: "2 of 5 done"
 *       <ol class="exercise_steps"> <li><label><input type="checkbox"> <span>...</span></label></li> ... </ol>
 *   </section>
 *
 * Ticks are kept with the words of their step, not its number, so steps can be added, moved, removed or reworded while
 * students are part way through:
 *   - A step with the same words keeps its tick, wherever it has moved to.
 *   - A reworded step keeps its tick if it is still mostly the same (ALIKE). Otherwise it counts as a new step.
 *   - New steps start without a tick.
 * They belong to the page's address and the section's id, so changing either of those starts the exercise again.
 *
 * When every step of a view, such as Exercise 1, is done, its button in the view bar gets a tick (Viewing Mode Banner.css).
 */
(function () {
    'use strict';

    var ALIKE = 0.6;        // how much of its wording a changed step has to share with the old one, from 0 to 1

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        Array.prototype.forEach.call(document.querySelectorAll('.page_section:has(.exercise_steps)'), function (section) {
            var boxes = Array.prototype.slice.call(section.querySelectorAll('.exercise_steps input[type="checkbox"]'));
            var count = section.querySelector('[data-exercise-count]');
            var key = 'exercise: ' + location.pathname + '#' + section.id;

            var steps = boxes.map(function (box) { return words(box.closest('label')); });

            var saved = load(key);
            if (saved) {
                restore(saved);
                store();        // with the steps as they are now, ready for the next change
            }
            update();

            section.addEventListener('change', function () {
                store();
                update();
            });

            function store() {
                save(key, JSON.stringify(boxes.map(function (box, i) { return { step: steps[i], done: box.checked }; })));
            }

            function restore(saved) {
                // Ticks from before steps were saved with their words: only their order is known
                if (/^[01]+$/.test(saved)) {
                    boxes.forEach(function (box, i) { box.checked = saved.charAt(i) === '1'; });
                    return;
                }

                var old;
                try { old = JSON.parse(saved); } catch (error) { return; }
                if (!Array.isArray(old)) { return; }

                // Every pairing of an old step with one on the page, most alike first. Each is only used once
                var pairs = [];
                old.forEach(function (before, from) {
                    steps.forEach(function (step, to) {
                        var score = alike(String(before.step), step);
                        if (score >= ALIKE) { pairs.push({ from: from, to: to, score: score, moved: Math.abs(from - to) }); }
                    });
                });
                pairs.sort(function (a, b) { return b.score - a.score || a.moved - b.moved; });
                var usedOld = {}, usedNew = {};
                pairs.forEach(function (pair) {
                    if (usedOld[pair.from] || usedNew[pair.to]) { return; }
                    usedOld[pair.from] = usedNew[pair.to] = true;
                    boxes[pair.to].checked = old[pair.from].done === true;
                });
            }

            function update() {
                markView(section);
                if (!count) { return; }
                var done = boxes.filter(function (box) { return box.checked; }).length;
                count.textContent = done === boxes.length ? 'All done' : done + ' of ' + boxes.length + ' done';
            }
        });
    }

    // Ticks the button of the view that a section is in, e.g. "exercise_1_only", if all the steps in that view are done
    function markView(section) {
        var only = /(?:^|\s)(\S+)_only(?:\s|$)/.exec(section.className);
        var button = only && document.querySelector('[data-view-option="' + only[1] + '"]');
        if (!button) { return; }

        var done = !document.querySelector('.' + only[1] + '_only .exercise_steps input[type="checkbox"]:not(:checked)');
        var tick = button.querySelector('.viewing_mode_tick');
        if (done && !tick) {
            tick = document.createElement('span');
            tick.className = 'viewing_mode_tick';
            tick.setAttribute('role', 'img');
            tick.setAttribute('aria-label', 'completed');
            button.appendChild(tick);
        } else if (!done && tick) {
            tick.remove();
        }
    }

    function words(element) { return element.textContent.toLowerCase().replace(/\s+/g, ' ').trim(); }

    // How much of their wording two steps share: 1 is the same, and 0 has nothing in common
    function alike(a, b) {
        if (a === b) { return 1; }
        var left = a.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
        var right = b.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
        var total = left.length + right.length;
        var shared = left.filter(function (word) {
            var at = right.indexOf(word);
            if (at < 0) { return false; }
            right.splice(at, 1);
            return true;
        }).length;
        return total ? 0.99 * 2 * shared / total : 0;
    }

    // Storage can be blocked by the browser's privacy settings; the boxes still work without it.
    function load(key) {
        try { return localStorage.getItem(key) || ''; } catch (error) { return ''; }
    }

    function save(key, value) {
        try { localStorage.setItem(key, value); } catch (error) { /* not remembered */ }
    }
})();
