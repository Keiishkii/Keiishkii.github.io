window.addEventListener('resize', () => PageManager.OnPageResized(), false);
document.addEventListener('DOMContentLoaded', function()
{
    PageManager.OnPageLoad();
}, false);

const PageManager =
{
    root: { },

    initialisation: new Event("initialisation"),     // fired once the shared HTML includes are in place
    pageResized: new Event("page-resized"),

    updateListeners: [],                             // see OnUpdate

    timeSincePageLoad: 0,
    deltaTime: 0,

    topScrollPosition: 0,
    leftScrollPosition: 0,



    OnPageLoad: function OnPageLoad()
    {
        PageManager.root = document.querySelector(':root');
        IncludeHTML.IncludeHTML(PageManager.Initialise);
    },

    OnPageResized: function OnPageResized()
    {
        document.dispatchEvent(PageManager.pageResized);
    },

    Initialise: function Initialise()
    {
        document.dispatchEvent(PageManager.initialisation);

        // The per-frame loop only runs on pages that asked for it
        if (PageManager.updateListeners.length > 0)
        {
            window.requestAnimationFrame(PageManager.Update);
        }
    },

    // Calls the callback every animation frame, with deltaTime and timeSincePageLoad kept up to date.
    // Register before the page finishes loading (e.g. when the script is first run).
    OnUpdate: function OnUpdate(callback)
    {
        PageManager.updateListeners.push(callback);
    },

    Update: function Update(timeStamp)
    {
        let timeInSeconds = timeStamp / 1000;

        PageManager.deltaTime = timeInSeconds - PageManager.timeSincePageLoad;
        PageManager.timeSincePageLoad = timeInSeconds;

        PageManager.updateListeners.forEach(callback => callback());
        window.requestAnimationFrame(PageManager.Update);
    },



    EnableScrollLock: function disableScroll()
    {
        PageManager.topScrollPosition = window.scrollX || document.documentElement.scrollTop;
        PageManager.leftScrollPosition = window.scrollY || document.documentElement.scrollLeft,

        window.onscroll = function()
        {
            window.scrollTo(PageManager.leftScrollPosition, PageManager.topScrollPosition);
        };
    },

    DisableScrollLock: function enableScroll()
    {
        window.onscroll = function() {};
    },
}