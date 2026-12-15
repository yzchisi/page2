/**
 * Desktop result page behaviour.
 *
 * Mirrors the mobile page's inline-editing logic:
 *   - `editable` from the D1 row decides whether fields can be changed.
 *   - total / sub1..sub4 are written back through saveScore.
 *   - serial number / unit description / remark are stored in localStorage,
 *     keyed by examId, exactly like the mobile page.
 */
(function () {
  "use strict";

  var MOBILE_RE =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|HarmonyOS/i;

  var DEFAULT_SERIAL = "133910161549592044319";
  var DEFAULT_UNIT_DESC =
    "招生单位说明:本校不发放初试书面成绩单。考生如需初试成绩证明，可自行保存电子成绩。";

  var currentUser = null;
  var toastTimer = null;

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

  function textOf(id) {
    var el = byId(id);
    if (!el) return "";
    return (el.innerText || el.textContent || "").trim();
  }

  function setReadOnly(id, value) {
    var el = byId(id);
    if (el) el.textContent = value == null || value === "" ? "---" : String(value);
  }

  function setField(id, value) {
    var el = byId(id);
    if (el) el.textContent = value == null ? "" : String(value);
  }

  function stripUnitPrefix(text) {
    return String(text || "").replace(/^招生单位说明\s*[:：]\s*/, "");
  }

  function withUnitPrefix(text) {
    var value = String(text || "").trim();
    if (!value) return "";
    return /^招生单位说明\s*[:：]/.test(value) ? value : "招生单位说明:" + value;
  }

  function persistCache() {
    if (!currentUser) return;
    try {
      sessionStorage.setItem("student_data", JSON.stringify(currentUser));
    } catch (error) {
      console.warn("无法更新会话缓存", error);
    }
  }

  function showToast(message, isError) {
    var toast = byId("saveToast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.toggle("is-error", Boolean(isError));
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2200);
  }

  async function saveScores() {
    if (!currentUser || !currentUser.examId) return;

    var payload = {
      examId: currentUser.examId,
      total: textOf("pcTotal"),
      sub1: textOf("pcSub1"),
      sub2: textOf("pcSub2"),
      sub3: textOf("pcSub3"),
      sub4: textOf("pcSub4")
    };

    try {
      var res = await window.requestAppApi("saveScore", payload);
      if (!res || res.code !== 1) {
        showToast((res && res.msg) || "保存失败，请稍后重试", true);
        return;
      }

      currentUser.total = payload.total;
      currentUser.sub1 = payload.sub1;
      currentUser.sub2 = payload.sub2;
      currentUser.sub3 = payload.sub3;
      currentUser.sub4 = payload.sub4;
      persistCache();
      showToast("保存成功");
    } catch (error) {
      console.error("saveScore 请求失败:", error);
      showToast("保存失败，请稍后重试", true);
    }
  }

  function saveLocalInfo() {
    if (!currentUser || !currentUser.examId) return;

    var serialNumber = textOf("pcSerialNumber");
    var unitDesc = withUnitPrefix(textOf("pcUnitDesc"));
    var remark = textOf("pcRemark");

    localStorage.setItem("serialNumber_" + currentUser.examId, serialNumber);
    localStorage.setItem("unitDesc_" + currentUser.examId, unitDesc);
    localStorage.setItem("remark_" + currentUser.examId, remark);

    currentUser.serialNumber = serialNumber;
    currentUser.unitDesc = unitDesc;
    currentUser.remark = remark;
    persistCache();
    showToast("已保存到本地");
  }

  function applyEditableState() {
    var editable =
      currentUser.editable === true ||
      currentUser.editable === 1 ||
      currentUser.editable === "1";

    var fields = [
      "pcSerialNumber",
      "pcTotal",
      "pcSub1",
      "pcSub2",
      "pcSub3",
      "pcSub4",
      "pcUnitDesc",
      "pcRemark"
    ];

    fields.forEach(function (id) {
      var el = byId(id);
      if (!el) return;

      el.classList.add("editable-field");
      el.setAttribute("contenteditable", editable ? "true" : "false");

      if (!editable) {
        el.title = "该字段不可修改";
        return;
      }

      el.addEventListener("blur", function () {
        if (id === "pcSerialNumber" || id === "pcUnitDesc" || id === "pcRemark") {
          saveLocalInfo();
        } else {
          saveScores();
        }
      });
    });
  }

  function fillPage(data) {
    currentUser = Object.assign({}, data);
    currentUser.serialNumber = data.serialNumber || DEFAULT_SERIAL;
    currentUser.unitName = data.unit || "";

    var examId = currentUser.examId;
    var localSerial = localStorage.getItem("serialNumber_" + examId);
    var localUnitDesc = localStorage.getItem("unitDesc_" + examId);
    var localRemark = localStorage.getItem("remark_" + examId);

    var serialNumber = localSerial || currentUser.serialNumber;
    var unitDesc = localUnitDesc || currentUser.unitDesc || DEFAULT_UNIT_DESC;
    var remark = localRemark || currentUser.remark || "无";

    setField("pcSerialNumber", serialNumber);
    setReadOnly("pcName", currentUser.name);
    setReadOnly("pcRegNo", currentUser.idNumber || currentUser.idCard);
    setReadOnly("pcExamNo", currentUser.examId);
    setField("pcTotal", currentUser.total || "0");
    setField("pcSub1", currentUser.sub1 || "");
    setField("pcSub2", currentUser.sub2 || "");
    setField("pcSub3", currentUser.sub3 || "");
    setField("pcSub4", currentUser.sub4 || "");
    setField("pcRemark", remark);
    setField("pcUnitDesc", stripUnitPrefix(unitDesc));

    applyEditableState();
  }

  function backToQuery(event) {
    if (event) event.preventDefault();
    var view = new URLSearchParams(location.search).get("view");
    location.href = "/pc.html" + (view === "pc" ? "?view=pc" : "");
  }

  function init() {
    var back = byId("pcBack");
    if (back) back.addEventListener("click", backToQuery);

    var cache = sessionStorage.getItem("student_data");
    if (!cache) {
      alert("请先进行查询");
      backToQuery();
      return;
    }

    var data;
    try {
      data = JSON.parse(cache);
    } catch (error) {
      console.error("数据解析失败", error);
      alert("数据异常，请重新查询");
      backToQuery();
      return;
    }

    if (!data || !data.examId) {
      alert("数据异常，请重新查询");
      backToQuery();
      return;
    }

    fillPage(data);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
