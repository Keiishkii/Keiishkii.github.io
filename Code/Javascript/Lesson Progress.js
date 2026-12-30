/* Lesson Progress.js  (AllLessons.html, styles: All Lessons.css)
 *
 * Marks the lessons that have every exercise finished, from the ticks that Exercises.js keeps on this device.
 *
 *   <li data-lesson="/Lessons/UVMapping" data-exercises="exercise_smart_uv:7 exercise_seams:8">
 *
 * data-exercises has the id of each section with steps to tick, and how many steps it has now, so a lesson that has
 * been given more steps since isn't finished any more. The page writes it by itself when the site is built.
 */
(function () {
    'use strict';

    // Runs each time the page is shown, as coming back to it with the Back button doesn't load it again
    window.addEventListener('pageshow', update);
    window.addEventListener('storage', update);         // a lesson that is open in another tab

    function update() {
        Array.prototype.forEach.call(document.querySelectorAll('[data-exercises]'), function (lesson) {
            var exercises = lesson.getAttribute('data-exercises').split(' ').filter(Boolean);
            var done = exercises.length > 0 && exercises.every(function (exercise) {
                var parts = exercise.split(':');
                return isDone('exercise: ' + lesson.getAttribute('data-lesson') + '#' + parts[0], Number(parts[1]));
            });

            var mark = lesson.querySelector('.lesson_done');
            if (done && !mark) {
                mark = document.createElement('p');
                mark.className = 'lesson_done';
                mark.textContent = 'Completed';
                lesson.appendChild(mark);
            } else if (!done && mark) {
                mark.remove();
            }
        });
    }

    // Storage can be blocked by the browser's privacy settings: then nothing is marked
    function isDone(key, count) {
        try {
            var steps = JSON.parse(localStorage.getItem(key));
            return Array.isArray(steps) && steps.length === count && steps.every(function (step) { return step.done === true; });
        } catch (error) { return false; }
    }
})();
