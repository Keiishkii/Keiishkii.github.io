/* Background.js
 *
 * The page background (_includes/background.html) drifts slightly against the mouse: the background
 * image moves one way and the shadow layer the other, both easing towards the pointer.
 *
 * Both layers are sized 5% larger than the window, so their edges never show. The easing runs on
 * animation frames, and only while the layers are still catching up with the pointer.
 */
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Background.OnPageLoad(), false);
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

        // Start centred
        Background.mouse = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
        Background.smoothed = { x: Background.mouse.x, y: Background.mouse.y };

        Background.Resize();
        Background.Apply();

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

    // Sizes only change with the window
    Resize: function Resize()
    {
        let width = document.body.clientWidth * Background.sizeMultiplier;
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
        // the same speed at any frame rate
        let t = 1 - Math.pow(1 - Background.easing, (now - Background.lastTime) / 10);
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
        let width = document.body.clientWidth;
        let height = document.body.clientHeight;
        let extra = Background.sizeMultiplier - 1;
        let halfExtra = extra * 0.5;

        let weightX = (Background.smoothed.x - width * Background.sizeMultiplier * 0.5) / (width * 0.5) + extra;
        let weightY = (Background.smoothed.y - height * Background.sizeMultiplier * 0.5) / (height * 0.5) + extra;

        let motionX = -weightX * width * halfExtra - width * halfExtra;
        let motionY = -weightY * height * halfExtra - height * halfExtra;

        Background.background.style.left = motionX + 'px';
        Background.background.style.top = motionY + 'px';
        Background.shadow.style.right = motionX + 'px';
        Background.shadow.style.bottom = motionY + 'px';
    }
};
