/* Lesson Questions.js  (styles: Lesson.css)
 *
 * Questions that show a short answer when clicked, and hide it when clicked again.
 *
 *   <ol class="lesson_numbers lesson_questions">
 *       <li><button type="button" aria-expanded="false">Question?</button><p>Answer</p></li>
 *   </ol>
 */
(function () {
    'use strict';

    document.addEventListener('click', function (event) {
        var button = event.target.closest('.lesson_questions button');
        if (button) { button.setAttribute('aria-expanded', button.getAttribute('aria-expanded') !== 'true'); }
    });
})();
