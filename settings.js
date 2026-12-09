/* ⚙ 설정 — 아이패드 웹앱 판(PC 판에서: 지침 다시 만들기 대신 안내, 키 보관 설명, 진행 기록 보기 · 공유 · 지우기, 저장 용량 추가)
   (3단계: 글쓰기 지침 보기 · 직접 수정 · 처음 지침으로 되돌리기 · 지침 다시 만들기)
   API 키 · 진행 기록은 6 · 7단계에서 이 창에 붙인다. */
const GTAB = {fixed: "고정 규칙", style: "말투 분석", ai: "AI 키 · 진행 기록", store: "저장 공간"};

async function openSettings(tab = "fixed") {
  let G;
  try { G = await Store.getGuide(); } catch (e) { return alertBox("지침을 읽지 못했습니다", esc(e.message)); }
  const E = {fixed: G.fixed, style: G.style};             // 고치는 중인 내용
  const changed = () => E.fixed !== G.fixed || E.style !== G.style;
  modal(`<h3>⚙ 설정</h3>
    <div class="wbody"><p class="muted" id="gNote">웹앱에는 PC 의 지침이 기본으로 들어 있습니다. 여기서 고치면 <b>이 아이패드에만</b> 저장되어 기본 지침보다 우선하고, <b>다음 글쓰기부터</b> 적용됩니다.<br>
      말투 분석을 원고로 다시 만드는 것은 PC 에서 하고 웹앱을 다시 올리면 됩니다(원고는 웹앱에 올리지 않음).</p>
    <div class="gtabs">${Object.entries(GTAB).map(([k, t]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${t}</button>`).join("")}
      <span class="muted" id="gInfo"></span></div>
    <textarea id="gText" rows="20" spellcheck="false"></textarea>
    <div id="aiPanel" hidden></div>
    <div class="gbar">
      <button id="gReset">↩ 기본 지침으로 되돌리기</button>
      <button id="gRegen" hidden>🔄 지침 다시 만들기</button>
      <span class="muted" id="gEdited"></span>
    </div>
    <div class="err" id="gErr"></div></div>
    <div class="btns"><button id="gClose">닫기</button><button class="primary" id="gSave" disabled>💾 지침 저장</button></div>`);
  $("#modalBox").classList.add("wide");
  const ta = $("#gText");
  const show = () => {
    const ai = tab === "ai" || tab === "store";
    ta.hidden = ai; $(".gbar").hidden = ai; $("#gSave").hidden = ai; $("#gNote").hidden = ai; $("#aiPanel").hidden = !ai;
    document.querySelectorAll(".gtabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
    if (tab === "ai") { $("#gInfo").textContent = "② Anthropic · ③ Gemini 키 · 모델 · 연결 확인 · 진행 기록"; renderAiSettings(); return; }
    if (tab === "store") { $("#gInfo").textContent = "이 아이패드에 저장된 프로젝트 · 사진이 쓰는 공간"; renderStorage(); return; }
    ta.value = E[tab];
    $("#gRegen").hidden = true;
    $("#gEdited").textContent = G.edited && G.edited[tab] ? "이 아이패드에서 고친 지침을 쓰는 중" : "기본 지침(웹앱에 포함)을 쓰는 중";
    $("#gReset").disabled = !G.has_default[tab];
    $("#gInfo").textContent = tab === "fixed" ? "사용자가 정한 규칙 — 글쓰기 때 반드시 지킬 것" : "ref 원고에서 뽑은 말투 · 문장 · 줄바꿈 습관";
    document.querySelectorAll(".gtabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
    $("#gSave").disabled = !changed();
  };
  show();
  ta.oninput = () => { E[tab] = ta.value; $("#gSave").disabled = !changed(); };
  $(".gtabs").onclick = e => { const b = e.target.closest("button[data-tab]"); if (b) { tab = b.dataset.tab; show(); } };
  $("#gSave").onclick = async () => {
    if (!E.fixed.trim() || !E.style.trim()) { $("#gErr").textContent = "지침이 비어 있으면 저장할 수 없습니다."; return; }
    try {
      const r = await Store.saveGuide(E.fixed !== G.fixed ? E.fixed : null, E.style !== G.style ? E.style : null);
      Object.assign(G, r); E.fixed = G.fixed; E.style = G.style; show(); flash($("#gSave"), "✔ 저장됨");
    } catch (e) { $("#gErr").textContent = e.message; }
  };
  $("#gReset").onclick = async () => {
    if (!confirm(`'${GTAB[tab]}'을(를) 웹앱에 들어 있는 기본 지침으로 되돌릴까요?\n(이 아이패드에서 고친 내용은 지워집니다)`)) return;
    try { const r = await Store.resetGuide(tab); Object.assign(G, r); E[tab] = G[tab]; show(); flash($("#gReset"), "✔ 되돌림"); }
    catch (e) { $("#gErr").textContent = e.message; }
  };
  $("#gRegen").onclick = () => {
    if (changed() && !confirm("저장하지 않은 지침 수정이 있습니다. 버리고 '지침 다시 만들기'로 갈까요?")) return;
    openRegen();
  };
  $("#gClose").onclick = () => { if (changed() && !confirm("저장하지 않은 지침 수정이 있습니다. 닫을까요?")) return; closeModal(); };
}

/* 지침(말투 분석) 다시 만들기 — ref 원고를 AI 로 분석 */
async function openRegen() {
  let refs;
  try { refs = await Store.refTexts(); } catch (e) { return alertBox("원고를 읽지 못했습니다", esc(e.message)); }
  if (!refs.length) return alertBox("원고가 없습니다", "Blog\\ref 폴더에 원고 텍스트 파일(.txt)을 넣어 주세요.");
  const prompt = Prompt.style(refs);
  modal(`<h3>🔄 지침 다시 만들기 — 말투 분석</h3>
    <p class="muted">ref 원고 ${refs.length}편을 AI 로 분석해 '말투 분석'을 새로 만듭니다. 고정 규칙은 바뀌지 않습니다.<br>
      원고 내용이 AI 회사로 전송됩니다(무료 채팅은 학습에 쓰일 수 있음).</p>
    <div class="wmethods">
      <label><input type="radio" name="rm" value="chat" checked> ① AI 무료 반자동</label>
      <label class="off" title="6단계에서 만듭니다"><input type="radio" name="rm" disabled> ② Anthropic API</label>
      <label class="off" title="7단계에서 만듭니다"><input type="radio" name="rm" disabled> ③ Gemini API</label>
    </div>
    <div class="wbody">${chatStepsHtml({promptLen: prompt.length, extra: `원고 ${refs.length}편 포함${prompt.length > 60000 ? " · 길어서 무료 채팅에서 잘릴 수 있음" : ""}`, images: false})}
      <div id="styleView"></div></div>
    <div class="btns"><button id="rBack">← 설정으로</button><button id="rCheck">🔍 검사</button><button class="primary" id="rSave" disabled>💾 말투 분석으로 저장</button></div>`);
  $("#modalBox").classList.add("wide");
  $("#promptView").value = prompt;
  $("#cpPrompt").onclick = async e => flash(e.target, (await copyText(prompt)) ? "✔ 복사됨" : "복사 실패 — 지시문 보기에서 직접 복사");
  let parsed = null;
  $("#ansBox").addEventListener("input", () => { $("#rSave").disabled = true; $("#chkBox").innerHTML = ""; $("#styleView").innerHTML = ""; });
  $("#rCheck").onclick = () => {
    const r = Prompt.parseStyle($("#ansBox").value);
    $("#chkBox").innerHTML = checkHtml(r.errors, r.warnings);
    parsed = r.errors.length ? null : r.text; $("#rSave").disabled = !parsed;
    $("#styleView").innerHTML = parsed ? `<h4>새 말투 분석 미리보기</h4><pre class="stylepre">${esc(parsed)}</pre>` : "";
  };
  $("#rSave").onclick = async () => {
    try { await Store.saveGuide(null, parsed); closeModal(); await openSettings("style"); flash($("#gInfo"), "✔ 새 말투 분석을 저장했습니다 (이전 것은 지난지침에 보관)", 3000); }
    catch (e) { alertBox("저장하지 못했습니다", esc(e.message)); }
  };
  $("#rBack").onclick = () => {
    if ($("#ansBox").value.trim() && !confirm("붙여넣은 답변을 저장하지 않았습니다. 돌아갈까요?")) return;
    openSettings("style");
  };
}
/* ⚙ 설정 › AI 키 · 진행 기록 (6 · 7단계) */
async function renderAiSettings() {
  const box = $("#aiPanel"); if (!box) return;
  let S, L;
  try { [S, L] = await Promise.all([Store.aiSettings(), Store.logs()]); } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  const prov = (m, title, ph, extra) => {
    const A = S[m];
    return `<div class="aiprov" data-p="${m}"><h5>${title}</h5>
      <div class="row">키: ${A.has_key ? `<span class="tag">✔ ${esc(A.masked)}</span>` : A.key_unreadable ? `<span class="abad">다른 PC 에서 넣은 키 — 다시 입력하세요</span>` : `<span class="muted">없음</span>`}
        <input type="password" class="kIn" placeholder="${A.has_key ? "새 키로 바꾸기" : ph}" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:300px;max-width:100%">
        <button data-a="save">저장</button>${A.has_key ? `<button data-a="del">삭제</button>` : ""}<button data-a="test">🔌 연결 확인</button></div>
      <div class="row">모델: <input type="text" class="mIn" value="${esc(A.model)}" style="width:220px"> <button data-a="model">모델 저장</button>
        <span class="muted">(AI 회사가 이름을 바꾸면 여기서 고침 — 이 아이패드에 저장)</span></div>
      ${extra || ""}<div class="row aRes"></div></div>`;
  };
  box.innerHTML = `
    <p class="muted">${Store.keyNote} PC 와는 따로라 아이패드에서 한 번 넣어야 해요.</p>
    ${prov("anthropic", "② Anthropic API", "sk-ant-…")}
    ${prov("gemini", "③ Gemini API (무료 등급)", "AIza…", `<div class="row"><label><input type="checkbox" class="gCon" ${S.gemini.consent ? "checked" : ""}> 무료 등급 동의 — 보낸 사진 · 글이 Google 제품 개선 · 학습에 쓰이고 사람이 검토할 수 있음</label></div>
      <div class="row"><button data-a="diag">🔍 연결 진단</button><span class="muted">글쓰기가 안 될 때 원인 찾기(무료 요청 3번 사용). 기록은 아래 '진행 기록'에 — 성공하면 지움</span></div>
      <pre class="alog" id="dLog" hidden></pre><div id="dFile"></div>`)}
    <div class="aiprov"><h5>진행 기록</h5><div class="row">${L.files.length ? `실패 · 중단 기록 ${L.files.length}개 (최근 20개까지 보관). 원인을 찾으려면 기록을 <b>📤 공유</b>로 PC 에 보내 주세요(키 · 사진은 들어 있지 않음).` : "남은 기록 없음 (성공한 기록은 바로 지워요)"}
      ${L.files.length ? `<button id="lClear">모두 지우기</button>` : ""}</div>
      ${L.files.map(f => `<div class="row lrow" data-f="${esc(f)}"><code>${esc(f)}</code> <button data-l="view">보기</button><button data-l="share">📤 공유</button><button data-l="del">지우기</button></div>`).join("")}
      <pre class="alog" id="lView" hidden></pre></div>`;
  if ($("#lClear")) $("#lClear").onclick = async () => { if (confirm("남은 진행 기록을 모두 지울까요?")) { await Store.deleteLog(null); renderAiSettings(); } };
  box.querySelectorAll(".lrow").forEach(r => r.onclick = async e => {
    const a = e.target.closest("button")?.dataset.l, f = r.dataset.f; if (!a) return;
    if (a === "view") { const v = $("#lView"); v.hidden = false; v.textContent = await Store.logText(f); v.scrollIntoView({block: "nearest"}); }
    if (a === "del") { await Store.deleteLog(f); renderAiSettings(); }
    if (a === "share") {
      const file = r._file; if (!file) { flash(e.target, "준비 중 — 다시 누르세요"); return; }
      const res = await shareFiles([file], f);
      if (res === "unsupported") { const ok = await copyText(await Store.logText(f)); flash(e.target, ok ? "✔ 글로 복사됨" : "복사 실패", 2000); }
    }
  });
  box.querySelectorAll(".lrow").forEach(async r => { r._file = new File([await Store.logText(r.dataset.f)], r.dataset.f, {type: "text/plain"}); });
  box.querySelectorAll(".aiprov[data-p]").forEach(el => {
    const m = el.dataset.p, res = (t, ok) => { el.querySelector(".aRes").innerHTML = `<span class="${ok ? "aok" : "abad"}">${esc(t)}</span>`; };
    el.onclick = async e => {
      const a = e.target.closest("button")?.dataset.a; if (!a) return;
      const k = el.querySelector(".kIn").value.trim();
      try {
        if (a === "save") { if (!k) return res("키를 입력하세요.", false); await Store.aiSetKey(m, k); await renderAiSettings(); return; }
        if (a === "del") { if (!confirm("이 PC 에 저장한 키를 지울까요?")) return; await Store.aiSetKey(m, ""); await renderAiSettings(); return; }
        if (a === "model") { await Store.aiSetModel(m, el.querySelector(".mIn").value); await renderAiSettings(); return; }
        if (a === "test") { res("확인 중…", true); const r = await Store.aiTest(m, k || null); return res(r.msg, r.ok); }
        if (a === "diag") return runDiag(el, k || null);
      } catch (err) { res(err.message, false); }
    };
    const con = el.querySelector(".gCon"); if (con) con.onchange = () => Store.aiConsent(con.checked);
  });
}
async function runDiag(el, key) {
  const btn = el.querySelector("[data-a=diag]"), lg = $("#dLog"); btn.disabled = true; lg.hidden = false; lg.textContent = "시작…";
  try {
    const id = await Store.aiDiagnose(key); let j;
    for (;;) {
      await new Promise(r => setTimeout(r, 700)); j = await Store.aiJob(id); if (!$("#dLog")) return;
      lg.textContent = (j.log || []).map(([t, m]) => `${t.toFixed(1).padStart(6)}초  ${m}`).join("\n"); lg.scrollTop = lg.scrollHeight;
      $("#dFile").innerHTML = j.logfile ? `진행 기록: <code>${esc(j.logfile)}</code>` : "";
      if (j.status !== "running") break;
    }
    $("#dFile").innerHTML = j.logfile ? `❌ ${esc(j.error || "")} — 진행 기록: <code>${esc(j.logfile)}</code> (아래 진행 기록에서 📤 공유로 보내 주면 원인을 찾을 수 있어요)` : `<span class="aok">✔ ${esc((j.result || {}).summary || "완료")} — 성공해서 진행 기록은 지웠어요.</span>`;
    if (j.logfile) setTimeout(renderAiSettings, 2500);
  } catch (e) { $("#dFile").innerHTML = `<span class="abad">${esc(e.message)}</span>`; }
  btn.disabled = false;
}
$("#settingsBtn").disabled = false; $("#settingsBtn").title = "글쓰기 지침 · AI 키";
$("#settingsBtn").onclick = () => openSettings();

/* ⚙ 설정 › 저장 공간 (아이패드) */
async function renderStorage() {
  const box = $("#aiPanel"); if (!box) return;
  box.innerHTML = `<span class="muted">계산 중…</span>`;
  let I; try { I = await Store.storageInfo(); } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  const mb = n => (n / 1048576).toFixed(1) + "MB";
  box.innerHTML = `<div class="aiprov"><h5>저장 공간</h5>
      <div class="row">사용 ${mb(I.usage)}${I.quota ? ` / 쓸 수 있는 공간 약 ${mb(I.quota)}` : ""} · 오래 보관 허락: ${I.persisted == null ? "알 수 없음" : I.persisted ? "✔ 받음" : "아직(홈 화면 아이콘으로 열면 보통 허락됨)"}</div>
      <div class="muted">프로젝트 · 원본 사진 사본 · 초안 · 지침 수정 · 키는 이 아이패드의 웹앱 저장소에만 있습니다. 사파리의 '방문 기록 및 웹사이트 데이터 지우기'를 하면 함께 지워집니다.
        공간이 부족하면 다 쓴 프로젝트를 목록의 🗑 로 지우세요(사진첩의 원래 사진 · 📸 사진 저장으로 저장해 둔 사진은 그대로).</div></div>
    <div class="aiprov"><h5>프로젝트별</h5>${I.projects.length ? I.projects.map(p => `<div class="row" data-p="${esc(p.id)}"><b>${esc(p.id)}</b> 사진 ${p.count}장 <span class="muted psz">…</span></div>`).join("") : `<div class="row muted">프로젝트 없음</div>`}</div>`;
  for (const r of box.querySelectorAll("[data-p]")) { const n = await Store.projectSize(r.dataset.p); const el = r.querySelector(".psz"); if (el) el.textContent = mb(n); }
}
