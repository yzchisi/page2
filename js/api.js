/**
 * Tiny shared wrapper around the Cloudflare Pages Functions endpoints.
 * Both desktop pages call the same queryUser / saveScore functions as the
 * original project.
 */
(function () {
  window.requestAppApi = async function (apiPath, data) {
    var config = window.APP_CONFIG || {};
    var base = config.apiBase || "";
    var payload = Object.assign({}, data, {
      apiSecret: config.apiSecret
    });

    var response = await fetch(base + "/api/" + apiPath, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }
    return response.json();
  };
})();
