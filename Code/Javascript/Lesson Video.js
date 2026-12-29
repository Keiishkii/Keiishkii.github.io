/* Lesson Video.js  (styles: Lesson.css)
 *
 * The short, silent, looping clips on the lessons' slides. Each only loads and plays while its slide, or step of a
 * slide, is on show.
 *
 *   <video data-loop muted loop playsinline preload="none" poster="..." src="..." aria-label="..."></video>
 *
 * Visitors who prefer reduced motion get the still picture, with controls to play it.
 */
(function () {
    'use strict';

    var root = document.documentElement;
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        var videos = Array.prototype.slice.call(document.querySelectorAll('video[data-loop]'));
        if (!videos.length) { return; }
        if (reducedMotion) {
            videos.forEach(function (video) { video.controls = true; });
        }

        // Deck.js marks the slide and step on show with classes, and the sigil hides the page with one
        var observer = new MutationObserver(update);
        var options = { attributes: true, attributeFilter: ['class', 'data-view'] };
        observer.observe(root, options);
        observer.observe(document.getElementById('content_container'), Object.assign({ subtree: true }, options));
        update();

        function update() {
            videos.forEach(function (video) {
                var shown = !root.classList.contains('content_hidden') && video.getClientRects().length > 0 &&
                    getComputedStyle(video).visibility === 'visible';
                if (!shown) {
                    if (!video.paused) { video.pause(); }
                } else if (!reducedMotion && video.paused) {
                    // The browser can refuse, e.g. to save power: the still picture stays
                    var playing = video.play();
                    if (playing) { playing.catch(function () { video.controls = true; }); }
                }
            });
        }
    }
})();
