/* 글쓰기 창(아이패드 웹앱 판: PC 판에서 안내 문구 · 키 보관 설명 · 진행 기록 위치 · 이미지 공유 버튼만 바꿈) — ① AI 무료 반자동(4단계) · ② Anthropic API(6단계) · ③ Gemini API(7단계) · 공용 채팅 단계 · 초안 미리보기
   ② ③ 은 Store.aiRun 으로 실행(PC = Python 중계) → 답은 ① 과 같은 줄 형식 → 같은 parseDraft 검사. 초안을 저장하면 초안 창(draft.html, 새 창)을 연다. */
const AI_LINKS = [["ChatGPT", "https://chatgpt.com/"], ["Gemini", "https://gemini.google.com/"], ["Claude", "https://claude.ai/new"]];

/* copyText · copyCanvas · flash 는 clip.js */

/** 채팅 반자동 공용 단계 HTML (지시문 · [이미지] · AI 열기 · 답변) */
function chatStepsHtml({promptLen, extra, images}) {
  let n = 1;
  return `
    <div class="wstep"><span class="sn">${n++}</span><div><b>지시문 복사</b> <button class="primary" id="cpPrompt">📋 지시문 복사</button>
      <span class="muted">${promptLen.toLocaleString()}자${extra ? " · " + extra : ""}</span>
      <details><summary>지시문 보기</summary><textarea id="promptView" readonly rows="10"></textarea></details></div></div>
    ${images ? `<div class="wstep"><span class="sn">${n++}</span><div><b>장면 모음 이미지 복사</b> <span class="muted">→ AI 채팅창에 붙여넣기(여러 장이면 한 장씩). 📤 공유로 ChatGPT · Gemini · Claude 앱에 바로 보낼 수도 있어요</span>
      <div class="sheets" id="sheets"><span class="muted">이미지 만드는 중…</span></div></div></div>` : ""}
    <div class="wstep"><span class="sn">${n++}</span><div><b>AI 열기</b> <span class="muted">→ 지시문${images ? "과 이미지" : ""}를 붙여넣고 보내기</span><br>
      ${AI_LINKS.map(([t, u]) => `<a class="btnlink" href="${u}" target="_blank" rel="noopener noreferrer">${t} 열기 ↗</a>`).join(" ")}</div></div>
    <div class="wstep"><span class="sn">${n++}</span><div><b>받은 답변을 통째로 붙여넣기</b> <span class="muted">(코드 블록 복사 버튼을 눌러 복사하면 가장 정확)</span>
      <textarea id="ansBox" rows="8" placeholder="AI 답변을 여기에 붙여넣기"></textarea></div></div>
    <div id="chkBox"></div>`;
}
function checkHtml(errors, warnings) {
  if (!errors.length && !warnings.length) return `<div class="chk ok">✅ 검사 통과</div>`;
  return `<div class="chk ${errors.length ? "bad" : "ok"}">${errors.length ? "❌ 고칠 것이 있습니다" : "✅ 검사 통과 (참고할 점 있음)"}
    <ul>${errors.map(e => `<li class="e">${esc(e)}</li>`).join("")}${warnings.map(w => `<li class="w">${esc(w)}</li>`).join("")}</ul></div>`;
}

/** 초안 미리보기(5단계 초안 창 전까지 쓰는 간단한 보기) */
function draftHtml(d, pid) {
  const br = t => esc(t || "").replace(/\n/g, "<br>");
  let h = `<div class="dsec"><div class="dh">01 · 도입</div><div class="dt">${br(d.intro)}</div></div><div class="dsec"><div class="dh">02 · 본문</div>`;
  for (const x of d.photos) h += `<div class="dph"><div class="dimg"><img src="${Store.thumbUrl(pid, x.file)}" alt=""><span class="no">${Prompt.two(x.no)}</span></div>
      <div><div class="cap">${esc(x.caption)}</div><div class="dt">${br(x.body)}</div></div></div>`;
  h += `</div><div class="dsec"><div class="dh">마무리</div><div class="dt">${br(d.outro)}</div></div>`;
  if (d.tags && d.tags.length) h += `<div class="dsec"><div class="dh">태그</div><div class="dt">${d.tags.map(t => "#" + esc(t)).join(" ")}</div></div>`;
  if (d.links && d.links.length) h += `<div class="dsec"><div class="dh">참고 링크</div><div class="dt">${d.links.map(l =>
      `<div>🔗 ${esc(l.url)} — <b>${esc(l.status || "?")}</b>${l.note ? " · " + esc(l.note) : ""}</div>`).join("")}</div></div>`;
  return h;
}

/* ── 글쓰기 ── */
async function openWrite() {
  if (!CURP || BUSY) return;
  if (!CURP.photos.length) return alertBox("사진이 없습니다", "사진을 먼저 넣어 주세요.");
  if (DIRTY) {
    const v = await choose("저장 후 글쓰기", "바뀐 내용을 저장해야 글쓰기를 할 수 있어요.", [{text: "취소", value: null}, {text: "저장하고 계속", value: "y", cls: "primary"}]);
    if (!v || !(await save())) return;
  }
  if (!Prompt.inputLines(CURP).length) {
    const v = await choose("입력한 내용이 없습니다", `'${esc(CURP.template)}' 템플릿에 입력한 내용이 없어요.<br>AI 는 사진에 보이는 것만으로 짧게 쓰게 됩니다. 계속할까요?`,
      [{text: "취소", value: null}, {text: "계속", value: "y", cls: "primary"}]);
    if (!v) return;
  }
  let guide;
  try { guide = await Store.getGuide(); } catch (e) { return alertBox("지침을 읽지 못했습니다", esc(e.message)); }
  if (!guide.fixed.trim() || !guide.style.trim()) return alertBox("글쓰기 지침이 없습니다", "⚙ 설정 › 글쓰기 지침을 확인하세요.");
  const prompt = Prompt.write(CURP, guide), pid = CUR, p = CURP;
  const R = Prompt.sheetRanges(p.photos.length);
  const M0 = localStorage.getItem("blog.wm") || "chat";
  modal(`<h3>✍ 글쓰기 — ${esc(pid)}</h3>
    <div class="wmethods">
      <label><input type="radio" name="wm" value="chat"> ① AI 무료 반자동</label>
      <label><input type="radio" name="wm" value="anthropic"> ② Anthropic API</label>
      <label><input type="radio" name="wm" value="gemini"> ③ Gemini API (무료 등급)</label>
    </div>
    <div class="wbody">
      ${p.draft ? `<div class="note">이 프로젝트에는 저장된 초안이 있어요. 새로 저장하면 바뀝니다.</div>` : ""}
      <div id="paneChat">${chatStepsHtml({promptLen: prompt.length, extra: `사진 ${p.photos.length}장 · 이미지 ${R.length}장 · 템플릿 ${esc(p.template)}`, images: true})}</div>
      <div id="paneApi" hidden></div>
      <div id="draftView"></div>
    </div>
    <div class="btns"><button id="wClose">닫기</button><button id="wCheck">🔍 검사</button><button class="primary" id="wRun" hidden>▶ 실행</button><button id="wStop" hidden>⏹ 중단</button><button class="primary" id="wSave" disabled>💾 초안 저장</button></div>`);
  $("#modalBox").classList.add("wide");
  $("#promptView").value = prompt;
  $("#cpPrompt").onclick = async e => flash(e.target, (await copyText(prompt)) ? "✔ 복사됨" : "복사 실패 — 지시문 보기에서 직접 복사");
  let parsed = null, raw = "", method = "chat", job = null, running = false;
  const clearResult = () => { parsed = null; $("#wSave").disabled = true; $("#draftView").innerHTML = ""; };
  const showResult = (text, box) => {
    const r = Prompt.parseDraft(text, p); raw = text;
    box.innerHTML = checkHtml(r.errors, r.warnings);
    parsed = r.errors.length ? null : r.draft;
    $("#wSave").disabled = !parsed;
    if (parsed) { parsed.photos.forEach(x => { x.file = p.photos[x.no - 1].file; }); $("#draftView").innerHTML = `<h4>초안 미리보기</h4>` + draftHtml(parsed, pid); }
    else $("#draftView").innerHTML = "";
    return r;
  };
  function setMethod(m) {
    if (running) return;
    method = m; localStorage.setItem("blog.wm", m);
    document.querySelectorAll("input[name=wm]").forEach(r => { r.checked = r.value === m; });
    $("#paneChat").hidden = m !== "chat"; $("#paneApi").hidden = m === "chat";
    $("#wCheck").hidden = m !== "chat"; $("#wRun").hidden = m === "chat"; $("#wStop").hidden = true;
    clearResult(); if (m === "chat") $("#chkBox").innerHTML = "";
    else renderApi(m);
  }
  document.querySelectorAll("input[name=wm]").forEach(r => r.onchange = () => setMethod(r.value));

  /* ── ② ③ API ── */
  async function renderApi(m) {
    const pane = $("#paneApi"); pane.innerHTML = `<span class="muted">설정 읽는 중…</span>`; $("#wRun").disabled = true;
    let S; try { S = await Store.aiSettings(); } catch (e) { pane.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    if (method !== m) return;
    const A = S[m], name = m === "anthropic" ? "Anthropic" : "Google Gemini";
    const heic = p.photos.filter(x => x.thumb_error).length, L = Prompt.links(p);
    const ready = A.has_key && (m !== "gemini" || A.consent);
    pane.innerHTML = `
      <div class="wstep"><span class="sn">1</span><div><b>API 키</b> ${A.has_key ? `<span class="tag">✔ ${esc(A.masked)}</span> <span class="muted">(⚙ 설정 › AI 키에서 바꾸기 · 삭제)</span>`
        : `<input type="password" id="kIn" placeholder="${m === "anthropic" ? "sk-ant-…" : "AIza…"}" autocomplete="off" autocapitalize="off" spellcheck="false" style="width:340px;max-width:100%"> <button id="kSave">저장</button>
           <div class="muted">${Store.keyNote} (${name} 로만 보냄)</div>`}</div></div>
      ${m === "gemini" ? `<div class="wstep"><span class="sn">2</span><div><b>무료 등급 동의</b> ${A.consent ? `<span class="tag">✔ 동의함</span>` :
        `<label><input type="checkbox" id="gOk"> 무료 등급에서는 보낸 사진 · 글이 Google 제품 개선 · 학습에 쓰이고 사람이 검토할 수 있다는 것에 동의합니다.</label>`}
        <div class="muted">무료 한도: 1분에 5번 · 하루 20번(미국 태평양 자정에 초기화). 한도에 걸리면 잠시 기다렸다 자동으로 다시 시도해요.</div></div></div>` : ""}
      <div class="wstep"><span class="sn">${m === "gemini" ? 3 : 2}</span><div><b>실행</b> <span class="muted">모델 ${esc(A.model)} · 사진 ${p.photos.length - heic}장${heic ? ` (열 수 없는 사진 ${heic}장은 못 보냄)` : ""} · 공식 사이트 링크 ${L.length}개${L.length ? (m === "anthropic" ? " — 넣은 사이트만 열도록 제한" : " — 넣은 링크만 열도록 지시") : ""}${m === "anthropic" ? " · 사용한 만큼 요금(계정 크레딧)" : ""}</span>
        <div class="prog"><i id="aBar"></i></div><div class="muted" id="aMsg">${ready ? "▶ 실행을 누르세요." : "위 항목을 먼저 마쳐 주세요."}</div>
        <pre class="alog" id="aLog" hidden></pre><div id="aFile"></div></div></div>
      <div id="apiChk"></div>
      <details id="apiRawBox" hidden><summary>AI 답변 원문 보기</summary><pre class="stylepre" id="apiRaw"></pre></details>`;
    $("#wRun").disabled = !ready;
    if ($("#kSave")) $("#kSave").onclick = async () => {
      const k = $("#kIn").value.trim(); if (!k) return;
      try { await Store.aiSetKey(m, k); renderApi(m); } catch (e) { alert("키를 저장하지 못했습니다: " + e.message); }
    };
    if ($("#gOk")) $("#gOk").onchange = async e => { if (e.target.checked) { await Store.aiConsent(true); renderApi(m); } };
  }
  function showJob(j) {
    $("#aBar").style.width = Math.round((j.progress || 0) * 100) + "%";
    $("#aMsg").textContent = j.msg || "";
    const lg = $("#aLog"); lg.hidden = !(j.log || []).length;
    lg.textContent = (j.log || []).map(([t, m]) => `${t.toFixed(1).padStart(6)}초  ${m}`).join("\n"); lg.scrollTop = lg.scrollHeight;
    $("#aFile").innerHTML = j.logfile ? `진행 기록: <code>${esc(j.logfile)}</code> <span class="muted">(${Store.logPlace}에서 보기 · 공유 — ${j.status === "running" ? "성공하면 지워지고, 실패하면 남아요" : "실패 · 중단이라 남겨 두었어요"})</span>` : (j.log_deleted ? `<span class="muted">성공해서 진행 기록은 지웠어요.</span>` : "");
    if ($("#openLogs")) $("#openLogs").onclick = () => Store.openLogs().catch(e => alert(e.message));
  }
  $("#wRun").onclick = async () => {
    if (running) return;
    clearResult(); $("#apiChk").innerHTML = ""; $("#apiRawBox").hidden = true;
    running = true; $("#wRun").disabled = true; $("#wStop").hidden = false; document.querySelectorAll("input[name=wm]").forEach(r => r.disabled = true);
    const m = method;
    try {
      $("#aMsg").textContent = "시작하는 중… (사진을 줄여 준비한 뒤 보냅니다 — 화면을 끄거나 다른 앱으로 오래 나가 있으면 끊길 수 있어요)";
      job = await Store.aiRun(m, pid, Prompt.write(p, guide, "api"));
      let j;
      for (;;) {
        await new Promise(r => setTimeout(r, 700));
        j = await Store.aiJob(job); if (!$("#aBar")) return;        // 창을 닫음
        showJob(j);
        if (j.status !== "running") break;
      }
      if (j.status === "done") {
        $("#apiRaw").textContent = j.result.text; $("#apiRawBox").hidden = false;
        const u = j.result.usage || {};
        const r = showResult(j.result.text, $("#apiChk"));
        $("#aMsg").textContent = (r.errors.length ? "답을 받았지만 고칠 것이 있어요 — ▶ 다시 실행하거나 ① 로 써 보세요." : "✔ 완료 — 아래 미리보기를 보고 💾 초안 저장을 누르세요.") +
          ` (토큰 입력 ${(u.input || 0).toLocaleString()} · 출력 ${(u.output || 0).toLocaleString()}${u.cost_usd != null ? ` · 약 $${u.cost_usd}` : ""}${u.links_unread ? " · 링크 읽기 기능을 못 써서 '열지 못함'" : ""})`;
      } else {
        $("#apiChk").innerHTML = `<div class="chk bad">${j.status === "canceled" ? "⏹ 중단했습니다." : "❌ 실패: " + esc(j.error || "")}${j.provider === "gemini" && j.status !== "canceled" ? "<br>연결 문제라면 ⚙ 설정 › AI 키 › 🔍 연결 진단을 해 보세요." : ""}</div>`;
      }
    } catch (e) { $("#apiChk").innerHTML = `<div class="chk bad">❌ ${esc(e.message)}</div>`; }
    finally {
      running = false; job = null; if (!$("#wRun")) return;
      $("#wRun").disabled = false; $("#wRun").textContent = "▶ 다시 실행"; $("#wStop").hidden = true;
      document.querySelectorAll("input[name=wm]").forEach(r => r.disabled = false);
    }
  };
  $("#wStop").onclick = () => { if (job) Store.aiCancel(job); $("#aMsg").textContent = "중단하는 중… (보낸 요청은 답이 와야 멈춰요)"; };

  $("#wClose").onclick = () => {      // 창 내용을 지우지 않도록 브라우저 기본 확인 창 사용
    if (running) { if (!confirm("AI 가 글을 쓰는 중입니다. 중단하고 닫을까요?")) return; if (job) Store.aiCancel(job); }
    else if ((method === "chat" ? $("#ansBox").value.trim() : parsed) && !$("#wSave").dataset.saved && !confirm("받은 답변을 저장하지 않았습니다. 닫으면 사라집니다. 닫을까요?")) return;
    closeModal();
  };
  $("#ansBox").addEventListener("input", () => { clearResult(); $("#chkBox").innerHTML = ""; });
  $("#wCheck").onclick = () => {                     // 검사 결과 · 미리보기가 아래에 생기면 4번(답변)부터 보이게 자동으로 내림
    showResult($("#ansBox").value, $("#chkBox"));
    const wb = $("#modalBox .wbody"), st = $("#ansBox").closest(".wstep");
    if (wb && st && wb.scrollHeight > wb.clientHeight) wb.scrollTo({top: wb.scrollTop + st.getBoundingClientRect().top - wb.getBoundingClientRect().top - 4, behavior: "smooth"});
  };
  $("#wSave").onclick = async () => {
    if (!parsed || CUR !== pid) return;
    CURP.draft = {...parsed, provider: method, created: new Date().toISOString(), template: CURP.template, raw};
    const ok = await save(); if (!ok) return;
    $("#wSave").dataset.saved = "1"; $("#wSave").disabled = true; $("#wSave").textContent = "✔ 저장됨";
    closeModal(); openDraft(pid);
  };
  setMethod(["chat", "anthropic", "gemini"].includes(M0) ? M0 : "chat");
  const box = $("#sheets");
  try {
    const sh = await Prompt.sheets(p, f => Store.thumbUrl(pid, f));
    if (!$("#sheets")) return;
    box.innerHTML = "";
    sh.forEach((s, i) => {
      const w = document.createElement("div"); w.className = "sheet";
      s.canvas.className = "sheetimg"; w.appendChild(s.canvas);
      const b = document.createElement("button"); b.textContent = `🖼 이미지 ${i + 1} 복사 (사진 ${Prompt.two(s.from)}~${Prompt.two(s.to)})`;
      b.onclick = async () => { const r = await copyCanvas(s.canvas, `${pid}_장면모음_${i + 1}.png`); flash(b, r === "copied" ? "✔ 복사됨 — 채팅창에 붙여넣기" : "⬇ 파일로 받았습니다(복사 불가)", 2500); };
      const row = document.createElement("div"); row.className = "shrow"; row.appendChild(b); w.appendChild(row);   // 복사 · 공유 버튼 한 줄
      if (navigator.canShare) {                       // 아이패드: 공유 메뉴로 ChatGPT · Gemini · Claude 앱에 바로(파일은 미리 만들어 둠 — 누른 순간에 공유해야 함)
        const sb = document.createElement("button"); sb.textContent = "📤 공유"; sb.disabled = true; row.appendChild(sb);
        s.canvas.toBlob(bl => {
          const f = new File([bl], `${pid}_장면모음_${i + 1}.png`, {type: "image/png"});
          if (!navigator.canShare({files: [f]})) return sb.remove();
          sb.disabled = false;
          sb.onclick = async () => { const r = await shareFiles([f], f.name); if (r !== "shared" && r !== "canceled") flash(sb, "공유 실패", 2000); };
        }, "image/png");
      }
      box.appendChild(w);
    });
  } catch (e) { box.innerHTML = `<span class="err">이미지를 만들지 못했습니다: ${esc(e.message)}</span>`; }
}
$("#writeBtn").onclick = openWrite;
