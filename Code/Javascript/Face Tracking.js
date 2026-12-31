/* Face Tracking.js  (styles: Lesson.css)
 *
 * Draws what a face tracker saw over a video: a person on the left, and the character copying them on the right.
 * The points are worked out beforehand, and kept in a file beside the video, so nothing here looks at a face.
 *
 *   <div data-tracking="/Assets/Videos/Lessons/<name>.bin">
 *       <div class="lesson_tracked">
 *           <video data-loop ...></video>                 played by Lesson Video.js
 *           <canvas width="1152" height="768"></canvas>
 *       </div>
 *       <input type="checkbox" data-tracking-show>        turns the drawing on and off
 *   </div>
 *
 * The file is whole numbers of 16 bits, smallest byte first:
 *   how many frames, face points, character points, mesh lines and outlines there are
 *   the two points that each mesh line joins, then the same for each outline
 *   for each frame, x and y of each face point, then of each character point: from 0 to 65535 across their half of the
 *   video. 0, 0 is a point that can't be seen
 */
(function () {
    'use strict';

    var RATE = 30;          // frames per second of the video
    var HEADER = 5;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() { Array.prototype.forEach.call(document.querySelectorAll('[data-tracking]'), setUp); }

    function setUp(box) {
        var video = box.querySelector('video');
        var canvas = box.querySelector('canvas');
        var show = box.querySelector('[data-tracking-show]');
        var pen = canvas.getContext('2d');
        var colour = getComputedStyle(box).getPropertyValue('--UI_hightlight_secondary_colour').trim() || '#ff9d3b';
        var data = null, asked = false, drawn = -1;

        show.addEventListener('change', function () { drawn = -1; draw(video.currentTime); });
        video.addEventListener('playing', load);
        video.addEventListener('seeked', function () { draw(video.currentTime); });

        // The points are only fetched once the video is first played
        function load() {
            if (asked) { return; }
            asked = true;
            fetch(box.getAttribute('data-tracking')).then(function (reply) {
                if (!reply.ok) { throw new Error(reply.status); }
                return reply.arrayBuffer();
            }).then(function (buffer) {
                data = new Uint16Array(buffer);
                watch();
            }).catch(function () { asked = false; });
        }

        // Follows the frame that is really on the screen, where the browser can say which that is
        function watch() {
            if (video.requestVideoFrameCallback) {
                video.requestVideoFrameCallback(function next(now, frame) {
                    // Some browsers carry on counting when the video loops, so the loops already played are taken off
                    var length = data[0] / RATE;
                    var loops = Math.round((frame.mediaTime - video.currentTime) / length);
                    draw(frame.mediaTime - loops * length);
                    video.requestVideoFrameCallback(next);
                });
            } else {
                requestAnimationFrame(function next() {
                    if (!video.paused) { draw(video.currentTime); }
                    requestAnimationFrame(next);
                });
            }
            draw(video.currentTime);
        }

        function draw(time) {
            if (!data) { return; }
            var frame = Math.max(0, Math.min(data[0] - 1, Math.floor(time * RATE + 0.01)));
            if (frame === drawn) { return; }
            drawn = frame;
            pen.clearRect(0, 0, canvas.width, canvas.height);
            if (!show.checked) { return; }

            var points = data[1], dots = data[2], mesh = data[3], lines = data[4];
            var start = HEADER + (mesh + lines) * 2 + frame * (points + dots) * 2;
            var half = canvas.width / 2;

            function x(i) { return data[start + i * 2] / 65535 * half + (i < points ? 0 : half); }
            function y(i) { return data[start + i * 2 + 1] / 65535 * canvas.height; }
            function join(from, count) {
                pen.beginPath();
                for (var i = from; i < from + count; i++) {
                    var a = data[HEADER + i * 2], b = data[HEADER + i * 2 + 1];
                    pen.moveTo(x(a), y(a));
                    pen.lineTo(x(b), y(b));
                }
                pen.stroke();
            }

            pen.lineCap = 'round';
            pen.strokeStyle = '#ffffff';
            pen.globalAlpha = 0.38;
            pen.lineWidth = 1;
            join(0, mesh);
            pen.globalAlpha = 1;
            pen.strokeStyle = colour;
            pen.lineWidth = 3;
            join(mesh, lines);

            // The points that The Boss's bones move
            pen.fillStyle = colour;
            pen.strokeStyle = '#050706';
            pen.lineWidth = 2;
            for (var i = points; i < points + dots; i++) {
                if (!data[start + i * 2] && !data[start + i * 2 + 1]) { continue; }
                pen.beginPath();
                pen.arc(x(i), y(i), 5.5, 0, Math.PI * 2);
                pen.fill();
                pen.stroke();
            }
        }
    }
})();
