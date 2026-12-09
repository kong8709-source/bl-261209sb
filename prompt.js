/* 지시문 만들기 · 답변 읽기 · 검사 · 장면 모음 이미지 — PC 와 아이패드 웹앱이 함께 쓴다(서버 없이 동작).
   채팅 화면은 JSON 을 깨뜨리므로(영상편집기에서 겪음) 채팅 답변은 코드 블록 안 '줄 형식'으로 받는다. */
const Prompt = (() => {
  const two = n => String(n).padStart(2, "0");
  const SHEET_MAX = 12;                         // 장면 모음 이미지 1장에 넣는 사진 수
  const isHeic = p => ["heic", "heif"].includes(p.thumb_error);
  const SEP = t => `\n━━━━ ${t} ━━━━\n`;

  /* ── 입력 내용 줄 ── */
  function inputLines(p) {
    const tpl = p.template, F = (p.fields || {})[tpl] || {}, out = [];
    for (const f of TEMPLATES[tpl] || []) {
      let v = F[f.k];
      if (f.type === "tags") { v = (Array.isArray(v) ? v : []).map(s => String(s).trim().replace(/^#/, "")).filter(Boolean).join(", "); }
      else if (f.type === "rating") { v = v === "" || v == null ? "" : `${v} / 5`; }
      else v = String(v ?? "").trim();
      if (!v) continue;
      out.push(v.includes("\n") ? `${f.k}:\n${v.split("\n").map(l => "  " + l).join("\n")}` : `${f.k}: ${v}`);
    }
    return out;
  }
  const links = p => (p.links && p.links.on ? (p.links.urls || []).map(u => String(u).trim()).filter(Boolean) : []);
  const tagsOf = p => { const v = ((p.fields || {})[p.template] || {})["태그"]; return (Array.isArray(v) ? v : []).map(s => String(s).trim().replace(/^#/, "")).filter(Boolean); };
  function sheetRanges(n) { const r = []; for (let i = 0; i < n; i += SHEET_MAX) r.push([i + 1, Math.min(n, i + SHEET_MAX)]); return r; }

  /* ── 글쓰기 지시문 (① 채팅용) ── */
  /** mode: "chat"(① 장면 모음 이미지) | "api"(② ③ 사진마다 앞에 '사진 NN' 글을 붙여 따로 첨부) */
  function write(p, guide, mode = "chat") {
    const n = p.photos.length, L = links(p), R = sheetRanges(n), inp = inputLines(p), api = mode === "api";
    const heic = p.photos.map((x, i) => isHeic(x) ? two(i + 1) : null).filter(Boolean);
    let s = `아래 [입력 내용]과 ${api ? "첨부한 사진(사진마다 바로 앞에 '사진 01' 같은 번호 글)" : "첨부한 장면 모음 이미지(사진마다 왼쪽 위에 번호)"}를 보고, 네이버 블로그에 올릴 글의 '초안'을 써 주세요.
글은 '글쓴이 말투'를 따르고, '고정 규칙'을 반드시 지켜 주세요.
`;
    s += SEP("고정 규칙") + guide.fixed.trim() + "\n";
    s += SEP("글쓴이 말투") + guide.style.trim() + "\n";
    s += SEP(`입력 내용 (템플릿: ${p.template})`) + (inp.length ? inp.join("\n") : "(입력 없음 — 사진에 보이는 것만으로 짧게 써 주세요)") + "\n";
    s += SEP("사진") + (api ? `총 ${n}장. 사진마다 바로 앞에 '사진 01' 같은 번호 글을 붙여 순서대로 첨부했어요` : `총 ${n}장. 첨부한 장면 모음 이미지 ${R.length}장에 사진 번호가 적혀 있어요` +
      (R.length > 1 ? ` (${R.map((r, i) => `${i + 1}번째 이미지: 사진 ${two(r[0])}~${two(r[1])}`).join(", ")})` : "")) + `.
이 번호 순서 그대로 글에 배치해 주세요.
` + (heic.length ? `- 사진 ${heic.join(", ")} 은(는) 이미지를 볼 수 없어요${api ? "(첨부하지 않음)" : ""}. 보이는 것을 지어내지 말고 입력 내용에 맞는 짧은 문장만 써 주세요.\n` : "");
    if (L.length) {
      s += SEP("공식 사이트 링크") + L.map(u => "- " + u).join("\n") + `
이 링크 페이지만 열어서 공식 정보(사양, 구성, 가격, 영업시간 등)를 확인하고, 입력 내용과 겹치지 않는 사실만 조금 보태 주세요.
다른 사이트 · 검색 결과 · 후기는 쓰지 마세요. 열 수 없는 링크는 '열지 못함'으로 적고 그 링크 내용은 쓰지 마세요.
`;
    } else s += SEP("추가 정보") + "참고 링크가 없어요. 입력 내용 밖의 정보(제품 사양, 가격, 효과 등)는 보태지 마세요.\n";
    s += SEP("쓰는 방법") + `- 도입: 인사 없이 상황으로 바로 시작해서 1~3덩어리.
- 본문: 사진 01부터 ${two(n)}까지 순서대로. 사진마다 '#사진 번호 | 사진 설명' 줄을 쓰고, 그 아래에 그 사진 자리에 들어갈 본문을 1~4덩어리로 써 주세요.
  입력 내용의 사실(구매 이유, 특징, 장점 · 단점, 후기, 활동 등)을 사진 흐름에 맞게 나눠 담아 주세요. 같은 내용을 되풀이하지 마세요.
  사진 설명은 그 사진에 보이는 것을 블로그 사진 아래 한 줄 설명처럼 짧게.
- 본문은 사진을 해설하지 마세요. '사진에는 ~가 보여요', '앞쪽에는 ~가 있어요', '이 사진은 ~' 같은 문장은 쓰지 않아요.
  사진에 보이는 것은 글쓴이가 보여 주며 말하듯 '이건 ~예요', '~도 같이 왔어요'처럼 쓰고, 입력 내용의 사실 · 느낌과 이어 주세요(없는 경험은 지어내지 않기).
- 입력 항목을 '브랜드는 ~, 구매일은 ~, 만족도는 ~점이에요'처럼 칸 이름대로 하나씩 읽어 나열하지 마세요. 글 흐름 속에 자연스럽게 녹이고,
  날짜 · 점수 같은 숫자는 꼭 필요할 때 한 번만(만족도는 마무리 쪽에 '별점 4/5' 정도로 짧게).
- 마무리: 1~2덩어리.
- 태그: ${tagsOf(p).length ? "입력한 태그는 모두 그대로 넣고, " : ""}글 내용에 맞는 태그를 5개 이내로 더해 주세요. # 없이 쉼표로.
- 줄바꿈은 '글쓴이 말투'대로(한 줄에 한 문장, 빈 줄로 덩어리 구분).
`;
    s += SEP("답변 형식 (꼭 지켜 주세요)") + `답변 전체를 코드 블록(\`\`\`) 하나 안에 아래 형식 그대로 써 주세요. 코드 블록 밖에는 아무것도 쓰지 마세요.
표시 줄(#도입, #사진, #마무리, #태그${L.length ? ", #링크" : ""})은 글자 그대로 쓰고, 마지막 줄에 '끝'을 써 주세요.

\`\`\`
#도입
(도입 글)
#사진 01 | (사진 01 설명 한 줄)
(본문)
${n > 1 ? `#사진 02 | (사진 02 설명 한 줄)
(본문)
` : ""}${n > 2 ? `… (사진 ${two(n)}까지 같은 방식)
` : ""}#마무리
(마무리 글)
#태그 | 태그1, 태그2, 태그3
${L.length ? L.map(u => `#링크 | ${u} | 사용함 또는 열지 못함 | (이 링크에서 가져온 내용 한 줄)`).join("\n") + "\n" : ""}끝
\`\`\`
`;
    return s;
  }

  /* ── 말투 분석 다시 만들기 지시문 ── */
  const STYLE_HEADS = ["## 말투", "## 문장 길이", "## 줄바꿈", "## 글의 흐름", "## 자주 쓰는 표현", "## 쓰지 않는 표현", "## 예시 문단"];
  function style(refs) {
    let s = `아래는 한 사람이 쓴 네이버 블로그 원고 ${refs.length}편이에요.
이 글들의 내용을 요약하지 말고, 글쓴이의 '글 쓰는 습관'만 분석해서, 다른 AI 가 이 사람 말투로 블로그 글을 쓸 수 있게 지침을 만들어 주세요.

분석할 것: 말투(문장 끝맺음, 존댓말), 문장 길이, 줄바꿈, 글의 흐름(도입 → 본문 → 마무리), 자주 쓰는 표현, 쓰지 않는 표현, 웃음 · 감정 기호 · 이모지 습관.
- 최근 글의 습관을 더 무게 있게 봐 주세요.
- 원고의 내용(제품, 사람, 일화)은 지침에 쓰지 마세요. '예시 문단'에만 원고 문장을 짧게(3~5개, 각 2~5줄) 그대로 인용해 주세요.
- 링크 미리보기 글(사이트 제목 등)이나 깨진 글자는 무시해 주세요.
- 근거 없이 지어낸 습관을 쓰지 마세요.

답변 형식: 코드 블록(\`\`\`) 하나 안에 아래 제목을 그대로 쓴 마크다운으로 써 주세요. 코드 블록 안에서는 다시 \`\`\` 를 쓰지 마세요. 마지막 줄에 '끝'.

\`\`\`
# 글쓴이 말투 분석
## 말투 · 문장 끝
## 문장 길이
## 줄바꿈
## 글의 흐름
## 자주 쓰는 표현
## 쓰지 않는 표현
## 예시 문단 (말투 참고용 — 내용은 가져다 쓰지 않음)
끝
\`\`\`
`;
    s += SEP("원고");
    refs.forEach((r, i) => { s += `\n=== 원고 ${i + 1} ===\n${r.text}\n`; });
    return s;
  }

  /* ── 답변 정리: 코드 블록 꺼내기 · 채팅 화면이 붙인 \ 이스케이프 풀기 ── */
  function unwrap(text) {
    let t = String(text || "").replace(/\r/g, "");
    const blocks = [...t.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map(m => m[1]);
    if (blocks.length) t = blocks.sort((a, b) => b.length - a.length)[0];
    else t = t.replace(/^```[^\n]*\n?/, "").replace(/```\s*$/, "");
    return t.replace(/\\([#|~*_\[\]()>`!.\-+])/g, "$1");
  }
  const mark = l => l.trim().replace(/^\*\*(.*)\*\*$/, "$1").replace(/^#{2,}\s*(?=(도입|사진|마무리|태그|링크)\b)/, "#");
  const trimBlock = a => { while (a.length && !a[0].trim()) a.shift(); while (a.length && !a[a.length - 1].trim()) a.pop(); return a.join("\n"); };

  /* ── 글 답변 읽기 → {draft, errors, warnings} ── */
  function parseDraft(text, p) {
    const t = unwrap(text), n = p.photos.length, L = links(p);
    const d = {intro: "", photos: [], outro: "", tags: [], links: [], ended: false};
    let cur = null, buf = [];
    const flush = () => { if (!cur) return; const v = trimBlock(buf); if (cur.kind === "photo") cur.ref.body = v; else d[cur.kind] = v; buf = []; };
    for (const raw of t.split("\n")) {
      const l = mark(raw); let m;
      if (/^#\s*도입\s*$/.test(l)) { flush(); cur = {kind: "intro"}; continue; }
      if ((m = l.match(/^#\s*사진\s*(\d+)\s*(?:[|｜:]\s*(.*))?$/))) { flush(); const ph = {no: +m[1], caption: (m[2] || "").trim(), body: ""}; d.photos.push(ph); cur = {kind: "photo", ref: ph}; continue; }
      if (/^#\s*마무리\s*$/.test(l)) { flush(); cur = {kind: "outro"}; continue; }
      if ((m = l.match(/^#\s*태그\s*(?:[|｜:]\s*(.*))?$/))) { flush(); cur = null; d.tags.push(...(m[1] || "").split(/[,，、|｜]|\s+(?=#)/).map(x => x.trim().replace(/^#+/, "")).filter(Boolean)); continue; }
      if ((m = l.match(/^#\s*링크\s*[|｜]\s*(.*)$/))) {
        flush(); cur = null; const f = m[1].split(/\s*[|｜]\s*/);
        d.links.push({url: (f[0] || "").trim(), status: (f[1] || "").trim(), note: f.slice(2).join(" | ").trim()}); continue;
      }
      if (/^끝\s*$/.test(l)) { flush(); cur = null; d.ended = true; continue; }
      if (cur) buf.push(raw.replace(/\s+$/, ""));
    }
    flush();
    const errors = [], warnings = [];
    if (!t.trim()) { errors.push("답변이 비어 있습니다."); return {draft: d, errors, warnings}; }
    if (!d.intro) errors.push("'#도입' 부분이 없습니다.");
    const nos = d.photos.map(x => x.no);
    const missing = []; for (let i = 1; i <= n; i++) if (!nos.includes(i)) missing.push(two(i));
    if (missing.length) errors.push(`빠진 사진: ${missing.join(", ")}`);
    const dup = nos.filter((x, i) => nos.indexOf(x) !== i); if (dup.length) errors.push(`두 번 나온 사진: ${[...new Set(dup)].map(two).join(", ")}`);
    const over = nos.filter(x => x < 1 || x > n); if (over.length) errors.push(`없는 사진 번호: ${over.map(two).join(", ")} (사진은 ${n}장)`);
    if (!missing.length && !dup.length && !over.length && nos.some((x, i) => i && x < nos[i - 1])) errors.push("사진 순서가 바뀌어 있습니다(01부터 차례대로여야 함).");
    if (!d.outro) errors.push("'#마무리' 부분이 없습니다.");
    if (!d.ended) errors.push("마지막 줄 '끝'이 없습니다 — 답변이 중간에 잘렸을 수 있습니다. AI 에게 '이어서 써 줘'라고 하거나 다시 받아 주세요.");
    d.photos.forEach(x => { if (!x.caption) warnings.push(`사진 ${two(x.no)} 설명 줄이 비어 있습니다.`); if (!x.body) warnings.push(`사진 ${two(x.no)} 아래 본문이 없습니다.`); });
    const narr = /사진에는|사진 속에는|사진을 보면|이 사진은|(?:앞|뒤|옆|왼|오른)쪽에는[^\n]*(?:있|보)/;   // 8단계: 사진을 해설하는 문장(첫 초안에서 발견)
    d.photos.forEach(x => { const l = String(x.body || "").split("\n").find(t => narr.test(t)); if (l) warnings.push(`사진 ${two(x.no)} 본문이 사진을 해설하는 말투예요: "${l.trim().slice(0, 40)}" — 초안 창에서 고치거나 다시 받기`); });
    if (/(?:브랜드|구매일|구입일|만족도|구매처)는 [^\n]{0,20}(?:이에요|예요|에요|점)/.test(d.intro)) warnings.push("도입이 입력 항목을 하나씩 읽는 말투예요(예: '브랜드는 ~, 만족도는 ~점') — 초안 창에서 고치거나 다시 받기");
    if (!d.tags.length) warnings.push("태그가 없습니다.");
    const want = tagsOf(p).filter(x => !d.tags.includes(x)); if (want.length) warnings.push(`입력한 태그가 빠졌습니다: ${want.join(", ")}`);
    if (L.length) {
      const got = d.links.map(x => x.url); const lost = L.filter(u => !got.includes(u));
      if (lost.length) warnings.push(`'#링크' 줄이 없는 링크: ${lost.join(", ")} (AI 가 열었는지 알 수 없음)`);
    }
    return {draft: d, errors, warnings};
  }

  /* ── 말투 분석 답변 읽기 ── */
  function parseStyle(text) {
    const u = unwrap(text).trim(), ended = /(^|\n)\s*끝\s*$/.test(u);
    const t = u.replace(/(^|\n)\s*끝\s*$/, "").trim();
    const errors = [], warnings = [];
    const miss = STYLE_HEADS.filter(h => !t.includes(h));
    if (!t) errors.push("답변이 비어 있습니다.");
    else if (miss.length > 3) errors.push(`정해진 제목이 대부분 없습니다: ${miss.join(", ")}`);
    else if (miss.length) warnings.push(`빠진 제목: ${miss.join(", ")}`);
    if (t && !ended) errors.push("마지막 줄 '끝'이 없습니다 — 답변이 중간에 잘렸을 수 있습니다.");
    if (t.length < 400) warnings.push("분석 내용이 매우 짧습니다.");
    return {text: t.endsWith("\n") ? t : t + "\n", errors, warnings};
  }

  /* ── 장면 모음 이미지 (canvas) — 사진마다 큰 번호 ── */
  function loadImg(src) { return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; }); }
  async function sheets(p, thumbUrl) {
    const n = p.photos.length, out = [];
    for (const [a, b] of sheetRanges(n)) {
      const k = b - a + 1, cols = k <= 4 ? 2 : k <= 9 ? 3 : 4, rows = Math.ceil(k / cols), W = 480, H = 360, G = 8;
      const c = document.createElement("canvas"); c.width = cols * W + (cols + 1) * G; c.height = rows * H + (rows + 1) * G;
      const g = c.getContext("2d"); g.fillStyle = "#1f2d52"; g.fillRect(0, 0, c.width, c.height);
      for (let i = a; i <= b; i++) {
        const j = i - a, x = G + (j % cols) * (W + G), y = G + Math.floor(j / cols) * (H + G), ph = p.photos[i - 1];
        g.fillStyle = "#e9edf5"; g.fillRect(x, y, W, H);
        const im = await loadImg(thumbUrl(ph.file));
        if (im) { const s = Math.min(W / im.width, H / im.height), w = im.width * s, h = im.height * s; g.drawImage(im, x + (W - w) / 2, y + (H - h) / 2, w, h); }
        if (isHeic(ph)) { g.fillStyle = "#c0392b"; g.fillRect(x, y + H - 34, W, 34); g.fillStyle = "#fff"; g.font = "bold 20px sans-serif"; g.textBaseline = "middle"; g.fillText("이미지를 볼 수 없는 사진(HEIC)", x + 12, y + H - 17); }
        const label = two(i); g.font = "bold 44px sans-serif"; const tw = g.measureText(label).width;
        g.fillStyle = "#c0392b"; g.beginPath(); g.roundRect ? g.roundRect(x + 8, y + 8, tw + 24, 56, 10) : g.rect(x + 8, y + 8, tw + 24, 56); g.fill();
        g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(label, x + 20, y + 37);
      }
      out.push({canvas: c, from: a, to: b});
    }
    return out;
  }

  return {write, style, parseDraft, parseStyle, sheets, sheetRanges, inputLines, links, two, STYLE_HEADS};
})();
