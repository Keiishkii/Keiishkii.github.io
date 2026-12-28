/* Exercises.js  (styles: Lesson.css)
 *
 * Tick boxes for the steps of an exercise, remembered on this device so students can carry on where they left off.
 *
 *   <section id="..." class="page_section">
 *       <span data-exercise-count></span>              optional: "2 of 5 done"
 *       <ol class="exercise_steps"> <li><label><input type="checkbox"> <span>...</span></label></li> ... </ol>
 *   </section>
 *
 * Ticks are kept by position, so adding or moving steps later can shift a student's ticks.
 */
(function () {
    'use strict';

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

            var saved = load(key);
            boxes.forEach(function (box, i) { box.checked = saved.charAt(i) === '1'; });
            update();

            section.addEventListener('change', function () {
                save(key, boxes.map(function (box) { return box.checked ? '1' : '0'; }).join(''));
                update();
            });

            function update() {
                if (!count) { return; }
                var done = boxes.filter(function (box) { return box.checked; }).length;
                count.textContent = done === boxes.length ? 'All done' : done + ' of ' + boxes.length + ' done';
            }
        });
    }

    // Storage can be blocked by the browser's privacy settings; the boxes still work without it.
    function load(key) {
        try { return localStorage.getItem(key) || ''; } catch (error) { return ''; }
    }

    function save(key, value) {
        try { localStorage.setItem(key, value); } catch (error) { /* not remembered */ }
    }
})();
