/* 🧪 한번에 복사 — 시험용(사용자 요청 12-09, 실기기 시험 후 결과에 따라 정식 기능으로 바꾸거나 이 파일째 지움)
   글 + 사진을 한 번에 복사해 네이버 블로그 앱(PC 모드 편집)에 붙는지 확인한다. 두 방식:
   A = 화면에 글 · 사진을 그려 '선택 → 복사'(사파리에서 웹페이지를 끌어 선택해 복사하는 것과 같은 방식. 사진은 이 기기 안 주소(blob:))
   B = 클립보드에 HTML 을 직접 넣음(사진은 글 안에 데이터로 — PC 에서는 네이버가 거부했던 방식) + 글만 판(text/plain)
   draft.js 의 D · PID · canImg · opts · msg · esc · two 를 쓴다. */
(() => {
  const row = document.createElement("div"); row.className = "drow dtest";
  row.innerHTML = `<b style="color:#b26a00;font-size:13px">🧪 시험:</b>
    <button id="cpAllA" title="글과 사진을 화면에서 선택해 복사(사파리 드래그 복사와 같은 방식)">한번에 복사 A</button>
    <button id="cpAllB" title="글과 사진(데이터)을 HTML 로 클립보드에 직접 넣기">한번에 복사 B</button>
    <span class="muted">누른 뒤 네이버 블로그 앱 새 글에 붙여넣기 → 사진까지 들어오는지 알려 주세요(시험용 — 결과 보고 정식으로 만들거나 지움)</span>`;
  document.querySelector(".dtool .dhelp").before(row);

  const paras = t => String(t || "").replace(/\r\n/g, "\n").split(/\n{2,}/).map(b => b.trim()).filter(Boolean)
    .map(b => `<p>${esc(b).replace(/\n/g, "<br>")}</p>`).join("");
  function html(src) {
    const o = opts(); let h = paras(D.intro);
    for (const x of D.photos || []) {
      const s = canImg(x) ? src(x) : null;
      h += s ? `<p><img src="${s}" alt="사진 ${two(x.no)}" style="max-width:100%;display:block"></p>` : `<p>[사진 ${two(x.no)} — 직접 넣기]</p>`;
      h += paras([x.caption, x.body].filter(v => String(v || "").trim()).join("\n"));
    }
    h += paras(D.outro);
    if (o.tags && DraftText.tagLine(D)) h += paras(DraftText.tagLine(D));
    const L = o.links ? DraftText.usedLinks(D) : [];
    if (L.length) h += paras(["참고 링크", ...L.map(l => l.url)].join("\n"));
    return h;
  }
  // A 는 사진이 다 불러와진 상태에서 복사해야 하므로 미리 불러 둔다
  const warm = () => (D && D.photos || []).forEach(x => { if (canImg(x)) { const im = new Image(); im.src = Store.webUrl(PID, x.file); } });
  const wait = setInterval(() => { if (typeof D !== "undefined" && D) { clearInterval(wait); warm(); } }, 300);

  document.getElementById("cpAllA").onclick = () => {
    if (!D) return;
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;left:0;top:0;width:640px;max-height:10px;overflow:hidden;opacity:.01;z-index:-1;background:#fff;color:#222;font-size:15px";
    box.innerHTML = html(x => Store.webUrl(PID, x.file));
    document.body.appendChild(box);
    const sel = getSelection(), rg = document.createRange(); rg.selectNodeContents(box); sel.removeAllRanges(); sel.addRange(rg);
    let ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
    window.__testA = {ok, imgs: box.querySelectorAll("img").length, text: sel.toString().length};
    sel.removeAllRanges(); setTimeout(() => box.remove(), 1500);
    msg(ok ? `🧪 A 복사함(사진 ${window.__testA.imgs}장 포함) → 네이버 블로그 앱 새 글에 붙여넣어 보세요.` : "🧪 A 복사하지 못했습니다.", ok ? "ok" : "bad");
  };

  async function dataJpeg(file) {                     // B 용: 긴 변 1280px JPG 데이터
    const im = new Image(); im.src = Store.webUrl(PID, file); await im.decode();
    const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.85);
  }
  document.getElementById("cpAllB").onclick = async () => {
    if (!D) return;
    const H = (async () => {                          // 사파리: 누른 순간 clipboard.write 를 시작하고 내용은 Promise 로
      const m = new Map(); for (const x of D.photos || []) if (canImg(x)) m.set(x.file, await dataJpeg(x.file));
      return new Blob([html(x => m.get(x.file))], {type: "text/html"});
    })();
    const T = new Blob([DraftText.plain(D, {...opts(), marks: true})], {type: "text/plain"});
    try {
      await navigator.clipboard.write([new ClipboardItem({"text/html": H, "text/plain": T})]);
      msg("🧪 B 복사함 → 네이버 블로그 앱 새 글에 붙여넣어 보세요.", "ok");
    } catch (e) { msg("🧪 B 복사하지 못했습니다: " + esc(e.message), "bad"); }
  };
})();
