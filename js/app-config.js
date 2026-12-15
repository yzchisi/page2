/**
 * Shared runtime configuration for the mobile page, the desktop query page and
 * the desktop result page.
 *
 * The original single-page project always called the API at
 * https://page-bre.pages.dev.  Keeping that as the default preserves the
 * existing deployment (the site itself can live on another domain), while
 * local development and Cloudflare Pages preview deployments use their own
 * same-origin /api/* functions.
 */
(function () {
  var host = location.hostname;
  var useSameOrigin =
    host === "localhost" ||
    host === "127.0.0.1" ||
    /\.pages\.dev$/i.test(host);

  window.APP_CONFIG = {
    apiBase: useSameOrigin ? "" : "https://page-bre.pages.dev",
    // Must match the API_SECRET environment variable of the Pages project.
    apiSecret: "2026_YanZhao_Score_#89757_$98765_&78901_!12345"
  };
})();
