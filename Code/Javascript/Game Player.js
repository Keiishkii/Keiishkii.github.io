/* Game Player.js  (styles: Game Player.css)
 *
 * Starts a Unity web build. Its files are stored compressed (.gz), and unpacked here, as GitHub Pages does not send the
 * header that Unity's own loader needs to do it.
 */
(function () {
    'use strict';

    var script = document.currentScript;
    var build = script.getAttribute('data-build');
    var loading = document.getElementById('loading');
    var text = document.getElementById('loading_text');
    var bar = document.getElementById('loading_bar');

    var FILES = [
        { key: 'dataUrl', name: 'Data.gz', type: 'application/octet-stream' },
        { key: 'frameworkUrl', name: 'Framework.js.gz', type: 'text/javascript' },
        { key: 'codeUrl', name: 'Code.wasm.gz', type: 'application/wasm' }
    ];

    function fail(message) {
        text.textContent = message;
        bar.hidden = true;
    }

    if (!('DecompressionStream' in window) || !('WebAssembly' in window)) {
        fail('This browser is too old to run the game. Please try an up-to-date version of Firefox, Chrome, Edge or Safari.');
        return;
    }

    var loaded = 0;
    var total = 0;

    // Downloads one file, and gives back an address for its unpacked contents
    function fetchFile(file) {
        return fetch(build + file.name).then(function (response) {
            if (!response.ok) { throw new Error(file.name + ': ' + response.status); }
            total += parseInt(response.headers.get('Content-Length'), 10) || 0;

            var reader = response.body.getReader();
            var chunks = [];

            function read() {
                return reader.read().then(function (part) {
                    if (part.done) { return new Blob(chunks); }
                    chunks.push(part.value);
                    loaded += part.value.length;
                    if (total) { bar.value = Math.min(0.8, 0.8 * loaded / total); }
                    return read();
                });
            }
            return read();
        }).then(function (blob) {
            return blob.slice(0, 2).arrayBuffer().then(function (start) {
                var bytes = new Uint8Array(start);
                // A server that did send the header has had it unpacked by the browser already
                if (bytes[0] !== 0x1F || bytes[1] !== 0x8B) { return blob; }
                return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
            });
        }).then(function (blob) {
            return URL.createObjectURL(new Blob([blob], { type: file.type }));
        });
    }

    Promise.all(FILES.map(fetchFile)).then(function (urls) {
        var config = {
            streamingAssetsUrl: 'StreamingAssets',
            companyName: script.getAttribute('data-company'),
            productName: script.getAttribute('data-product'),
            productVersion: '0.1',
            matchWebGLToCanvasSize: false
        };
        FILES.forEach(function (file, index) { config[file.key] = urls[index]; });

        text.textContent = 'Starting';
        var canvas = document.getElementById('unity-canvas');
        return window.createUnityInstance(canvas, config, function (progress) {
            bar.value = 0.8 + 0.2 * progress;
        }).then(function () {
            urls.forEach(function (url) { URL.revokeObjectURL(url); });
            loading.hidden = true;
            canvas.focus();
        });
    }).catch(function (error) {
        console.error(error);
        fail('The game could not be loaded. Please refresh the page to try again.');
    });
})();
