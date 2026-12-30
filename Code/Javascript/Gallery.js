/* Gallery.js  (styles: Gallery.css)
 *
 * Image galleries: every [data-gallery] list of .gallery_tile buttons on the page.
 *   - A range input marked [data-gallery-size] sets the tile size; the grid fits as many columns as it can.
 *   - Tiles rise into view as they are scrolled to.
 *   - Clicking a tile opens a full-screen viewer that zooms out of the tile, with previous / next
 *     (buttons or arrow keys) and close (button, Esc, or a click outside the image). Closing zooms back
 *     into the tile of the image being shown.
 *
 * Each tile carries what the viewer shows:
 *   data-src="<full-size image>"  data-title="<title>"  data-series="<optional series name>"
 * and its <img> alt text is used for the large image too.
 *
 * A tile can also have a 3D model, which takes the place of its image once it has loaded (Model Viewer.js):
 *   data-model="<address, without .glb>"  data-model-view="<yaw> <pitch> <distance> <glow> <exposure>"
 * If the browser cannot show it, the image stays.
 *
 * With reduced motion, everything works the same without the zoom and slide animations.
 */
(function () {
    'use strict';

    var CONFIG = {
        tileSize: { min: 160, max: 440 },   // px, at the slider's ends
        zoomMs: 380,                        // tile <-> viewer zoom
        slideMs: 160,                       // previous / next slide
        fadeMs: 300                         // viewer background fade (matches Gallery.css)
    };

    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var easing = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

    document.documentElement.classList.add('gallery_js');

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    function init() {
        Array.prototype.forEach.call(document.querySelectorAll('[data-gallery]'), setupGallery);
    }

    function setupGallery(grid) {
        var tiles = Array.prototype.slice.call(grid.querySelectorAll('.gallery_tile'));
        if (!tiles.length) { return; }

        setupSizeSlider(grid);
        revealOnScroll(grid);

        var viewer = buildViewer(tiles);
        tiles.forEach(function (tile, index) {
            tile.addEventListener('click', function () { viewer.open(index); });
        });
    }

    /* ---------- tile size ---------- */

    function setupSizeSlider(grid) {
        var slider = document.querySelector('[data-gallery-size]');
        if (!slider) { return; }

        function apply() {
            var t = (slider.value - slider.min) / (slider.max - slider.min);
            var size = CONFIG.tileSize.min + (CONFIG.tileSize.max - CONFIG.tileSize.min) * t;
            grid.style.setProperty('--gallery_tile_size', Math.round(size) + 'px');
        }

        slider.addEventListener('input', apply);
        apply();
    }

    /* ---------- tiles rise into view ---------- */

    function revealOnScroll(grid) {
        var items = Array.prototype.slice.call(grid.children);

        if (reducedMotion || !('IntersectionObserver' in window)) {
            items.forEach(function (item) { item.classList.add('is_visible'); });
            return;
        }

        var observer = new IntersectionObserver(function (entries) {
            // tiles appearing together are staggered in reading order
            var appearing = entries.filter(function (entry) { return entry.isIntersecting; });
            appearing.forEach(function (entry, order) {
                entry.target.style.setProperty('--i', order);
                entry.target.classList.add('is_visible');
                observer.unobserve(entry.target);
            });
        }, { rootMargin: '0px 0px -8% 0px' });

        items.forEach(function (item) { observer.observe(item); });
    }

    /* ---------- viewer ---------- */

    function element(tag, className, text) {
        var node = document.createElement(tag);
        if (className) { node.className = className; }
        if (text) { node.textContent = text; }
        return node;
    }

    function buildViewer(tiles) {
        var dialog = element('dialog', 'gallery_viewer');
        dialog.setAttribute('aria-label', 'Image viewer');

        var closeButton = element('button', 'gallery_viewer_close', '✕ Close');
        closeButton.type = 'button';

        var frame = element('figure', 'gallery_viewer_frame');
        var bar = element('figcaption', 'gallery_viewer_bar');
        var heading = element('span', '');
        var series = element('span', 'gallery_viewer_series');
        var title = element('span', 'gallery_viewer_title');
        heading.appendChild(series);
        heading.appendChild(title);
        bar.appendChild(heading);
        var image = element('img', 'gallery_viewer_image');
        var stage = element('div', 'gallery_viewer_stage');      // the image, with the 3D model over it
        var message = element('span', 'gallery_viewer_message');
        message.setAttribute('role', 'status');
        bar.appendChild(message);
        stage.appendChild(image);
        frame.appendChild(bar);
        frame.appendChild(stage);

        var controls = element('div', 'gallery_viewer_controls');
        var prevButton = element('button', '', '← Previous');
        var count = element('span', 'gallery_viewer_count');
        var nextButton = element('button', '', 'Next →');
        var resetButton = element('button', 'gallery_viewer_reset', 'Reset view');
        prevButton.type = nextButton.type = resetButton.type = 'button';
        resetButton.hidden = true;
        controls.appendChild(prevButton);
        controls.appendChild(count);
        controls.appendChild(nextButton);
        controls.appendChild(resetButton);

        dialog.appendChild(closeButton);
        dialog.appendChild(frame);
        dialog.appendChild(controls);
        document.body.appendChild(dialog);

        var current = 0;
        var busy = false;     // ignores input while an animation is running

        var models;           // the 3D viewer, made the first time that it is needed. null if there cannot be one
        var canvas = null;

        if (tiles.length < 2) { controls.hidden = true; }
        resetButton.addEventListener('click', function () { if (models) { models.reset(); } });

        closeButton.addEventListener('click', close);
        prevButton.addEventListener('click', function () { step(-1); });
        nextButton.addEventListener('click', function () { step(1); });

        // A click on the dark background (the dialog itself, not its contents) closes it.
        dialog.addEventListener('click', function (event) {
            if (event.target === dialog) { close(); }
        });

        // Esc: close with the animation instead of the browser's instant close.
        dialog.addEventListener('cancel', function (event) {
            event.preventDefault();
            close();
        });

        dialog.addEventListener('keydown', function (event) {
            if (event.key === 'ArrowLeft') { step(-1); }
            if (event.key === 'ArrowRight') { step(1); }
        });

        function show(index) {
            current = (index + tiles.length) % tiles.length;
            var tile = tiles[current];
            var thumb = tile.querySelector('img');

            image.src = tile.getAttribute('data-src') || (thumb ? thumb.src : '');
            image.alt = thumb ? thumb.alt : '';
            title.textContent = tile.getAttribute('data-title') || '';
            series.textContent = tile.getAttribute('data-series') || '';
            count.textContent = (current + 1) + ' / ' + tiles.length;
            showModel(tile);

            return image.decode ? image.decode().catch(function () {}) : Promise.resolve();
        }

        // Loads the tile's 3D model, if it has one, and fades it in over the image
        function showModel(tile) {
            var address = tile.getAttribute('data-model');
            stage.classList.remove('has_model');
            stage.classList.toggle('is_square', !!address);
            resetButton.hidden = true;
            message.textContent = '';
            if (models) { models.stop(); }
            if (!address || !window.ModelViewer) { return; }

            if (models === undefined) {
                canvas = element('canvas', 'gallery_viewer_model');
                canvas.tabIndex = 0;
                canvas.setAttribute('role', 'img');
                stage.appendChild(canvas);
                models = window.ModelViewer(canvas);
                if (!models) { stage.removeChild(canvas); }
            }
            if (!models) { return; }

            var view = (tile.getAttribute('data-model-view') || '').split(' ').map(Number);
            canvas.setAttribute('aria-label', image.alt + '. A 3D model: turn it with the arrow keys, and zoom with + and -');
            message.textContent = 'Loading 3D…';
            models.show(address, { yaw: view[0] || 0, pitch: view[1] || 0, distance: view[2] || 1, glow: view[3] || 0, exposure: view[4] || 1 })
                .then(function (shown) {
                    if (!shown) { return; }         // another piece was opened first
                    stage.classList.add('has_model');
                    resetButton.hidden = false;
                    message.textContent = 'Drag to turn';
                }, function () {
                    if (tiles[current] === tile) { message.textContent = '3D model unavailable'; }
                });
        }

        // The transform that makes the frame sit over a tile's image, for the zoom.
        function transformToTile(tile) {
            var thumb = tile.querySelector('.gallery_tile_image') || tile;
            var from = thumb.getBoundingClientRect();
            var to = frame.getBoundingClientRect();
            if (!to.width || !from.width) { return null; }

            var dx = (from.left + from.width / 2) - (to.left + to.width / 2);
            var dy = (from.top + from.height / 2) - (to.top + to.height / 2);
            var scale = Math.max(from.width / to.width, from.height / to.height);
            return 'translate(' + dx + 'px, ' + dy + 'px) scale(' + scale + ')';
        }

        function open(index) {
            if (dialog.open) { return; }
            busy = true;

            show(index).then(function () {
                dialog.showModal();
                requestAnimationFrame(function () { dialog.classList.add('is_shown'); });

                var from = reducedMotion ? null : transformToTile(tiles[current]);
                if (!from) { busy = false; return; }

                frame.animate(
                    [{ transform: from, opacity: 0.3 }, { transform: 'none', opacity: 1 }],
                    { duration: CONFIG.zoomMs, easing: easing }
                ).finished.then(function () { busy = false; }, function () { busy = false; });
            });
        }

        function close() {
            if (!dialog.open || busy) { return; }
            busy = true;

            var tile = tiles[current];
            var to = reducedMotion || !isOnScreen(tile) ? null : transformToTile(tile);
            dialog.classList.remove('is_shown');

            var done = function () {
                dialog.close();
                if (models) { models.stop(); }
                busy = false;
                tile.focus({ preventScroll: true });
            };

            if (!to) {
                setTimeout(done, reducedMotion ? 0 : CONFIG.fadeMs);
                return;
            }

            frame.animate(
                [{ transform: 'none', opacity: 1 }, { transform: to, opacity: 0.3 }],
                { duration: CONFIG.zoomMs, easing: easing }
            ).finished.then(done, done);
        }

        // Previous / next: slide the current image out, the new one in from the other side.
        function step(direction) {
            if (!dialog.open || busy || tiles.length < 2) { return; }

            if (reducedMotion) {
                show(current + direction);
                return;
            }

            busy = true;
            var out = frame.animate(
                [{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + (-40 * direction) + 'px)', opacity: 0 }],
                { duration: CONFIG.slideMs, easing: 'ease-in', fill: 'forwards' }
            );

            out.finished.then(function () {
                return show(current + direction);
            }).then(function () {
                out.cancel();
                return frame.animate(
                    [{ transform: 'translateX(' + (40 * direction) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
                    { duration: CONFIG.slideMs * 1.5, easing: easing }
                ).finished;
            }).then(function () { busy = false; }, function () { busy = false; });
        }

        return { open: open };
    }

    function isOnScreen(node) {
        var rect = node.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < window.innerHeight;
    }
})();
