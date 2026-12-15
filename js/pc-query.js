/**
 * Desktop query page behaviour.
 *
 * - Mobile visitors are sent back to the mobile page.
 * - The form validates the same three fields as the mobile page.
 * - A successful queryUser response is cached in sessionStorage and the
 *   desktop result page is opened.
 */
(function () {
  "use strict";

  var MOBILE_RE =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|HarmonyOS/i;

  function isMobileDevice() {
    return MOBILE_RE.test(navigator.userAgent || "");
  }

  function requestedView() {
    var view = new URLSearchParams(location.search).get("view");
    if (view === "mobile") return "mobile";
    if (view === "pc") return "pc";
    return isMobileDevice() ? "mobile" : "pc";
  }

  if (requestedView() === "mobile") {
    location.replace("/");
    return;
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function valueOf(id) {
    var el = byId(id);
    return el ? el.value.trim() : "";
  }

  function showError(message) {
    var el = byId("pcQueryError");
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-visible");
  }

  function clearError() {
    var el = byId("pcQueryError");
    if (!el) return;
    el.textContent = "";
    el.classList.remove("is-visible");
  }

  function resultUrl() {
    var view = new URLSearchParams(location.search).get("view");
    return "/pc-result.html" + (view === "pc" ? "?view=pc" : "");
  }

  async function submitQuery() {
    clearError();

    var name = valueOf("pcName");
    var idCard = valueOf("pcIdCard");
    var examId = valueOf("pcExamId");

    if (!name || !idCard || !examId) {
      showError("请填写完整的姓名、证件号码和准考证号！");
      return;
    }

    var button = byId("pcQueryBtn");
    var buttonText = button ? button.querySelector("span") : null;
    if (button) button.disabled = true;
    if (buttonText) buttonText.textContent = "查询中...";

    // The vendor stylesheet's .spin-loading is a full-screen white overlay;
    // showing it made the page flash white and then re-paint the form before
    // navigating. The button label is enough feedback, so navigation happens
    // straight away on success.
    var navigating = false;

    try {
      var res = await window.requestAppApi("queryUser", {
        name: name,
        idCard: idCard,
        examId: examId
      });

      if (!res || res.code !== 1 || !res.data) {
        showError((res && res.msg) || "输入的信息不正确，请重新输入！");
        return;
      }

      // The desktop result page reads this object after navigation and can
      // survive a refresh in the same browser tab.
      sessionStorage.setItem("student_data", JSON.stringify(res.data));
      navigating = true;
      location.href = resultUrl();
    } catch (error) {
      console.error("查询请求出错:", error);
      showError("网络请求失败或服务器异常，请稍后重试");
    } finally {
      if (!navigating) {
        if (button) button.disabled = false;
        if (buttonText) buttonText.textContent = "查询";
      }
    }
  }

  function init() {
    var form = byId("pcQueryForm");
    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        submitQuery();
      });
    }

    var button = byId("pcQueryBtn");
    if (button) button.addEventListener("click", submitQuery);

    ["pcName", "pcIdCard", "pcExamId"].forEach(function (id) {
      var input = byId(id);
      if (!input) return;
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          submitQuery();
        }
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
