/* 복사 도구 · 초안 글 만들기 (아이패드 웹앱 — PC 판 clip.js 에서 copyImage · shareFiles 추가) — 글쓰기 창 · 초안 창이 같이 쓴다. */
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (e) {
    const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {}
    ta.remove(); return ok;
  }
}
/* 아이패드(사파리)는 버튼을 누른 그 순간에 복사를 시작해야 한다 → 그림이 아직 만들어지는 중이어도 Promise 를 넘겨 바로 clipboard.write */
function copyCanvas(c, name) { return copyImage(new Promise(r => c.toBlob(r, "image/png")), name); }
async function copyImage(blobP, name) {
  try { await navigator.clipboard.write([new ClipboardItem({"image/png": blobP})]); return "copied"; }
  catch (e) {                                       // 복사가 막힌 브라우저 → 공유(아이패드) 또는 파일로 받기
    const blob = await blobP; if (!blob) return "failed";
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); return "downloaded";
  }
}
/** 공유 메뉴(아이패드: ChatGPT · Gemini · Claude 앱, 사진 저장, 파일에 저장) — files 는 미리 만들어 둔 File 목록.
   title 은 넘기지 않는다: 넘기면 '파일에 저장' 때 제목 텍스트 파일이 같이 생김(실기기 12-09) */
async function shareFiles(files, title) {
  if (!navigator.canShare || !navigator.canShare({files})) return "unsupported";
  try { await navigator.share({files}); return "shared"; }
  catch (e) { return e && e.name === "AbortError" ? "canceled" : "failed:" + (e && e.message); }
}
function flash(btn, txt, ms = 1800) { const o = btn.dataset.o || btn.textContent; btn.dataset.o = o; btn.textContent = txt; setTimeout(() => { btn.textContent = o; }, ms); }

/* ── 초안 → 붙여넣을 글 ──
   d = {intro, photos[{no,file,caption,body}], outro, tags[], links[{url,status,note}]}
   opt = {marks: [사진 NN] 표시, tags: 태그 줄, links: '사용함' 링크 줄, all: 모든 링크 + 상태(txt 보관용)}
   ※ 네이버 편집기는 붙여넣은 글 속 사진을 '인터넷 주소가 있는 사진'만 받는다(사진 데이터를 글에 담으면 "허용되지 않는 형식" 으로 빠짐, 사용자 시험 12-09).
     PC 사진은 이 PC 에만 있으므로 글+사진 한 번에 복사는 안 됨 → 글 · 사진을 한 조각씩 차례로 복사(pieces). */
const DraftText = (() => {
  const two = n => String(n).padStart(2, "0");
  const lines = t => String(t || "").replace(/\r\n/g, "\n").replace(/^\n+|\n+$/g, "").split("\n");
  const has = t => lines(t).join("").trim() !== "";
  const usedLinks = d => (d.links || []).filter(l => /사용/.test(l.status || ""));
  const tagLine = d => (d.tags || []).map(t => "#" + String(t).replace(/^#/, "").replace(/\s+/g, "")).filter(t => t.length > 1).join(" ");
  const fin = out => out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";

  /** 사진 아래 글: 사진 설명 줄 + 본문 */
  const under = x => [x.caption, ...(has(x.body) ? lines(x.body) : [])].filter((l, i) => i > 0 || String(l || "").trim());
  function tail(d, opt) {                         // 마무리 · 태그 · 참고 링크
    const out = [];
    if (has(d.outro)) out.push(...lines(d.outro), "");
    if (opt.tags !== false && tagLine(d)) out.push(tagLine(d), "");
    const L = opt.all ? (d.links || []) : opt.links !== false ? usedLinks(d) : [];
    if (L.length) { out.push("참고 링크"); for (const l of L) out.push(opt.all ? `${l.url} (${l.status || "?"})${l.note ? " — " + l.note : ""}` : l.url); out.push(""); }
    return out;
  }

  /** 글만 복사 · 초안 txt — [사진 NN] 은 위아래 한 줄씩 띄워 따로 한 줄 */
  function plain(d, opt = {}) {
    const out = [];
    if (has(d.intro)) out.push(...lines(d.intro), "");
    for (const x of d.photos || []) {
      if (opt.marks) out.push("", `[사진 ${two(x.no)}]`, "", ...under(x), "");
      else if (has(x.body)) out.push(...lines(x.body), "");
    }
    out.push(...tail(d, opt));
    return fin(out);
  }

  /** 순서대로 복사 조각: 도입 글 → 사진 01 → 사진 01 아래 글 → 사진 02 → … → 마지막 글(+마무리 · 태그 · 링크)
      canImg(x) 가 false 인 사진(HEIC 등)은 사진 조각 없이 다음 글 맨 앞에 [사진 NN — 직접 넣기] */
  function pieces(d, canImg, opt = {}) {
    const P = []; let buf = has(d.intro) ? [...lines(d.intro)] : [];
    const push = label => { const t = fin(buf); if (t.trim()) P.push({type: "text", label, text: t}); buf = []; };
    let label = "도입 글";
    for (const x of d.photos || []) {
      if (canImg(x)) { push(label); P.push({type: "img", label: `사진 ${two(x.no)}`, x}); buf = []; label = `사진 ${two(x.no)} 아래 글`; }
      else { if (buf.length) buf.push(""); buf.push(`[사진 ${two(x.no)} — 직접 넣기]`, ""); }
      buf.push(...under(x), "");
    }
    buf.push(...tail(d, opt));
    push(d.photos && d.photos.length ? label + " · 마무리" : "글");
    return P;
  }
  return {plain, pieces, usedLinks, tagLine};
})();
