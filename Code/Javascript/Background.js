/* Background.js
 *
 * The page background (_includes/background.html) drifts slightly against the mouse: the background
 * image moves one way and the shadow layer the other, both easing towards the pointer.
 *
 * Both layers are sized 5% larger than the window, so their edges never show. The easing runs on
 * animation frames, and only while the layers are still catching up with the pointer.
 *
 * Where they are is kept for the tab when a page is left, so the next page starts with them in the same place.
 */
if (document.readyState === 'loading') {
    // As soon as the layers have been read, not once the whole page has: they would be missing from its first frames
    const watcher = new MutationObserver(() =>
    {
        if (!document.getElementById('shadow_image')) { return; }
        watcher.disconnect();
        Background.OnPageLoad();
    });
    watcher.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => watcher.disconnect());
} else {
    queueMicrotask(() => Background.OnPageLoad());
}

const Background =
{
    sizeMultiplier: 1.05,       // how much larger than the window the layers are
    easing: 0.025,              // share of the remaining distance covered every 10ms

    mouse: { x: 0, y: 0 },
    smoothed: { x: 0, y: 0 },
    frame: null,
    lastTime: 0,

    background: null,
    backgroundImage: null,
    shadow: null,
    shadowImage: null,

    OnPageLoad: function OnPageLoad()
    {
        Background.background = document.getElementById("background_container");
        Background.backgroundImage = document.getElementById("background_image");
        Background.shadow = document.getElementById("shadow_container");
        Background.shadowImage = document.getElementById("shadow_image");
        if (!Background.background || !Background.shadow) { return; }

        Background.Restore();
        Background.Resize();
        Background.Apply();
        Background.Start();         // carries on, if the last page was left part of the way through a movement

        window.addEventListener('pagehide', Background.Save);
        window.addEventListener('pageshow', (event) =>
        {
            if (!event.persisted) { return; }       // only for a page that Back or Forward brought back as it was left
            Background.Restore();
            Background.Apply();
            Background.Start();
        });

        window.addEventListener('mousemove', (event) =>
        {
            Background.mouse = { x: event.clientX, y: event.clientY };
            Background.Start();
        }, { passive: true });

        window.addEventListener('resize', () =>
        {
            Background.Resize();
            Background.Start();
        }, { passive: true });
    },

    // As shares of the window, in case its size changes in between
    Save: function Save()
    {
        let share = (point) => ({ x: point.x / window.innerWidth, y: point.y / window.innerHeight });
        try { sessionStorage.setItem('background', JSON.stringify({ mouse: share(Background.mouse), smoothed: share(Background.smoothed) })); }
        catch (error) { /* storage is blocked: the next page starts centred */ }
    },

    // Where the last page left off, or the centre
    Restore: function Restore()
    {
        let saved = null;
        try { saved = JSON.parse(sessionStorage.getItem('background')); } catch (error) { /* starts centred */ }

        let place = (point) =>
        {
            let known = point && Number.isFinite(point.x) && Number.isFinite(point.y);
            return { x: (known ? point.x : 0.5) * window.innerWidth, y: (known ? point.y : 0.5) * window.innerHeight };
        };
        Background.mouse = place(saved && saved.mouse);
        Background.smoothed = place(saved && saved.smoothed);
    },

    // Sizes only change with the window. The full width, as only some pages have a scrollbar
    Resize: function Resize()
    {
        let width = window.innerWidth * Background.sizeMultiplier;
        let height = document.body.clientHeight * Background.sizeMultiplier;

        [Background.background, Background.shadow].forEach(layer =>
        {
            layer.style.width = width + 'px';
            layer.style.height = height + 'px';
        });

        [Background.backgroundImage, Background.shadowImage].forEach(image =>
        {
            image.style.backgroundSize = "cover";
            image.style.height = height + 'px';
        });
    },

    Start: function Start()
    {
        if (Background.frame) { return; }
        Background.lastTime = performance.now();
        Background.frame = requestAnimationFrame(Background.Tick);
    },

    Tick: function Tick(now)
    {
        // the same speed at any frame rate. A frame's time can be from just before Start was called, but never goes back
        let t = 1 - Math.pow(1 - Background.easing, Math.max(0, now - Background.lastTime) / 10);
        Background.lastTime = now;

        Background.smoothed.x += (Background.mouse.x - Background.smoothed.x) * t;
        Background.smoothed.y += (Background.mouse.y - Background.smoothed.y) * t;
        Background.Apply();

        let settled = Math.abs(Background.mouse.x - Background.smoothed.x) < 0.1
                   && Math.abs(Background.mouse.y - Background.smoothed.y) < 0.1;
        Background.frame = settled ? null : requestAnimationFrame(Background.Tick);
    },

    // Moves the layers against the smoothed pointer position
    Apply: function Apply()
    {
        let width = window.innerWidth;
        let height = document.body.clientHeight;
        let extra = Background.sizeMultiplier - 1;
        let halfExtra = extra * 0.5;

        let weightX = (Background.smoothed.x - width * Background.sizeMultiplier * 0.5) / (width * 0.5) + extra;
        let weightY = (Background.smoothed.y - height * Background.sizeMultiplier * 0.5) / (height * 0.5) + extra;

        let motionX = -weightX * width * halfExtra - width * halfExtra;
        let motionY = -weightY * height * halfExtra - height * halfExtra;

        Background.background.style.left = motionX + 'px';
        Background.background.style.top = motionY + 'px';
        Background.shadow.style.left = -width * extra - motionX + 'px';      // not "right", which would move with the scrollbar
        Background.shadow.style.bottom = motionY + 'px';
    }
};
