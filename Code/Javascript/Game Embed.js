/* Game Embed.js  (styles: Game Embed.css)
 *
 * A game that only downloads once its Play button is pressed:
 *   <div class="game_embed" data-game="/address-of-the-player" data-title="..."> picture, button.game_play </div>
 *   <button class="page_button game_fullscreen" type="button" hidden>Full screen</button>
 */
(function () {
    'use strict';

    document.addEventListener('click', function (event) {
        var play = event.target.closest('.game_play');
        if (play) {
            var embed = play.closest('.game_embed');
            var frame = document.createElement('iframe');
            frame.src = embed.getAttribute('data-game');
            frame.title = embed.getAttribute('data-title');
            frame.allow = 'autoplay; fullscreen';
            embed.replaceChildren(frame);
            frame.focus();

            var button = document.querySelector('.game_fullscreen');
            if (button && frame.requestFullscreen) { button.hidden = false; }
            return;
        }

        if (event.target.closest('.game_fullscreen')) {
            var game = document.querySelector('.game_embed iframe');
            if (game) { game.requestFullscreen().then(function () { game.focus(); }).catch(function () { }); }
        }
    });
})();
