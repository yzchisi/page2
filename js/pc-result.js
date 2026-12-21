/**
 * Desktop result page behaviour.
 *
 * Mirrors the mobile page's inline-editing logic:
 *   - `editable` from the D1 row decides whether fields can be changed.
 *   - total / sub1..sub4 are written back through saveScore when `saveToDb`
 *     is 1 (default); when `saveToDb` is 0 they are kept in localStorage only.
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

  /* 斜向重复水印：内容取 D1 的报考单位（unit），与手机端保持一致 */
  function renderWatermark() {
    var container = byId("pcWatermark");
    if (!container) return;

    container.innerHTML = "";

    var unitName =
      currentUser && currentUser.unit ? String(currentUser.unit).trim() : "";
    if (!unitName) return;

    var width = container.clientWidth || 1180;
    var height = container.clientHeight || 510;

    // 按目标截图校准：6 列 × 3 行，列距 195.7，行距 155
    var startX = 31;
    var startY = 60.5;
    var spacingX = 195.7;
    var spacingY = 155;
    var cols = Math.floor((width - startX) / spacingX) + 1;
    var rows = Math.floor((height - startY) / spacingY) + 1;

    // 单位名称较长时自动缩小字号，避免相邻水印叠在一起
    var fontSize = Math.min(
      22,
      Math.max(13, Math.floor(190 / Math.max(4, unitName.length)))
    );

    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var item = document.createElement("div");
        item.className = "pc-watermark-item";
        item.style.left = startX + c * spacingX + "px";
        item.style.top = startY + r * spacingY + "px";
        item.style.fontSize = fontSize + "px";
        item.textContent = unitName;
        container.appendChild(item);
      }
    }
  }

  function withUnitPrefix(text) {
    var value = String(text || "").trim();
    if (!value) return "";
    return /^招生单位说明\s*[:：]/.test(value) ? value : "招生单位说明:" + value;
  }

  var SCORE_KEYS = ["total", "sub1", "sub2", "sub3", "sub4"];

  function isLocalOnlyScore(user) {
    return (
      !!user &&
      (user.saveToDb === 0 || user.saveToDb === "0" || user.saveToDb === false)
    );
  }

  function isDbSaveMode(user) {
    return (
      !!user &&
      (user.saveToDb === 1 || user.saveToDb === "1" || user.saveToDb === true)
    );
  }

  function getLocalScores(examId) {
    try {
      var raw = localStorage.getItem("scores_" + examId);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (error) {
      console.warn("读取本地成绩失败", error);
      return null;
    }
  }

  function setLocalScores(examId, scores) {
    try {
      localStorage.setItem("scores_" + examId, JSON.stringify(scores));
    } catch (error) {
      console.warn("保存本地成绩失败", error);
    }
  }

  function clearLocalScores(examId) {
    try {
      localStorage.removeItem("scores_" + examId);
    } catch (error) {
      console.warn("清理本地成绩失败", error);
    }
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

  function saveScoresLocally(payload) {
    setLocalScores(currentUser.examId, {
      total: payload.total,
      sub1: payload.sub1,
      sub2: payload.sub2,
      sub3: payload.sub3,
      sub4: payload.sub4
    });
    SCORE_KEYS.forEach(function (key) {
      currentUser[key] = payload[key];
    });
    currentUser.saveToDb = 0;
    persistCache();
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

    // saveToDb = 0：只保存在本浏览器，不请求保存接口、不写数据库
    if (isLocalOnlyScore(currentUser)) {
      saveScoresLocally(payload);
      return;
    }

    try {
      var res = await window.requestAppApi("saveScore", payload);
      if (!res || res.code !== 1) {
        // 兜底：即使前端拿到的旧数据没有 saveToDb，只要后端明确说“只保存在本地”，
        // 就直接存本地，不弹错误提示。
        if (
          res &&
          res.msg === "该成绩仅保存在本地，无法写入数据库"
        ) {
          saveScoresLocally(payload);
          return;
        }
        showToast((res && res.msg) || "保存失败，请稍后重试", true);
        return;
      }

      currentUser.total = payload.total;
      currentUser.sub1 = payload.sub1;
      currentUser.sub2 = payload.sub2;
      currentUser.sub3 = payload.sub3;
      currentUser.sub4 = payload.sub4;
      persistCache();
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

    // saveToDb = 0 时，本浏览器里改过的分数覆盖数据库返回值；
    // saveToDb = 1 时以数据库为准，并清掉旧的本地成绩避免以后切回 0 时冒出旧值。
    // 若接口未返回 saveToDb（旧接口/缓存），只要本地已有成绩就按本地显示。
    var localScores = getLocalScores(examId);
    if (isLocalOnlyScore(currentUser) || (!isDbSaveMode(currentUser) && localScores)) {
      if (localScores) {
        SCORE_KEYS.forEach(function (key) {
          if (typeof localScores[key] === "string") {
            currentUser[key] = localScores[key];
          }
        });
      }
    } else if (isDbSaveMode(currentUser)) {
      clearLocalScores(examId);
    }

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

    renderWatermark();
    applyEditableState();
  }

  function backToQuery(event) {
    if (event) event.preventDefault();
    var view = new URLSearchParams(location.search).get("view");
    location.href = "/pc.html" + (view === "pc" ? "?view=pc" : "");
  }

  // 窗口尺寸变化时重算水印密度
  var watermarkTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(watermarkTimer);
    watermarkTimer = setTimeout(renderWatermark, 200);
  });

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

    try {
      fillPage(data);
    } finally {
      // 数据填好后撤掉首帧隐藏，避免从查询页跳转时闪出 "---" 占位内容
      document.body.classList.remove("is-hydrating");
    }
  }

  // 本脚本位于 </body> 之前，DOM 已就绪，直接同步执行，
  // 让成绩在浏览器首次绘制前就填好，而不是等 DOMContentLoaded 之后。
  init();
})();
