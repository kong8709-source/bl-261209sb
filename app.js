/* 블로그 초안 프로그램 — 화면 (아이패드 웹앱 판: PC 판 app.js 에서 사진 선택 · 초안 창(겹친 화면) · 목록 서랍 · 안내 문구만 바꿈)
   1단계: 사진 선택 · 프로젝트 목록 · 이름 수정 · 삭제
   2단계: 사진 끌어서 순서 바꾸기(마우스 · 터치) · 빼기 · 추가 / 템플릿 입력 / 공식 사이트 링크 / 저장
   저장·파일 작업은 Store(store_pc.js) 를 통해서만 한다 → 아이패드 웹앱에서 Store 만 바꿔 끼움. */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
let PROJECTS = [], CUR = null, CURP = null, MTIME = null, DIRTY = false, BUSY = false;
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const two = n => String(n).padStart(2, "0");

/* ── 공용 창 ── */
function modal(html) { $("#modalBox").className = "box"; $("#modalBox").innerHTML = html; $("#modal").hidden = false; }
function closeModal() { $("#modal").hidden = true; $("#modalBox").className = "box"; $("#modalBox").innerHTML = ""; }
function alertBox(title, msg) {
  modal(`<h3>${esc(title)}</h3><p>${msg}</p><div class="btns"><button class="primary" id="mOk">확인</button></div>`);
  $("#mOk").onclick = closeModal; $("#mOk").focus();
}
/** 선택 창 → 누른 버튼의 값(취소·Esc 는 null) */
function choose(title, msg, buttons) {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3><p>${msg}</p><div class="btns">${buttons.map((b, i) =>
      `<button data-i="${i}" class="${b.cls || ""}">${esc(b.text)}</button>`).join("")}</div>`);
    $("#modalBox .btns").onclick = e => { const b = e.target.closest("button"); if (!b) return; closeModal(); res(buttons[+b.dataset.i].value); };
    $("#modal").onkeydown = e => { if (e.key === "Escape") { closeModal(); res(null); } };
    $("#modalBox .btns button:last-child").focus();
  });
}
/** 이름 입력 창. onOk(name) 이 오류를 던지면 창에 표시하고 그대로 둔다. */
function nameBox({title, desc, value, placeholder, okText}, onOk) {
  modal(`<h3>${esc(title)}</h3>${desc || ""}
    <input type="text" id="mName" value="${esc(value || "")}" placeholder="${esc(placeholder || "")}" maxlength="80">
    <div class="err" id="mErr"></div>
    <div class="btns"><button id="mCancel">취소</button><button class="primary" id="mOk">${esc(okText || "확인")}</button></div>`);
  const inp = $("#mName"); inp.focus(); inp.select();
  const go = async () => {
    $("#mOk").disabled = true; $("#mErr").textContent = "";
    try { await onOk(inp.value.trim()); }
    catch (e) { $("#mErr").textContent = e.message; $("#mOk").disabled = false; inp.focus(); }
  };
  $("#mOk").onclick = go; $("#mCancel").onclick = closeModal;
  inp.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) go(); if (e.key === "Escape") closeModal(); };
}
function progressBox(title) {
  modal(`<h3>${esc(title)}</h3><div class="prog"><i id="pBar"></i></div><div class="muted" id="pMsg">준비 중</div>`);
  return (d, t, m) => { const b = $("#pBar"); if (!b) return; b.style.width = (t ? Math.round(d / t * 100) : 0) + "%"; $("#pMsg").textContent = m || ""; };
}

/* ── 저장 상태 ── */
function setDirty(v) {
  DIRTY = v;
  const s = $("#saveState"); s.textContent = !CURP ? "" : v ? "● 저장 안 됨" : "저장됨"; s.className = "badge" + (v ? " dirty" : "");
  $("#saveBtn").disabled = !CURP || !v || BUSY; $("#revertBtn").hidden = !v;
  $("#writeBtn").disabled = !CURP || !CURP.photos.length || BUSY;
  $("#draftBtn").hidden = !(CURP && CURP.draft);
}
const markDirty = () => setDirty(true);
/** 저장 안 한 내용이 있으면 물어본다 → 계속해도 되면 true */
async function confirmLeave() {
  if (!DIRTY) return true;
  const v = await choose("저장하지 않은 내용이 있습니다", `<b>${esc(CUR)}</b> 의 바뀐 내용(사진 순서 · 템플릿 입력)을 저장할까요?`,
    [{text: "취소", value: null}, {text: "저장 안 함", value: "discard"}, {text: "저장", value: "save", cls: "primary"}]);
  if (v === "save") return await save();
  if (v === "discard") { setDirty(false); return true; }
  return false;
}
async function save(force) {
  if (!CURP || BUSY) return false;
  try {
    const r = await Store.save(CUR, CURP, MTIME, force);
    MTIME = r.mtime; CURP = r.project; setDirty(false);
    const p = PROJECTS.find(x => x.id === CUR);
    if (p) { p.count = CURP.photos.length; p.cover = CURP.photos[0]?.file || null; renderList(); }
    return true;
  } catch (e) {
    if (e.conflict) {
      const v = await choose("다른 곳에서 먼저 저장되었습니다", "이 프로젝트가 다른 창에서 바뀌었습니다. 어떻게 할까요?",
        [{text: "취소", value: null}, {text: "파일 내용 다시 불러오기", value: "reload"}, {text: "지금 화면으로 덮어쓰기", value: "force", cls: "primary"}]);
      if (v === "force") return save(true);
      if (v === "reload") { setDirty(false); await showProject(CUR); }
      return false;
    }
    alertBox("저장하지 못했습니다", esc(e.message)); return false;
  }
}

/* ── 목록 ── */
async function loadList(select) {
  PROJECTS = await Store.list();
  $("#projCount").textContent = PROJECTS.length ? `(${PROJECTS.length})` : "";
  if (select !== undefined) CUR = select;
  if (CUR && !PROJECTS.some(p => p.id === CUR)) CUR = null;
  renderList();
  await showProject(CUR);
}
function renderList() {
  const el = $("#projList");
  if (!PROJECTS.length) { el.innerHTML = `<div class="empty">아직 프로젝트가 없습니다.<br>위의 <b>📷 사진 선택하기</b>로 시작하세요.</div>`; return; }
  el.innerHTML = PROJECTS.map(p => `
    <div class="proj ${p.id === CUR ? "on" : ""}" data-id="${esc(p.id)}">
      ${p.cover ? `<img src="${Store.thumbUrl(p.id, p.cover)}" alt="">` : `<img alt="">`}
      <div class="nm"><b title="${esc(p.name)}">${esc(p.name)}</b><small>사진 ${p.count}장${p.error ? " · ⚠ 읽기 오류" : ""}</small></div>
      <button data-act="rename" title="이름 수정">✎</button>
      <button data-act="delete" title="삭제(휴지통)">🗑</button>
    </div>`).join("");
}
$("#projList").onclick = async e => {
  const row = e.target.closest(".proj"); if (!row || BUSY) return;
  const id = row.dataset.id, act = e.target.closest("button")?.dataset.act;
  if (act === "rename") return renameProject(id);
  if (act === "delete") return deleteProject(id);
  if (id === CUR || !(await confirmLeave())) return;
  CUR = id; (sessionStorage.setItem("cur", id), localStorage.setItem("blog.cur", id)); renderList(); showProject(id); closeDrawer();
};

/* ── 프로젝트 열기 ── */
async function showProject(id) {
  setDirty(false);
  if (!id) {
    CURP = null; MTIME = null; $("#projTitle").textContent = "프로젝트를 고르세요"; $("#projStat").textContent = "";
    $("#photoGrid").innerHTML = `<div class="hint" style="grid-column:1/-1">왼쪽에서 프로젝트를 고르거나<br><b>📷 사진 선택하기</b>로 새로 시작하세요.</div>`;
    $("#tplSel").disabled = true; $("#addBtn").hidden = true;
    $("#tplBody").innerHTML = `<div class="hint" style="height:100%">프로젝트를 고르면 템플릿 입력 칸이 나옵니다.</div>`;
    setDirty(false); return;
  }
  try { const r = await Store.get(id); CURP = r.project; MTIME = r.mtime; }
  catch (e) { CURP = null; $("#photoGrid").innerHTML = `<div class="hint" style="grid-column:1/-1">⚠ ${esc(e.message)}</div>`; return; }
  CURP.fields = CURP.fields || {}; CURP.links = CURP.links || {on: false, urls: []};
  if (!TEMPLATES[CURP.template]) CURP.template = "제품설명";
  $("#projTitle").textContent = id; $("#addBtn").hidden = false;
  $("#tplSel").disabled = false; $("#tplSel").value = CURP.template;
  renderPhotos(); renderForm(); setDirty(false);
}

/* HEIC 는 PC 에서 변환하지 않는다(보안 경보 방지 결정) → 들어오면 안내만 */
function heicNote(list) {
  const n = (list || []).filter(p => p.thumb_error).length;
  if (n) alertBox("미리보기를 만들지 못한 사진", `사진 ${n}장은 이 기기에서 열지 못해 미리보기를 만들지 않았습니다(사본은 저장됨, 순서 바꾸기는 가능).<br>
    AI 글쓰기에는 보내지 않습니다. 사진첩에서 다시 고르거나 JPG 사진을 쓰세요.`);
}

/* ── 사진 ── */
function renderPhotos() {
  const ph = CURP.photos, bad = ph.filter(p => p.thumb_error).length;
  $("#projStat").textContent = `사진 ${ph.length}장` + (bad ? ` · 미리보기 없음 ${bad}장` : "");
  $("#photoGrid").innerHTML = ph.map((p, i) => `
    <div class="ph" data-i="${i}" title="${esc(p.file)}${p.taken ? " · " + esc(p.taken) : ""}&#10;끌어서 순서 바꾸기 · 두 번 눌러 크게 보기">
      <img src="${Store.thumbUrl(CUR, p.file)}" alt="" draggable="false" loading="lazy">
      <span class="no">${two(i + 1)}</span>
      <button class="rm" data-act="rm" title="이 사진 빼기">✕</button>
      ${p.thumb_error ? `<span class="warn">${esc(p.thumb_error.toUpperCase())} 미리보기 불가</span>` : `<span class="fn">${esc(p.file)}</span>`}
    </div>`).join("") || `<div class="hint" style="grid-column:1/-1">사진이 없습니다. 위의 <b>＋ 사진 추가</b>로 넣으세요.</div>`;
}
$("#photoGrid").addEventListener("click", e => {
  const b = e.target.closest("button[data-act=rm]"); if (!b || BUSY) return;
  CURP.photos.splice(+b.closest(".ph").dataset.i, 1); renderPhotos(); markDirty();
});
$("#photoGrid").addEventListener("dblclick", e => {
  const c = e.target.closest(".ph"); if (!c) return;
  const p = CURP.photos[+c.dataset.i]; if (p.thumb_error) return;
  modal(`<h3>${two(+c.dataset.i + 1)} · ${esc(p.file)}</h3><img class="big" src="${Store.photoUrl(CUR, p.file)}" alt="">
    <div class="btns"><button class="primary" id="mOk">닫기</button></div>`);
  $("#modalBox").classList.add("wide"); $("#mOk").onclick = closeModal;
});

/* 끌어서 순서 바꾸기 — 마우스는 바로, 터치는 길게 누른 뒤(그냥 밀면 화면 스크롤) */
const Drag = (() => {
  let st = null;
  const grid = () => $("#photoGrid");
  function targetAt(x, y) {
    const el = document.elementFromPoint(x, y)?.closest?.(".ph");
    if (!el || !grid().contains(el)) return null;
    const r = el.getBoundingClientRect(), i = +el.dataset.i;
    return {el, at: x < r.left + r.width / 2 ? i : i + 1, side: x < r.left + r.width / 2 ? "L" : "R"};
  }
  function begin(x, y) {
    st.active = true; st.card.classList.add("dragging");
    const g = st.card.cloneNode(true); g.className = "ph ghost"; g.style.width = st.card.offsetWidth + "px";
    document.body.appendChild(g); st.ghost = g; move(x, y);
  }
  function move(x, y) {
    st.ghost.style.left = (x - st.card.offsetWidth / 2) + "px"; st.ghost.style.top = (y - 30) + "px";
    document.querySelectorAll(".ph.dropL,.ph.dropR").forEach(e => e.classList.remove("dropL", "dropR"));
    const t = targetAt(x, y); st.to = t ? t.at : null;
    if (t && t.el !== st.card) t.el.classList.add("drop" + t.side);
    const r = grid().getBoundingClientRect();                     // 가장자리 가까이 가면 자동 스크롤
    if (y < r.top + 40) grid().scrollTop -= 14; else if (y > r.bottom - 40) grid().scrollTop += 14;
  }
  function end() {
    if (!st) return;
    clearTimeout(st.timer);
    if (st.active) {
      st.ghost.remove(); st.card.classList.remove("dragging");
      document.querySelectorAll(".ph.dropL,.ph.dropR").forEach(e => e.classList.remove("dropL", "dropR"));
      if (st.to != null) {
        const from = st.from; let to = st.to; if (to > from) to--;
        if (to !== from) { const [m] = CURP.photos.splice(from, 1); CURP.photos.splice(to, 0, m); renderPhotos(); markDirty(); }
      }
    }
    st = null;
  }
  const g = grid();
  g.addEventListener("pointerdown", e => {
    if (e.pointerType === "touch" || e.button !== 0 || BUSY) return;
    const c = e.target.closest(".ph"); if (!c || e.target.closest("button")) return;
    st = {card: c, from: +c.dataset.i, x: e.clientX, y: e.clientY, active: false};
  });
  window.addEventListener("pointermove", e => {
    if (!st || e.pointerType === "touch") return;
    if (!st.active && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 6) begin(e.clientX, e.clientY);
    if (st.active) { move(e.clientX, e.clientY); e.preventDefault(); }
  });
  window.addEventListener("pointerup", e => { if (e.pointerType !== "touch") end(); });
  g.addEventListener("touchstart", e => {
    const c = e.target.closest(".ph"); if (!c || e.target.closest("button") || BUSY || e.touches.length > 1) return;
    const t = e.touches[0];
    st = {card: c, from: +c.dataset.i, x: t.clientX, y: t.clientY, active: false};
    st.timer = setTimeout(() => { if (st) { begin(st.x, st.y); navigator.vibrate?.(15); } }, 350);
  }, {passive: true});
  g.addEventListener("touchmove", e => {
    if (!st) return; const t = e.touches[0];
    if (!st.active) { if (Math.hypot(t.clientX - st.x, t.clientY - st.y) > 10) { clearTimeout(st.timer); st = null; } return; }
    e.preventDefault(); move(t.clientX, t.clientY);
  }, {passive: false});
  g.addEventListener("touchend", end); g.addEventListener("touchcancel", end);
  g.addEventListener("contextmenu", e => { if (st) e.preventDefault(); });
  return {targetAt};
})();

$("#addBtn").onclick = async () => {
  if (!CURP || BUSY) return;
  let photos;
  try {
    const pick = Store.pickPhotos();                 // 아이패드: 누른 그 순간에 사진첩을 열어야 함
    modal(`<h3>＋ 사진 추가</h3><p>사진첩에서 추가할 사진을 고르세요.</p><div class="btns"><button id="mPickX">닫기</button></div>`);
    $("#mPickX").onclick = () => Store._cancelPick && Store._cancelPick();
    photos = await pick;
  } catch (e) { return alertBox("사진 선택 실패", esc(e.message)); }
  if (!photos || !photos.length) return closeModal();
  BUSY = true; setDirty(DIRTY);
  const prog = progressBox(`사진 ${photos.length}장 추가 중…`);
  try {
    const added = await Store.addPhotos(CUR, photos, prog);
    CURP.photos.push(...added); closeModal(); renderPhotos(); BUSY = false; markDirty(); heicNote(added);
    $("#photoGrid").scrollTop = $("#photoGrid").scrollHeight;
  } catch (e) { BUSY = false; setDirty(DIRTY); closeModal(); alertBox("사진을 추가하지 못했습니다", esc(e.message)); }
};

/* ── 템플릿 ── */
function fieldsOf(tpl) { return (CURP.fields[tpl] = CURP.fields[tpl] || {}); }
function renderForm() {
  const tpl = CURP.template, F = fieldsOf(tpl), L = CURP.links;
  const row = (label, inner) => `<div class="frow"><label>${esc(label)}</label><div class="fin">${inner}</div></div>`;
  let h = TEMPLATES[tpl].map(f => {
    const v = F[f.k];
    if (f.type === "line") return row(f.k, `<input type="text" data-k="${esc(f.k)}" value="${esc(v || "")}" placeholder="${esc(f.ph || "")}">`);
    if (f.type === "area") return row(f.k, `<textarea data-k="${esc(f.k)}" rows="${f.rows}" style="height:${f.rows * 1.55 + .9}em" placeholder="${esc(f.ph || "")}">${esc(v || "")}</textarea>`);
    if (f.type === "rating") return row(f.k, `<span class="rating"><input type="number" data-k="${esc(f.k)}" min="0" max="5" step="0.5" value="${esc(v ?? "")}"> / 5</span>`);
    if (f.type === "tags") {
      const tags = Array.isArray(v) && v.length ? v : [""];
      return row(f.k, `<div class="multi" data-multi="tags" data-k="${esc(f.k)}">${tags.map((t, i) =>
        `<div class="mrow"><input type="text" data-i="${i}" value="${esc(t)}" placeholder="태그 (# 없이)">
          <button data-op="add" title="칸 추가">＋</button><button data-op="del" title="이 칸 지우기">－</button></div>`).join("")}</div>`);
    }
    return "";
  }).join("");
  const urls = L.urls && L.urls.length ? L.urls : [""];
  h += `<div class="frow linkrow"><label>공식 사이트<br>정보 보태기</label><div class="fin">
      <label class="radio"><input type="radio" name="linkOn" value="off" ${L.on ? "" : "checked"}> 끄기</label>
      <label class="radio"><input type="radio" name="linkOn" value="on" ${L.on ? "checked" : ""}> 켜기</label>
      <span class="muted">켜면 AI 가 글을 쓸 때 아래 링크(공식 사이트)의 정보만 보탭니다. 모든 템플릿에 공통.</span>
      ${L.on ? `<div class="multi" data-multi="links">${urls.map((u, i) =>
        `<div class="mrow"><input type="url" data-i="${i}" value="${esc(u)}" placeholder="https://공식 사이트 주소">
          <button data-op="add" title="링크 칸 추가">＋</button><button data-op="del" title="이 링크 지우기">－</button></div>`).join("")}
        <div class="lwarn" id="linkWarn"></div></div>` : ""}
    </div></div>`;
  $("#tplBody").innerHTML = h;
  checkLinks();
}
function checkLinks() {
  const w = $("#linkWarn"); if (!w) return;
  const bad = (CURP.links.urls || []).filter(u => u && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(u.trim()));
  w.textContent = bad.length ? `⚠ 주소 형식 확인: ${bad.join(", ")} (https:// 로 시작하는 전체 주소)` : "";
}
$("#tplSel").onchange = e => { CURP.template = e.target.value; renderForm(); markDirty(); };
$("#tplBody").addEventListener("input", e => {
  const t = e.target, tpl = CURP.template;
  const m = t.closest("[data-multi]");
  if (m) {
    const list = m.dataset.multi === "links" ? (CURP.links.urls = CURP.links.urls || []) : (fieldsOf(tpl)[m.dataset.k] = fieldsOf(tpl)[m.dataset.k] || []);
    while (list.length <= +t.dataset.i) list.push("");
    list[+t.dataset.i] = t.value; if (m.dataset.multi === "links") checkLinks();
  } else if (t.name === "linkOn") {
    CURP.links.on = t.value === "on"; renderForm();
  } else if (t.dataset.k) {
    fieldsOf(tpl)[t.dataset.k] = t.type === "number" ? (t.value === "" ? "" : Math.max(0, Math.min(5, +t.value))) : t.value;
  } else return;
  markDirty();
});
$("#tplBody").addEventListener("change", e => {          // 라디오는 change 로 온다
  if (e.target.name === "linkOn") { CURP.links.on = e.target.value === "on"; renderForm(); markDirty(); }
  if (e.target.type === "number" && e.target.dataset.k) { const v = fieldsOf(CURP.template)[e.target.dataset.k]; e.target.value = v ?? ""; }
});
$("#tplBody").addEventListener("click", e => {
  const b = e.target.closest("button[data-op]"); if (!b) return;
  const m = b.closest("[data-multi]"), i = +b.parentElement.querySelector("input").dataset.i;
  const isLink = m.dataset.multi === "links";
  let list = isLink ? (CURP.links.urls = CURP.links.urls || []) : (fieldsOf(CURP.template)[m.dataset.k] = fieldsOf(CURP.template)[m.dataset.k] || []);
  const n = m.querySelectorAll(".mrow").length; while (list.length < n) list.push("");
  if (b.dataset.op === "add") list.splice(i + 1, 0, "");
  else { list.splice(i, 1); if (!list.length) list.push(""); }
  renderForm(); markDirty();
  const inputs = (isLink ? $("[data-multi=links]") : $(`[data-multi][data-k="${CSS.escape(m.dataset.k)}"]`))?.querySelectorAll("input");
  inputs?.[b.dataset.op === "add" ? i + 1 : Math.max(0, i - 1)]?.focus();
});

/* ── 사진 선택하기 → 이름 → 만들기 ── */
$("#pickBtn").onclick = async () => {
  if (BUSY) return;
  if (DIRTY) { await confirmLeave(); if (!DIRTY) flash($("#pickBtn"), "📷 한 번 더 눌러 사진 고르기", 2500); return; }   // 아이패드: 물어본 뒤에는 버튼을 다시 눌러야 사진첩이 열림
  closeDrawer();
  const btn = $("#pickBtn"); btn.disabled = true;
  let photos = [];
  try {
    const pick = Store.pickPhotos();                 // 누른 그 순간에 사진첩 열기
    modal(`<h3>📷 사진 선택하기</h3><p>사진첩에서 사진을 고르세요(여러 장 선택 가능).</p><div class="btns"><button id="mPickX">닫기</button></div>`);
    $("#mPickX").onclick = () => Store._cancelPick && Store._cancelPick();
    photos = await pick;
  } catch (e) { btn.disabled = false; return alertBox("사진 선택 실패", esc(e.message)); }
  btn.disabled = false;
  if (!photos || !photos.length) return closeModal();
  const names = photos.slice(0, 8).map(f => esc(f.name || String(f).split(/[\\/]/).pop())).join(", ") + (photos.length > 8 ? ` 외 ${photos.length - 8}장` : "");
  nameBox({title: `사진 ${photos.length}장을 골랐습니다`, okText: "확인",
           desc: `<div class="thumbs">${names}</div><p style="margin-bottom:6px">프로젝트 이름 <span class="muted">(비워 두면 ${today()} 로 저장)</span></p>`,
           placeholder: today()},
    async name => {
      await Store.checkName(name);                 // 이미 있는 이름이면 여기서 오류 → 이름 창에 표시
      const prog = progressBox("프로젝트 만드는 중…");
      try {
        const id = await Store.create(name, photos, prog);
        closeModal(); (sessionStorage.setItem("cur", id), localStorage.setItem("blog.cur", id)); await loadList(id); if (CURP) heicNote(CURP.photos);
      } catch (e) {
        closeModal(); await loadList();
        alertBox("프로젝트를 만들지 못했습니다", esc(e.message));
      }
    });
};

/* ── 이름 수정 · 삭제 ── */
async function renameProject(id) {
  if (id === CUR && !(await confirmLeave())) return;
  nameBox({title: "프로젝트 이름 수정", value: id, okText: "바꾸기",
           desc: `<p class="muted">사진 앨범으로 저장할 때 쓰는 이름(이름_01…)도 이 이름으로 바뀝니다. 이미 만든 사진첩 앨범 이름은 그대로입니다.</p>`},
    async name => {
      if (!name) throw new Error("이름을 입력하세요.");
      const nid = await Store.rename(id, name);
      closeModal(); if (CUR === id) { CUR = nid; (sessionStorage.setItem("cur", nid), localStorage.setItem("blog.cur", nid)); }
      await loadList();
    });
}
function deleteProject(id) {
  const p = PROJECTS.find(x => x.id === id);
  modal(`<h3>🗑 프로젝트 삭제</h3><p><b>${esc(id)}</b> (사진 ${p ? p.count : 0}장)</p><p>${Store.deleteNote}</p>
    <div class="err" id="mErr"></div>
    <div class="btns"><button id="mCancel">취소</button><button class="danger" id="mOk">삭제</button></div>`);
  $("#mCancel").onclick = closeModal; $("#mCancel").focus();
  $("#mOk").onclick = async () => {
    $("#mOk").disabled = true;
    try {
      await Store.remove(id); closeModal();
      if (CUR === id) { CUR = null; DIRTY = false; (sessionStorage.removeItem("cur"), localStorage.removeItem("blog.cur")); }
      await loadList();
    } catch (e) { $("#mErr").textContent = e.message; $("#mOk").disabled = false; }
  };
}

/* ── 저장 버튼 · 단축키 · 창 닫기 ── */
$("#saveBtn").onclick = () => save();
$("#revertBtn").onclick = async () => {
  const v = await choose("되돌리기", "저장하지 않은 바뀐 내용을 버리고 마지막으로 저장한 상태로 돌아갈까요?",
    [{text: "취소", value: null}, {text: "되돌리기", value: "y", cls: "danger"}]);
  if (v) await showProject(CUR);
};
window.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (DIRTY) save(); }
});
window.addEventListener("beforeunload", e => { if (DIRTY) { e.preventDefault(); e.returnValue = ""; } });

/* ── 초안 창(5단계) — 새 창. 초안 창이 저장하면 알려 줌 → 이 창의 초안 · 저장 기준 시각을 맞춘다 ── */
/* 아이패드: 홈 화면 웹앱에서 새 창은 사파리로 열려 저장소가 달라진다 → 같은 화면 위에 겹쳐 띄움(iframe, 같은 저장소) */
function openDraft(pid) {
  $("#draftFrame").src = Store.draftUrl(pid); $("#draftLayer").hidden = false; document.body.classList.add("drafting");
}
window.closeDraft = () => { $("#draftLayer").hidden = true; $("#draftFrame").src = "about:blank"; document.body.classList.remove("drafting"); };
$("#draftBtn").onclick = () => { if (CUR) openDraft(CUR); };
function onDraftMsg(m) {
  if (!m || m.pid !== CUR || !CURP) return;
  if (m.draft) CURP.draft = m.draft;            // 이 창에서 저장해도 초안을 옛것으로 덮지 않게
  if (m.mtime) MTIME = m.mtime;                 // 초안 창의 저장 때문에 '다른 곳에서 저장됨'이 뜨지 않게
  setDirty(DIRTY);
  if (m.exported) {
    const n = m.exported.photos.length;
    $("#saveState").textContent = `초안 · 순서 사진 ${n}장 저장됨`; $("#saveState").className = "badge";
  }
}
if ("BroadcastChannel" in window) new BroadcastChannel("blog-draft").onmessage = e => onDraftMsg(e.data);

/* ── 세로 화면: 프로젝트 목록 서랍 ── */
function closeDrawer() { document.body.classList.remove("drawer"); $("#drawerShade").hidden = true; }
$("#drawerBtn").onclick = () => { const on = !document.body.classList.contains("drawer"); document.body.classList.toggle("drawer", on); $("#drawerShade").hidden = !on; };
$("#drawerShade").onclick = closeDrawer;

/* ── 시작 ── */
$("#hdrNote").textContent = Store.kind === "pc" ? "이 PC 안에서만 동작" : "이 기기 안에만 저장";
const STANDALONE = window.navigator.standalone || matchMedia("(display-mode: standalone)").matches;
if (!STANDALONE && Store.kind === "ipad") $("#hdrNote").textContent = "⚠ 홈 화면 아이콘으로 여세요(사파리 탭으로 쓰면 저장 내용이 지워질 수 있음)";
Store.persist && Store.persist().catch(() => {});
loadList(sessionStorage.getItem("cur") || localStorage.getItem("blog.cur") || undefined).catch(e => alertBox("저장소를 열지 못했습니다", esc(e.message)));
