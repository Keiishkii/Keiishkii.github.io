/* Frame Guard.js
 * Stops other sites showing this site inside a frame (clickjacking). The proper fix is an X-Frame-Options or
 * CSP frame-ancestors header, but GitHub Pages can't send custom headers and browsers ignore both as meta tags,
 * so this breaks out of the frame instead. Loaded first in _layouts/default.html. */
if (window.top !== window.self)
{
    try { window.top.location.replace(window.self.location.href); }
    catch (error) { document.documentElement.style.display = 'none'; }
}
