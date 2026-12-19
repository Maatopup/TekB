/**
 * Runs before any app bundle in the document head. It forwards the preview
 * session token on same-origin fetches so server components and API routes
 * can authenticate even when the browser blocks third-party cookies.
 */
export const PREVIEW_FETCH_PATCH = `(function(){
  try {
    if (!location.hostname.endsWith('.e2b.app')) return;
    // The server hands the session back in the URL after a cookie-free login.
    try {
      var handoff = new URLSearchParams(location.search).get('__preview');
      if (handoff) {
        try { localStorage.setItem('tekb.preview.session', handoff); } catch (e) {}
        try { sessionStorage.setItem('tekb.preview.session', handoff); } catch (e) {}
      }
    } catch (e) {}
    // Drop any stale service worker / cached shell from an earlier deploy.
    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function(registrations){
          registrations.forEach(function(registration){ registration.unregister(); });
        }).catch(function(){});
      }
      if (window.caches && caches.keys) {
        caches.keys().then(function(keys){
          keys.forEach(function(key){ caches.delete(key); });
        }).catch(function(){});
      }
    } catch (e) {}
    var originalFetch = window.fetch.bind(window);
    window.__tekbPreviewPatched = true;
    window.fetch = function(input, init){
      var token = null;
      try { token = localStorage.getItem('tekb.preview.session') || sessionStorage.getItem('tekb.preview.session'); } catch (e) {}
      if (!token && window.name && window.name.indexOf('tekb-preview:') === 0) token = window.name.slice(13);
      if (!token) return originalFetch(input, init);
      var url = null;
      try {
        if (typeof input === 'string') url = new URL(input, location.href);
        else if (input instanceof URL) url = input;
        else if (input instanceof Request) url = new URL(input.url, location.href);
      } catch (e) {}
      if (!url || url.origin !== location.origin) return originalFetch(input, init);
      try {
        var headers = new Headers(input instanceof Request ? input.headers : (init && init.headers));
        if (!headers.has('x-tekb-preview-session')) headers.set('x-tekb-preview-session', token);
        if (input instanceof Request) return originalFetch(new Request(input, { headers: headers }));
        return originalFetch(input, Object.assign({}, init, { headers: headers }));
      } catch (e) {
        return originalFetch(input, init);
      }
    };
  } catch (e) {}
})();`;
