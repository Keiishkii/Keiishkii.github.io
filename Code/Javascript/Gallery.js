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
 * Under it are its number of triangles, and a button shows its wireframe.
 * data-model-version goes on the end of its files' addresses, so that browsers fetch a changed model instead of a saved copy.
 * If the browser cannot show it, the image stays.
 *
 * Or a storyboard: moves drawn frame by frame, which play in place of its image:
 *   data-storyboard="[{ name, frames, text }, ...]"  data-storyboard-folder="<folder of the moves>"  data-text="<about it>"
 * The frames of a move are side by side in one picture, <folder>/<name>.webp
 *
 * Or more than one drawing, with a button for each (the first is its main picture):
 *   data-views="[{ name, file, alt }, ...]"  data-views-folder="<folder of the drawings>"
 * Each is <folder>/<file>.webp
 *
 * And a link to a related piece in another gallery:
 *   data-link="<address>"  data-link-text="<what it says>"
 * An address that ends with # and the id of a tile opens the viewer at that tile.
 *
 * With reduced motion, everything works the same without the zoom and slide animations.
 */
(function () {
    'use strict';

    var CONFIG = {
        tileSize: { min: 160, max: 440 },   // px, at the slider's ends
        zoomMs: 380,                        // tile <-> viewer zoom
        slideMs: 160,                       // previous / next slide
        fadeMs: 300,                        // viewer background fade (matches Gallery.css)
        storyboard: {
            frameMs: 220,                   // how long each frame stays up
            longFrameMs: 140,               // the same, for moves of at least longFrames frames
            longFrames: 7,
            firstMs: 160,                   // added to the first frame
            lastMs: 600                     // the last frame, before the move starts again
        }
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
            if (tile.id && window.location.hash === '#' + tile.id) { viewer.open(index); }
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

    /* ---------- storyboards ---------- */

    // The player for a weapon's moves: a button for each, the move playing, and its frames to step through.
    function buildStoryboard() {
        var root = element('div', 'gallery_storyboard');
        var list = element('div', 'gallery_storyboard_moves');
        var picture = element('div', 'gallery_storyboard_picture');
        var about = element('div', 'gallery_storyboard_about');
        var name = element('h3', 'gallery_storyboard_name');
        var text = element('p', 'gallery_storyboard_text');
        var playButton = element('button', 'gallery_storyboard_play');
        var strip = element('div', 'gallery_storyboard_frames');

        list.setAttribute('role', 'group');
        list.setAttribute('aria-label', 'Moves');
        strip.setAttribute('role', 'group');
        strip.setAttribute('aria-label', 'Frames');
        picture.setAttribute('role', 'img');
        playButton.type = 'button';
        about.appendChild(name);
        about.appendChild(text);
        about.appendChild(playButton);
        [list, picture, about, strip].forEach(function (part) { root.appendChild(part); });

        var move = null;        // the move on show, or null for the drawing of the weapon
        var frame = 0;
        var playing = false;
        var timer = null;

        playButton.addEventListener('click', function () { setPlaying(!playing); });

        // The arrow keys step through the frames while one of them has the focus, instead of changing the piece
        strip.addEventListener('keydown', function (event) {
            var direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
            if (!direction || !move) { return; }
            event.stopPropagation();
            event.preventDefault();
            setPlaying(false);
            showFrame((frame + direction + move.frames) % move.frames);
            strip.children[frame].focus();
        });

        function address(folder, item) {
            return 'url("' + encodeURI(folder + '/' + item.name + '.webp') + '")';
        }

        // Shows one frame out of the picture that holds them all
        function placeFrame(node, source, index, frames) {
            node.style.backgroundImage = source;
            node.style.backgroundSize = frames * 100 + '% 100%';
            node.style.backgroundPosition = (frames > 1 ? index / (frames - 1) * 100 : 0) + '% 0';
        }

        function showFrame(index) {
            frame = index;
            placeFrame(picture, move.source, frame, move.frames);
            Array.prototype.forEach.call(strip.children, function (button, i) {
                if (i === frame) { button.setAttribute('aria-current', 'true'); } else { button.removeAttribute('aria-current'); }
            });
        }

        function setPlaying(on) {
            clearTimeout(timer);
            playing = on;
            playButton.textContent = on ? 'Pause' : 'Play';
            if (on) { queue(); }
        }

        function queue() {
            var times = CONFIG.storyboard;
            var wait = move.frames >= times.longFrames ? times.longFrameMs : times.frameMs;
            if (frame === 0) { wait += times.firstMs; }
            if (frame === move.frames - 1) { wait = times.lastMs; }
            timer = setTimeout(function () {
                showFrame((frame + 1) % move.frames);
                queue();
            }, wait);
        }

        function select(button) {
            Array.prototype.forEach.call(list.children, function (other) {
                other.setAttribute('aria-pressed', other === button ? 'true' : 'false');
            });
        }

        function showMove(item, button) {
            stop();
            move = item;
            select(button);
            name.textContent = item.name;
            text.textContent = item.text;
            picture.classList.remove('is_drawing');
            picture.setAttribute('aria-label', 'Storyboard: ' + item.name + '. ' + item.text);

            strip.textContent = '';
            strip.classList.toggle('is_long', item.frames > 10);
            for (var i = 0; item.frames > 1 && i < item.frames; i++) { strip.appendChild(frameButton(i)); }
            playButton.hidden = item.frames < 2;
            showFrame(0);
            if (item.frames > 1) { setPlaying(!reducedMotion); }
        }

        function frameButton(index) {
            var button = element('button', 'gallery_storyboard_frame');
            button.type = 'button';
            button.setAttribute('aria-label', 'Frame ' + (index + 1));
            placeFrame(button, move.source, index, move.frames);
            button.addEventListener('click', function () {
                setPlaying(false);
                showFrame(index);
            });
            return button;
        }

        // The weapon itself, instead of one of its moves
        function showDrawing(tile, button) {
            stop();
            move = null;
            select(button);
            name.textContent = tile.getAttribute('data-title');
            text.textContent = tile.getAttribute('data-text') || '';
            strip.textContent = '';
            playButton.hidden = true;
            picture.classList.add('is_drawing');
            picture.setAttribute('aria-label', tile.querySelector('img').alt);
            picture.style.backgroundImage = 'url("' + encodeURI(tile.getAttribute('data-src')) + '")';
            picture.style.backgroundSize = picture.style.backgroundPosition = '';
        }

        function addButton(label, action) {
            var button = element('button', '', label);
            button.type = 'button';
            button.addEventListener('click', function () { action(button); });
            list.appendChild(button);
            return button;
        }

        function show(tile) {
            var folder = tile.getAttribute('data-storyboard-folder');
            list.textContent = '';
            JSON.parse(tile.getAttribute('data-storyboard')).forEach(function (item) {
                item.source = address(folder, item);
                addButton(item.name, function (button) { showMove(item, button); });
            });
            addButton('Weapon design', function (button) { showDrawing(tile, button); });
            list.firstChild.click();
        }

        function stop() {
            clearTimeout(timer);
            playing = false;
        }

        return { root: root, show: show, stop: stop };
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
        var views = element('div', 'gallery_viewer_views');      // a button for each drawing of the piece
        views.setAttribute('role', 'group');
        views.setAttribute('aria-label', 'Drawings');
        frame.appendChild(bar);
        frame.appendChild(views);
        frame.appendChild(stage);
        var details = element('div', 'gallery_viewer_details');      // what the 3D model is made of
        frame.appendChild(details);

        var controls = element('div', 'gallery_viewer_controls');
        var prevButton = element('button', '', '← Previous');
        var count = element('span', 'gallery_viewer_count');
        var nextButton = element('button', '', 'Next →');
        var resetButton = element('button', 'gallery_viewer_reset', 'Reset view');
        prevButton.type = nextButton.type = resetButton.type = 'button';
        resetButton.hidden = true;
        var wireButton = element('button', 'gallery_viewer_wireframe', 'Wireframe');
        wireButton.type = 'button';
        wireButton.hidden = true;
        wireButton.setAttribute('aria-pressed', 'false');
        controls.appendChild(prevButton);
        controls.appendChild(count);
        controls.appendChild(nextButton);
        controls.appendChild(wireButton);
        controls.appendChild(resetButton);
        var link = element('a', 'gallery_viewer_link');
        link.hidden = true;
        controls.appendChild(link);

        dialog.appendChild(closeButton);
        dialog.appendChild(frame);
        dialog.appendChild(controls);
        document.body.appendChild(dialog);

        var current = 0;
        var busy = false;     // ignores input while an animation is running

        var models;           // the 3D viewer, made the first time that it is needed. null if there cannot be one
        var canvas = null;
        var storyboard = null;      // the player for storyboards, made the first time that it is needed

        if (tiles.length < 2) { prevButton.hidden = count.hidden = nextButton.hidden = true; }
        resetButton.addEventListener('click', function () { if (models) { models.reset(); } });

        wireButton.addEventListener('click', function () {
            var on = wireButton.getAttribute('aria-pressed') !== 'true';
            wireButton.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (models) { models.wireframe(on); }
        });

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
            showStoryboard(tile);
            showViews(tile);
            link.hidden = !tile.getAttribute('data-link');
            link.href = tile.getAttribute('data-link') || '';
            link.textContent = tile.getAttribute('data-link-text') || '';

            return image.decode ? image.decode().catch(function () {}) : Promise.resolve();
        }

        // Adds a button for each of the tile's drawings, if it has more than one
        function showViews(tile) {
            var items = JSON.parse(tile.getAttribute('data-views') || '[]');
            views.textContent = '';
            frame.classList.toggle('has_views', items.length > 0);
            items.forEach(function (item, index) {
                var button = element('button', '', item.name);
                var address = encodeURI(tile.getAttribute('data-views-folder') + '/' + item.file + '.webp');
                button.type = 'button';
                button.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
                button.addEventListener('click', function () {
                    image.src = address;
                    image.alt = item.alt;
                    Array.prototype.forEach.call(views.children, function (other) {
                        other.setAttribute('aria-pressed', other === button ? 'true' : 'false');
                    });
                });
                views.appendChild(button);
                new Image().src = address;      // loaded now, so that changing drawing is instant
            });
        }

        // Plays the tile's storyboard in place of the image, if it has one
        function showStoryboard(tile) {
            var has = tile.hasAttribute('data-storyboard');
            frame.classList.toggle('has_storyboard', has);
            if (storyboard) { storyboard.stop(); }
            if (!has) { return; }
            if (!storyboard) {
                storyboard = buildStoryboard();
                stage.appendChild(storyboard.root);
            }
            storyboard.show(tile);
        }

        // Loads the tile's 3D model, if it has one, and fades it in over the image
        function showModel(tile) {
            var address = tile.getAttribute('data-model');
            stage.classList.remove('has_model');
            stage.classList.toggle('is_square', !!address);
            resetButton.hidden = wireButton.hidden = true;
            details.textContent = '';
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
            models.show(address, { yaw: view[0] || 0, pitch: view[1] || 0, distance: view[2] || 1, glow: view[3] || 0, exposure: view[4] || 1, version: tile.getAttribute('data-model-version') })
                .then(function (shown) {
                    if (!shown) { return; }         // another piece was opened first
                    stage.classList.add('has_model');
                    resetButton.hidden = wireButton.hidden = false;
                    details.textContent = shown.triangles.toLocaleString('en-GB') + ' triangles';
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
                if (storyboard) { storyboard.stop(); }
                // so that reloading the page does not open the piece again
                if (tiles.some(function (other) { return other.id && window.location.hash === '#' + other.id; })) {
                    window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }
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
