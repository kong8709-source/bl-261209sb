/* 초안 창 — 아이패드 웹앱 판(본 화면 위에 겹쳐 뜸, iframe). PC 판 draft.js 에서 복사 방식 · 사진 저장 · 닫기만 바꿈.
   draft.html?p=<프로젝트>
   01 도입 → 02 본문(사진 · 설명 · 글) → 마무리 → 태그 → 참고 링크. 그 자리에서 고치기.
   📋 순서대로 복사: 글 → 사진 01 → 글 → 사진 02 … 한 조각씩(네이버는 글 속 사진 데이터를 거부 — 12-09 사용자 시험, clip.js 설명).
   💾 저장 후 닫기: 초안 저장 + Projects\프로젝트\프로젝트_01.jpg… + 프로젝트_초안.txt */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const two = n => String(n).padStart(2, "0");
const PID = new URLSearchParams(location.search).get("p");
const BC = "BroadcastChannel" in window ? new BroadcastChannel("blog-draft") : null;
let P = null, D = null, BASE = null, DIRTY = false, BUSY = false;

function msg(t, cls = "") { const m = $("#dMsg"); m.className = "dmsg " + cls; m.innerHTML = t; }
function setDirty(v) { DIRTY = v; $("#dState").textContent = v ? "● 저장 안 됨" : "저장됨"; $("#dState").className = "badge" + (v ? " dirty" : ""); $("#dSave").disabled = !v || BUSY; }
const isHeic = f => { const ph = (P.photos || []).find(x => x.file === f); return !ph ? null : !!ph.thumb_error; };   // 이름은 PC 판과 같게 둠(= 열 수 없는 사진)
const fit = ta => { ta.style.height = "auto"; ta.style.height = (ta.scrollHeight + 2) + "px"; };

/* ── 그리기 ── */
function render() {
  const ta = (k, v, rows = 2) => `<textarea data-k="${k}" rows="${rows}" spellcheck="false">${esc(v)}</textarea>`;
  let h = `<section class="dcard"><div class="dh">01 · 도입</div>${ta("intro", D.intro, 3)}</section>
    <section class="dcard"><div class="dh">02 · 본문 (사진 ${D.photos.length}장)</div>`;
  D.photos.forEach((x, i) => {
    const heic = isHeic(x.file), gone = heic === null;
    const pic = gone ? `<div class="noimg">사진이 프로젝트에 없습니다<br>(${esc(x.file)})</div>`
      : heic ? `<div class="noimg">열 수 없는 사진 — 미리보기 · 복사 불가<br>네이버에 직접 올려 주세요</div>`
      : `<img src="${Store.thumbUrl(PID, x.file)}" alt="">`;
    h += `<div class="dp" data-i="${i}"><div class="pimg">${pic}<span class="big">${two(x.no)}</span>
        ${heic || gone ? "" : `<button data-act="cpimg">🖼 이 사진 복사</button>`}</div>
      <div><input type="text" class="cap" data-k="caption" value="${esc(x.caption)}" placeholder="사진 설명">${ta("body", x.body, 3)}</div></div>`;
  });
  h += `</section><section class="dcard"><div class="dh">마무리</div>${ta("outro", D.outro, 2)}</section>
    <section class="dcard"><div class="dh">태그 <span class="muted">(띄어쓰기로 구분)</span></div>
      <input type="text" data-k="tags" value="${esc((D.tags || []).map(t => "#" + String(t).replace(/^#/, "")).join(" "))}"></section>`;
  if ((D.links || []).length) h += `<section class="dcard"><div class="dh">참고 링크 <span class="muted">(AI 가 공식 사이트를 열어 썼는지)</span></div><div class="dlinks">${D.links.map(l =>
      `<div>🔗 <a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.url)}</a><span class="st ${/사용/.test(l.status || "") ? "ok" : "no"}">${esc(l.status || "?")}</span>${l.note ? `<span class="nt">${esc(l.note)}</span>` : ""}</div>`).join("")}</div></section>`;
  $("#dBody").innerHTML = h;
  document.querySelectorAll("#dBody textarea").forEach(fit);
}
$("#dBody").addEventListener("input", e => {
  const el = e.target, k = el.dataset.k; if (!k) return;
  const row = el.closest(".dp");
  if (row) D.photos[+row.dataset.i][k] = el.value;
  else if (k === "tags") D.tags = el.value.split(/[\s,]+/).map(s => s.replace(/^#+/, "")).filter(Boolean);
  else D[k] = el.value;
  if (el.tagName === "TEXTAREA") fit(el);
  setDirty(true); stepUi();
});
window.addEventListener("resize", () => document.querySelectorAll("#dBody textarea").forEach(fit));

/* ── 복사 ── */
const opts = () => ({marks: $("#oMarks").checked, tags: $("#oTags").checked, links: $("#oLinks").checked});
/** 복사용 사진(긴 변 1600px PNG) — Promise 를 돌려주고, 복사는 copyImage 가 버튼을 누른 순간에 시작 */
async function imgPng(file) {
  const im = new Image(); im.src = Store.webUrl(PID, file); await im.decode();
  const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
  c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, "image/png"));
}
/* 순서대로 복사 — 누를 때마다 다음 조각(글 또는 사진 한 장)을 복사. 네이버 블로그 앱 본문에 붙여넣은 뒤 다시 누른다. */
let STEP = 0;
const canImg = x => isHeic(x.file) === false;
const pieces = () => DraftText.pieces(D, canImg, opts());
function stepUi() {
  if (!D) return;
  const P = pieces(); if (STEP > P.length) STEP = P.length;
  const next = P[STEP];
  $("#cpSeq").textContent = next ? `📋 순서대로 복사 ${STEP + 1}/${P.length} · ${next.label}` : `✔ 다 복사했습니다 (${P.length}개)`;
  $("#cpSeq").disabled = !next; $("#seqBack").disabled = STEP === 0;
}
const unmark = () => document.querySelectorAll(".dcard,.dp").forEach(e => e.classList.remove("cur"));
function mark(pc) {                                 // 지금 복사한 조각을 화면에서 표시
  document.querySelectorAll(".dcard,.dp").forEach(e => e.classList.remove("cur"));
  let el = null;
  if (pc.type === "img" || /^사진 \d+ 아래/.test(pc.label)) {
    const no = +(pc.x ? pc.x.no : pc.label.match(/\d+/)[0]);
    el = document.querySelector(`.dp[data-i="${D.photos.findIndex(x => x.no === no)}"]`);
  } else el = document.querySelector(".dcard");
  if (el) { el.classList.add("cur"); el.scrollIntoView({block: "center", behavior: "smooth"}); }
}
$("#cpSeq").onclick = async () => {
  if (BUSY) return; const P = pieces(), pc = P[STEP]; if (!pc) return;
  BUSY = true; const b = $("#cpSeq");
  try {
    let ok;
    if (pc.type === "img") { b.textContent = `사진 준비 중…`; ok = (await copyImage(imgPng(pc.x.file), `${PID}_${two(pc.x.no)}.png`)) === "copied"; }
    else ok = await copyText(pc.text);
    if (!ok) { msg(`복사하지 못했습니다(${esc(pc.label)}). 다시 눌러 보세요.`, "bad"); return; }
    mark(pc); STEP++;
    msg(`✔ ${STEP}/${P.length} <b>${esc(pc.label)}</b> 복사됨 → 네이버 블로그 앱 본문 끝에서 <b>붙여넣기</b> 한 뒤 다시 누르세요.` + (STEP === P.length ? " (마지막 조각)" : ""), "ok");
  } catch (e) { msg("복사하지 못했습니다: " + esc(e.message), "bad"); }
  finally { BUSY = false; stepUi(); }
};
$("#seqBack").onclick = () => { if (STEP > 0) { STEP--; stepUi(); unmark(); msg(`한 조각 뒤로 — 다음에 누르면 '${esc(pieces()[STEP].label)}' 을(를) 다시 복사합니다.`); } };
$("#seqReset").onclick = () => { STEP = 0; stepUi(); unmark(); msg("처음부터 — 네이버 새 글 본문을 비우고 시작하세요."); };
["oTags", "oLinks"].forEach(id => $("#" + id).addEventListener("change", stepUi));
$("#cpPlain").onclick = async () => {
  const ok = await copyText(DraftText.plain(D, opts()));
  msg(ok ? "✔ 글만 복사했습니다. 네이버 블로그 앱 본문에 붙여넣고, 사진은 📸 사진 저장으로 내 파일(또는 사진첩)에 저장해 둔 것을 [사진 NN] 자리에 넣으세요." : "복사하지 못했습니다.", ok ? "ok" : "bad");
};
$("#dBody").addEventListener("click", async e => {
  const b = e.target.closest("button[data-act=cpimg]"); if (!b) return;
  const x = D.photos[+b.closest(".dp").dataset.i];
  try {
    const r = await copyImage(imgPng(x.file), `${PID}_${two(x.no)}.png`);
    flash(b, r === "copied" ? "✔ 복사됨 — 붙여넣을 자리에 붙여넣기" : "⬇ 파일로 받았습니다", 2500);
  } catch (err) { flash(b, "복사 실패", 2500); }
});

/* ── 저장 ── */
async function save(force) {
  if (BUSY) return false; BUSY = true;
  try {
    const r = await Store.saveDraft(PID, D, BASE, force);
    D = r.draft; BASE = D.saved; setDirty(false);
    BC && BC.postMessage({pid: PID, draft: D, mtime: r.mtime});
    return true;
  } catch (e) {
    if (e.conflict) {
      BUSY = false;
      if (confirm("다른 초안 창에서 이 초안이 먼저 저장되었습니다.\n지금 화면 내용으로 덮어쓸까요? (취소하면 저장하지 않음)")) return save(true);
      return false;
    }
    msg("저장하지 못했습니다: " + esc(e.message), "bad"); return false;
  } finally { BUSY = false; setDirty(DIRTY); }
}
$("#dSave").onclick = () => save();
$("#dSaveClose").onclick = async () => {
  if (DIRTY && !(await save())) return;
  msg("✔ 저장했습니다.", "ok"); closeMe();
};
function closeMe() { if (window.parent !== window && window.parent.closeDraft) window.parent.closeDraft(); else history.back(); }
$("#dClose").onclick = () => { if (DIRTY && !confirm("저장하지 않은 초안 수정이 있습니다. 저장하지 않고 닫을까요?")) return; DIRTY = false; closeMe(); };

/* 📸 사진 저장 — 초안 사진 순서대로 프로젝트명_01… 파일을 미리 만들어 두고, 누르면 바로 공유 메뉴(사파리는 누른 순간에 열어야 함)
   공유 메뉴에서 '파일에 저장'(내 파일 폴더, 이름 그대로) · 'N개의 이미지 저장'(사진첩, 찍은 날짜 1초 간격 = 번호 순) 중 고른다. 단축어는 안 씀(실기기 12-09) */
let ALBUM = null;
async function prepAlbum() {
  const b = $("#dAlbum"); b.disabled = true; b.textContent = "📸 사진 준비 중…";
  try {
    ALBUM = await Store.exportFiles(PID, D);
    b.disabled = !ALBUM.files.length; b.textContent = `📸 사진 저장 (${ALBUM.files.length}장)`;
    if (ALBUM.missing.length) msg(`없는 사진이 있어 빼고 준비했습니다: ${esc(ALBUM.missing.join(", "))}`, "bad");
    else if (ALBUM.keptOrig && ALBUM.keptOrig.length) msg(`열 수 없는 사진은 원본 그대로 넣었습니다(찍은 날짜를 못 바꿔 사진첩 순서가 어긋날 수 있음): ${esc(ALBUM.keptOrig.join(", "))}`, "bad");
  } catch (e) { b.textContent = "📸 사진 저장"; msg("사진을 준비하지 못했습니다: " + esc(e.message), "bad"); }
}
$("#dAlbum").onclick = async () => {
  if (!ALBUM || !ALBUM.files.length) return;
  const r = await shareFiles(ALBUM.files);
  const names = ALBUM.files.map(f => f.name);
  if (r === "shared") {
    msg(`✔ 공유 메뉴로 보냈습니다: ${esc(names[0])} … ${names.length}장. '파일에 저장'을 골랐다면 내 파일의 그 폴더에, '이미지 저장'을 골랐다면 사진첩 맨 끝에 번호 순서대로 있습니다.`, "ok");
    BC && BC.postMessage({pid: PID, exported: {photos: names, text: ""}});
  } else if (r === "canceled") msg("공유를 취소했습니다.");
  else if (r === "unsupported") {                    // 공유 메뉴가 없는 브라우저(PC 시험 등) → 파일로 받기
    for (const f of ALBUM.files) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    msg(`이 브라우저는 공유 메뉴가 없어 파일로 받았습니다(${names.length}장).`, "ok");
    window.__album = names;
  } else msg("공유하지 못했습니다: " + esc(r), "bad");
};
window.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (DIRTY) save(); } });
window.addEventListener("beforeunload", e => { if (DIRTY) { e.preventDefault(); e.returnValue = ""; } });

/* ── 시작 ── */
(async () => {
  if (!PID) { $("#dBody").innerHTML = `<div class="hint">프로젝트가 지정되지 않았습니다.</div>`; return; }
  document.title = "초안 — " + PID; $("#dTitle").textContent = PID;
  try { P = (await Store.get(PID)).project; }
  catch (e) { $("#dBody").innerHTML = `<div class="hint">⚠ ${esc(e.message)}</div>`; return; }
  if (!P.draft) { $("#dBody").innerHTML = `<div class="hint">이 프로젝트에는 아직 초안이 없습니다.<br>본 창에서 ✍ 글쓰기로 초안을 만드세요.</div>`; document.querySelectorAll(".drow button").forEach(b => b.disabled = true); return; }
  D = P.draft; BASE = D.saved || null;
  D.photos.forEach(x => { if (!x.file && P.photos[x.no - 1]) x.file = P.photos[x.no - 1].file; });
  const by = {chat: "① AI 무료 반자동", anthropic: "② Anthropic API", gemini: "③ Gemini API"}[D.provider] || D.provider || "";
  $("#dMeta").textContent = [D.template, by, (D.created || "").slice(0, 16).replace("T", " ")].filter(Boolean).join(" · ");
  render(); setDirty(false); stepUi(); prepAlbum();
})();
