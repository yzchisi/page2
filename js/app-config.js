/**
 * Shared runtime configuration for the mobile page, the desktop query page and
 * the desktop result page.
 *
 * API requests always go to the same origin (`/api/*`), so the site behaves the
 * same on page-bre.pages.dev, yzchsi.cc.cd and localhost, without CORS
 * preflights.  Every domain used to open the site must be attached to this
 * Cloudflare Pages project, otherwise `/api/*` will not resolve.
 */
(function () {
  window.APP_CONFIG = {
    apiBase: "",
    // Must match the API_SECRET environment variable of the Pages project.
    apiSecret: "2026_YanZhao_Score_#89757_$98765_&78901_!12345"
  };
})();
