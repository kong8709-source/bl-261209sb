/* 저장소 연결부 — 아이패드 웹앱. PC 의 store_pc.js(로컬 서버)와 같은 이름의 함수를 가진다 → 화면 코드(app.js · write.js · draft.js · settings.js)는 거의 그대로.
   저장 위치: 이 기기 브라우저 저장소(IndexedDB) — 프로젝트 · 원본 사진 · 미리보기 · 초안 · 지침 수정본 · API 키 · 진행 기록. 서버(호스팅)에는 아무것도 보내지 않는다.
   AI: 웹앱이 Anthropic · Google 로 직접 요청(키는 그 회사로만). PC 처럼 프로그램이 링크 글을 대신 읽는 방법은 브라우저 제한으로 없음 → '열지 못함'.
   시험용(사용자 화면에 없음): localStorage "blog.test.base.anthropic" · "blog.test.base.gemini" = 모의 AI 주소. */
const Store = (() => {
  const DB_NAME = "blog-draft-app", ORIG_HINT = "원본";
  const THUMB_PX = 480, WEB_PX = 1600, KEEP_LOGS = 20, EXPORT_MAX_PX = 4096;
  const AI_DEFAULTS = {
    anthropic: {model: "claude-opus-5-5", effort: "medium", max_tokens: 16000, price_in_per_mtok: 4.0, price_out_per_mtok: 20.0},
    gemini: {model: "gemini-3.6-flash", stream: true, timeout_sec: 120, max_retries: 4},
    image_px: 1280,
  };
  const ANTHROPIC_VERSION = "2026-10-21";              // PC 의 anthropic SDK(2.17)와 같은 값
  const two = n => String(n).padStart(2, "0");
  const now = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19);

  /* ── IndexedDB ── */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((ok, no) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore("projects", {keyPath: "id"});     // {id, uid, project, mtime}
        d.createObjectStore("photos");                        // key uid/file → {orig: Blob, thumb: Blob}
        d.createObjectStore("kv");                            // guide · ai · …
        d.createObjectStore("logs", {keyPath: "name"});       // {name, text, created}
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(new Error("이 기기 저장소를 열지 못했습니다: " + (r.error && r.error.message)));
      r.onblocked = () => no(new Error("다른 탭에서 웹앱이 열려 있어 저장소를 열 수 없습니다. 다른 탭을 닫아 주세요."));
    });
    return dbp;
  }
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function tx(stores, mode, fn) {
    const d = await db(), t = d.transaction(stores, mode);
    const S = Array.isArray(stores) ? Object.fromEntries(stores.map(s => [s, t.objectStore(s)])) : t.objectStore(stores);
    const done = new Promise((ok, no) => { t.oncomplete = ok; t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error("저장 중단(저장 공간이 부족할 수 있습니다)")); });
    const out = await fn(S);
    await done;
    return out;
  }
  const kvGet = k => tx("kv", "readonly", s => req(s.get(k)));
  const kvSet = (k, v) => tx("kv", "readwrite", s => { s.put(v, k); });
  const rec = id => tx("projects", "readonly", s => req(s.get(id)));

  /* ── 사진 주소(blob:) — 화면 코드는 thumbUrl 등을 바로(동기) 부르므로 get/list 때 미리 만들어 둔다 ── */
  const URLS = new Map(), UID = new Map();
  const BLANK = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><rect width="4" height="3" fill="#dfe5f3"/></svg>');
  function setUrl(key, blob) { if (!blob) return; const o = URLS.get(key); if (o) URL.revokeObjectURL(o); URLS.set(key, URL.createObjectURL(blob)); }
  async function loadUrls(uid, files, which = ["thumb", "orig"]) {
    const need = files.filter(f => which.some(w => !URLS.has(`${uid}/${f}|${w}`)));
    if (!need.length) return;
    const got = await tx("photos", "readonly", s => Promise.all(need.map(f => req(s.get(`${uid}/${f}`)))));
    need.forEach((f, i) => { const g = got[i]; if (!g) return; for (const w of which) if (!URLS.has(`${uid}/${f}|${w}`)) setUrl(`${uid}/${f}|${w}`, g[w]); });
  }
  const url = (id, file, w) => URLS.get(`${UID.get(id)}/${file}|${w}`) || BLANK;

  /* ── 이름 ── */
  function cleanName(name) {
    let n = String(name || "").trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
    if (/^(CON|PRN|AUX|NUL|COM\d|LPT\d)$/i.test(n) || n.startsWith(".")) n = "_" + n;   // PC 와 같은 규칙(나중에 PC 로 옮겨도 쓸 수 있게)
    return n.slice(0, 80);
  }
  async function ids() { return tx("projects", "readonly", s => req(s.getAllKeys())); }
  async function defaultName() {
    const have = new Set((await ids()).map(x => x.toLowerCase())), base = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    let n = base, i = 2; while (have.has(n.toLowerCase())) n = `${base}_${i++}`; return n;
  }
  async function checkName(name) {
    const n = cleanName(name); if (!n) return defaultName();
    if ((await ids()).some(x => x.toLowerCase() === n.toLowerCase())) throw new Error(`'${n}' 은(는) 이미 있는 프로젝트 이름입니다.`);
    return n;
  }
  function unique(fn, used) {
    const m = fn.match(/^(.*?)(\.[^.]*)?$/), base = m[1] || "photo", ext = m[2] || ".jpg";
    let n = base + ext, i = 2; while (used.has(n.toLowerCase())) n = `${base}_${i++}${ext}`;
    used.add(n.toLowerCase()); return n;
  }

  /* ── 사진 읽기 · 미리보기 · 찍은 시각 ── */
  async function decode(blob) {
    try { return await createImageBitmap(blob); }               // EXIF 방향은 브라우저가 맞춤
    catch (e) {
      const u = URL.createObjectURL(blob);
      try { const im = new Image(); im.src = u; await im.decode(); return im; }
      finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
    }
  }
  const dims = im => [im.naturalWidth || im.width, im.naturalHeight || im.height];
  function scaled(im, px) {
    const [w, h] = dims(im), k = Math.min(1, px / Math.max(w, h));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    return c;
  }
  const toBlob = (c, type = "image/jpeg", q = 0.82) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("그림을 만들지 못했습니다")), type, q));
  /** JPG 에 '찍은 날짜'(EXIF DateTime · DateTimeOriginal · DateTimeDigitized, 이 기기 시간대)를 새로 적어 넣는다.
      canvas 로 만든 JPG 는 EXIF 가 없으므로 APP0(JFIF) 뒤에 작은 APP1(Exif) 조각을 끼운다. */
  async function withDate(blob, d) {
    const s = `${d.getFullYear()}:${two(d.getMonth() + 1)}:${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}\0`;
    const T = new Uint8Array(128), v = new DataView(T.buffer);
    T.set([0x49, 0x49, 0x2A, 0x00]); v.setUint32(4, 8, true);                     // TIFF 머리(작은 끝), IFD0 = 8
    const ent = (o, tag, type, cnt, val) => { v.setUint16(o, tag, true); v.setUint16(o + 2, type, true); v.setUint32(o + 4, cnt, true); v.setUint32(o + 8, val, true); };
    v.setUint16(8, 2, true); ent(10, 0x0132, 2, 20, 68); ent(22, 0x8769, 4, 1, 38); v.setUint32(34, 0, true);       // IFD0: DateTime · Exif IFD 위치
    v.setUint16(38, 2, true); ent(40, 0x9003, 2, 20, 88); ent(52, 0x9004, 2, 20, 108); v.setUint32(64, 0, true);   // Exif IFD: 찍은 날짜 · 디지털화 날짜
    for (const o of [68, 88, 108]) for (let i = 0; i < 20; i++) T[o + i] = s.charCodeAt(i);
    const app1 = new Uint8Array(4 + 6 + T.length), av = new DataView(app1.buffer);
    av.setUint16(0, 0xFFE1); av.setUint16(2, 2 + 6 + T.length); app1.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); app1.set(T, 10);
    const J = new Uint8Array(await blob.arrayBuffer()), jv = new DataView(J.buffer);
    let at = 2; if (jv.getUint16(2) === 0xFFE0) at = 4 + jv.getUint16(4);         // JFIF 조각 뒤
    return new Blob([J.slice(0, at), app1, J.slice(at)], {type: "image/jpeg"});
  }
  async function jpeg(blob, px, q = 0.82) { const im = await decode(blob); try { return await toBlob(scaled(im, px), "image/jpeg", q); } finally { im.close && im.close(); } }
  function placeholder(ext) {
    const c = document.createElement("canvas"); c.width = THUMB_PX; c.height = THUMB_PX * .75; const g = c.getContext("2d");
    g.fillStyle = "#d6dcea"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#505a78"; g.font = "28px sans-serif"; g.textAlign = "center";
    g.fillText(`${ext.toUpperCase()} (미리보기 없음)`, c.width / 2, c.height / 2); return toBlob(c);
  }
  async function taken(blob) {                                 // JPEG EXIF DateTimeOriginal(없으면 DateTime) → "YYYY-MM-DD HH:MM:SS"
    try {
      const b = new DataView(await blob.slice(0, 256 * 1024).arrayBuffer());
      if (b.getUint16(0) !== 0xFFD8) return null;
      let o = 2;
      while (o + 4 < b.byteLength) {
        const mk = b.getUint16(o), len = b.getUint16(o + 2);
        if (mk === 0xFFE1 && b.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = b.getUint16(t) === 0x4949, u16 = p => b.getUint16(t + p, le), u32 = p => b.getUint32(t + p, le);
          const ifd = (p, want) => { const n = u16(p), r = {}; for (let i = 0; i < n; i++) { const e = p + 2 + i * 12, tag = u16(e); if (want.includes(tag)) r[tag] = [u16(e + 2), u32(e + 4), u32(e + 8)]; } return r; };
          const str = ([type, cnt, off]) => { if (type !== 2) return null; let s = ""; for (let i = 0; i < cnt - 1; i++) s += String.fromCharCode(b.getUint8(t + off + i)); return s; };
          const i0 = ifd(u32(4), [0x8769, 0x0132]);
          let v = null;
          if (i0[0x8769]) { const ex = ifd(i0[0x8769][2], [0x9003]); if (ex[0x9003]) v = str(ex[0x9003]); }
          if (!v && i0[0x0132]) v = str(i0[0x0132]);
          return v && /^\d{4}:\d\d:\d\d/.test(v) ? v.replace(":", "-").replace(":", "-") : null;
        }
        if ((mk & 0xFF00) !== 0xFF00 || mk === 0xFFDA) break;
        o += 2 + len;
      }
    } catch (e) {}
    return null;
  }
  /** 고른 사진(File) → 저장 · 미리보기 → 사진 정보 목록 */
  async function importPhotos(uid, files, used, progress) {
    const out = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i], fn = unique(f.name || `photo_${i + 1}.jpg`, used);
      progress && progress(i, files.length, `사진 저장 중 (${i + 1}/${files.length}) ${fn}`);
      let info = {file: fn}, thumb;
      try {
        const im = await decode(f); const [w, h] = dims(im);
        thumb = await toBlob(scaled(im, THUMB_PX)); im.close && im.close();
        info = {file: fn, w, h, taken: await taken(f)};
      } catch (e) {
        const ext = (fn.split(".").pop() || "?").toLowerCase();
        thumb = await placeholder(ext); info = {file: fn, w: 0, h: 0, taken: null, thumb_error: ext};
      }
      await tx("photos", "readwrite", s => { s.put({orig: f, thumb, type: f.type || ""}, `${uid}/${fn}`); });
      setUrl(`${uid}/${fn}|thumb`, thumb); setUrl(`${uid}/${fn}|orig`, f);
      out.push(info);
    }
    progress && progress(1, 1, "완료");
    return out;
  }
  async function cleanup(uid, keepLower) {                    // 목록에 없는 사진(빼거나 추가만 하고 저장 안 한 것) 지우기
    await tx("photos", "readwrite", async s => {
      const keys = await req(s.getAllKeys());
      for (const k of keys) if (k.startsWith(uid + "/") && !keepLower.has(k.slice(uid.length + 1).toLowerCase())) s.delete(k);
    });
  }
  const newUid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* ── 진행 기록(⚙ 설정 › 진행 기록) — 성공하면 지우고 실패 · 중단만 최근 20개 ── */
  function makeLog(kind, job) {
    const d = new Date(), stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    const name = `${stamp}_${kind}.txt`, t0 = performance.now(), lines = [`블로그 초안 웹앱 진행 기록 — ${kind} · ${now().replace("T", " ")}`, `기기: ${navigator.userAgent}`];
    let timer = null;
    const flush = () => { clearTimeout(timer); timer = null; return tx("logs", "readwrite", s => { s.put({name, text: lines.join("\n") + "\n", created: Date.now()}); }).catch(() => {}); };
    job.logfile = name;
    const log = msg => {
      const t = (performance.now() - t0) / 1000;
      job.log.push([t, msg]); job.msg = msg; lines.push(`${new Date().toTimeString().slice(0, 8)} +${t.toFixed(1)}초  ${msg}`);
      if (!timer) timer = setTimeout(flush, 400);
    };
    log.finish = async (ok, extra) => {
      if (extra) lines.push("", extra);
      if (ok) { clearTimeout(timer); await tx("logs", "readwrite", s => { s.delete(name); }).catch(() => {}); job.logfile = null; job.log_deleted = true; }
      else { await flush(); await pruneLogs(); }
    };
    return log;
  }
  async function pruneLogs() {
    await tx("logs", "readwrite", async s => { const k = (await req(s.getAllKeys())).sort(); for (const x of k.slice(0, -KEEP_LOGS)) s.delete(x); });
  }

  /* ── AI 설정 · 키(이 기기 저장소에만) ── */
  async function aiCfg() {
    const v = (await kvGet("ai")) || {};
    return {anthropic: {...AI_DEFAULTS.anthropic, ...(v.anthropic || {})}, gemini: {...AI_DEFAULTS.gemini, ...(v.gemini || {})}, image_px: AI_DEFAULTS.image_px};
  }
  async function aiPatch(prov, patch) { const v = (await kvGet("ai")) || {}; v[prov] = {...(v[prov] || {}), ...patch}; await kvSet("ai", v); }
  const mask = k => !k ? "" : k.length > 12 ? k.slice(0, 6) + "…" + k.slice(-4) : "…" + k.slice(-2);
  const base = prov => localStorage.getItem("blog.test.base." + prov) || (prov === "anthropic" ? "https://api.anthropic.com" : "https://generativelanguage.googleapis.com/v1beta");

  class ProviderError extends Error {}
  class ToolUnavailable extends ProviderError {}
  class TimeoutErr extends ProviderError {}
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const NET_A = "연결 실패 — 인터넷 연결을 확인하세요(와이파이 · 셀룰러). 계속 안 되면 ⚙ 설정 › 진행 기록을 PC 로 보내 주세요";

  /** fetch + 무응답 시간 제한(조각이 올 때마다 연장) */
  function idleFetch(urlStr, opt, idleSec, isCancelled) {
    const ctl = new AbortController(); let why = null;
    const arm = () => { clearTimeout(ctl.t); ctl.t = setTimeout(() => { why = "timeout"; ctl.abort(); }, idleSec * 1000); };
    const iv = setInterval(() => { if (isCancelled && isCancelled()) { why = "cancel"; ctl.abort(); } }, 300);
    arm();
    const done = () => { clearTimeout(ctl.t); clearInterval(iv); };
    const p = fetch(urlStr, {...opt, signal: ctl.signal}).catch(e => { done(); throw why === "timeout" ? new TimeoutErr("timeout") : why === "cancel" ? new ProviderError("중단됨") : e; });
    return {p, arm, done, why: () => why};
  }
  /** SSE 읽기 — onEvent(이벤트 이름, data 객체) */
  async function readSSE(resp, h, onEvent) {
    const rd = resp.body.getReader(), dec = new TextDecoder(); let buf = "", got = 0;
    try {
      for (;;) {
        let r;
        try { r = await rd.read(); }
        catch (e) { throw h.why() === "timeout" ? new TimeoutErr("timeout") : h.why() === "cancel" ? new ProviderError("중단됨") : new ProviderError("받는 중 연결이 끊어짐 — 다시 시도하세요"); }
        if (r.done) break;
        h.arm(); got += r.value.length; buf += dec.decode(r.value, {stream: true});
        let i;
        while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
          let ev = "message", data = "";
          for (const line of chunk.split(/\r?\n/)) {
            if (line.startsWith("event:")) ev = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (data) { let j; try { j = JSON.parse(data); } catch (e) { continue; } onEvent(ev, j, got); }
        }
      }
    } finally { h.done(); }
    return got;
  }
  async function errJson(resp) { try { const j = await resp.json(); return Array.isArray(j) ? j[0] || {} : j; } catch (e) { return {}; } }

  /* 사진 → [(번호, base64 jpg | null)] */
  async function aiImages(uid, photos, px, log) {
    const out = []; let total = 0;
    for (let i = 0; i < photos.length; i++) {
      const ph = photos[i];
      if (ph.thumb_error) { out.push([i + 1, null]); continue; }
      const g = await tx("photos", "readonly", s => req(s.get(`${uid}/${ph.file}`)));
      if (!g) { out.push([i + 1, null]); continue; }
      const b = await jpeg(g.orig, px); total += b.size;
      const s64 = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1]); fr.onerror = no; fr.readAsDataURL(b); });
      out.push([i + 1, s64]);
    }
    const skip = out.filter(x => !x[1]).map(x => two(x[0]));
    log(`사진 ${out.length}장 준비 — 보낼 사진 ${out.length - skip.length}장 · ${Math.round(total / 1024)}KB (긴 변 ${px}px)` + (skip.length ? ` · 못 보내는 사진 ${skip.join(", ")}` : ""));
    return out;
  }
  function domains(urls) {
    const s = new Set();
    for (const u of urls) { try { s.add(new URL(u).hostname.replace(/^www\./, "")); } catch (e) {} }
    return [...s];
  }

  /* ── ② Anthropic — 브라우저에서 직접(스트리밍: 답이 오는 동안 연결이 놀지 않게) ── */
  function aHeaders(key) {
    return {"x-api-key": key, "anthropic-version": ANTHROPIC_VERSION, "content-type": "application/json",
            "anthropic-dangerous-direct-browser-access": "true"};          // Anthropic 이 브라우저 직접 호출을 허용하는 표시
  }
  async function aTest(key) {
    const c = (await aiCfg()).anthropic; key = key || c.key;
    if (!key) return {ok: false, msg: "Anthropic API 키가 없습니다"};
    let r; try { r = await fetch(`${base("anthropic")}/v1/models/${encodeURIComponent(c.model)}`, {headers: aHeaders(key)}); }
    catch (e) { return {ok: false, msg: NET_A}; }
    if (r.ok) { const j = await r.json().catch(() => ({})); return {ok: true, msg: `연결 성공 · 모델 ${j.id || c.model}`}; }
    if (r.status === 401) return {ok: false, msg: "키가 올바르지 않습니다 (401)"};
    if (r.status === 403) return {ok: false, msg: "이 키로는 사용할 수 없습니다 (403)"};
    if (r.status === 404) return {ok: false, msg: `모델 '${c.model}' 를 찾을 수 없습니다 — 모델 이름을 확인하세요`};
    const j = await errJson(r); return {ok: false, msg: `오류 ${r.status}: ${(j.error || {}).message || ""}`};
  }
  /** 받은 블록을 다음 요청(pause_turn 이어서)에 그대로 돌려보낼 때: 마지막 fallback 앞의 생각 · 짝 없는 도구 블록은 뺀다(공식 문서 규칙) */
  function echoContent(blocks) {
    const lastFb = blocks.map(b => b.type).lastIndexOf("fallback");
    const results = new Set(blocks.filter(b => b.tool_use_id).map(b => b.tool_use_id));
    return blocks.filter((b, i) => {
      if (i >= lastFb) return true;
      if (["thinking", "redacted_thinking", "connector_text", "tool_use"].includes(b.type)) return false;
      if (b.type === "server_tool_use") return results.has(b.id);
      return true;
    });
  }
  async function aCall(imgs, prompt, urls, log, isCancelled, useTool = true) {
    const c = (await aiCfg()).anthropic, key = c.key;
    if (!key) throw new ProviderError("Anthropic API 키가 없습니다 — ⚙ 설정 › AI 키에서 입력하세요");
    const content = [];
    for (const [n, b] of imgs) { if (!b) continue; content.push({type: "text", text: `사진 ${two(n)}`}, {type: "image", source: {type: "base64", media_type: "image/jpeg", data: b}}); }
    content.push({type: "text", text: prompt});
    const body = {model: c.model, max_tokens: +c.max_tokens || 16000, fallbacks: "default", thinking: {type: "adaptive"},
                  output_config: {effort: c.effort || "medium"}, stream: true};
    if (urls.length && useTool) {
      body.tools = [{type: "web_fetch_20260318", name: "web_fetch", allowed_domains: domains(urls), max_uses: Math.max(2, urls.length * 2), max_content_tokens: 20000}];
      log(`공식 사이트 읽기 기능 켬 — 이 사이트만 허용: ${domains(urls).join(", ")}`);
    }
    const messages = [{role: "user", content}], usage = {input: 0, output: 0, fetches: 0, model: c.model}, texts = [];
    let last = null;
    for (let turn = 0; turn < 5; turn++) {
      if (isCancelled()) throw new ProviderError("중단됨");
      log(turn === 0 ? "Anthropic 에 요청 보냄 — 답을 기다리는 중(보통 30초~2분)" : `공식 사이트를 읽는 중이라 이어서 요청 (${turn}/4)`);
      const h = idleFetch(`${base("anthropic")}/v1/messages`, {method: "POST", headers: {...aHeaders(key), "anthropic-beta": "server-side-fallback-2026-07-01"},
        body: JSON.stringify({...body, messages})}, 180, isCancelled);
      let resp;
      try { resp = await h.p; }
      catch (e) { if (e instanceof ProviderError) throw e.message === "timeout" ? new ProviderError("응답 시간 초과 — 180초 동안 답이 없었습니다. 다시 시도하세요") : e; throw new ProviderError(NET_A); }
      if (!resp.ok) {
        h.done(); const j = await errJson(resp), m = (j.error || {}).message || "";
        if (resp.status === 401) throw new ProviderError("Anthropic API 키가 올바르지 않습니다 (401) — ⚙ 설정 › AI 키에서 바꾸세요");
        if (resp.status === 403) throw new ProviderError(`권한 없음 (403): ${m}`);
        if (resp.status === 404) throw new ProviderError(`모델 '${c.model}' 없음 — ⚙ 설정 › AI 키에서 모델 이름 확인`);
        if (resp.status === 429) throw new ProviderError("호출 한도 초과 (429) — 잠시 뒤 다시 시도하세요");
        if (resp.status === 400 && body.tools && /web.?fetch/i.test(m)) throw new ToolUnavailable(`공식 사이트 읽기 기능을 쓸 수 없음 (400): ${m.slice(0, 200)}`);
        if (resp.status === 400) throw new ProviderError(`요청 오류 (400): ${m}`);
        throw new ProviderError(`Anthropic 서버 오류 (${resp.status}) — 잠시 뒤 다시 시도하세요`);
      }
      const blocks = [], json = {}; let stop = null, stopDetails = null, model = c.model, inTok = 0, outTok = 0, fetches = 0, chars = 0, tl = performance.now(), err = null;
      const t0 = performance.now();
      await readSSE(resp, h, (ev, d, got) => {
        if (d.type === "message_start") { model = d.message.model || model; inTok = Math.max(inTok, (d.message.usage || {}).input_tokens || 0); log("응답 시작 — 답을 받는 중"); }
        else if (d.type === "content_block_start") {
          blocks[d.index] = JSON.parse(JSON.stringify(d.content_block));
          const b = blocks[d.index];
          if (b.type === "web_fetch_tool_result") { const ec = (b.content || {}).error_code; log(`링크 읽기 ${ec ? "실패 — " + ec : "성공 — " + ((b.content || {}).url || "")}`); }
          if (b.type === "fallback") log(`안전 분류기 때문에 다른 모델로 이어서 씀 → ${(b.to || {}).model || "?"}`);
        } else if (d.type === "content_block_delta") {
          const b = blocks[d.index], x = d.delta; if (!b) return;
          if (x.type === "text_delta") { b.text = (b.text || "") + x.text; chars += x.text.length; }
          else if (x.type === "input_json_delta") json[d.index] = (json[d.index] || "") + x.partial_json;
          else if (x.type === "thinking_delta") b.thinking = (b.thinking || "") + x.thinking;
          else if (x.type === "signature_delta") b.signature = x.signature;
          else if (x.type === "citations_delta") (b.citations = b.citations || []).push(x.citation);
        } else if (d.type === "content_block_stop") {
          if (json[d.index] != null) { try { blocks[d.index].input = JSON.parse(json[d.index] || "{}"); } catch (e) {} }
        } else if (d.type === "message_delta") {
          stop = d.delta.stop_reason || stop; stopDetails = d.delta.stop_details || stopDetails;
          const u = d.usage || {}; outTok = Math.max(outTok, u.output_tokens || 0); inTok = Math.max(inTok, u.input_tokens || 0);
          fetches = Math.max(fetches, ((u.server_tool_use || {}).web_fetch_requests) || 0);
        } else if (d.type === "error") err = (d.error || {});
        if (performance.now() - tl > 3000) { log(`받는 중 — 글 ${chars.toLocaleString()}자 (${((performance.now() - t0) / 1000).toFixed(0)}초)`); tl = performance.now(); }
      });
      if (err) throw new ProviderError(err.type === "overloaded_error" ? "Anthropic 서버가 바쁩니다(과부하) — 잠시 뒤 다시 시도하세요" : `Anthropic 오류: ${err.message || err.type}`);
      usage.input += inTok; usage.output += outTok; usage.fetches += fetches; usage.model = model;
      for (const b of blocks) if (b && b.type === "text") texts.push(b.text || "");
      last = {stop, stopDetails};
      if (stop === "pause_turn") { messages.push({role: "assistant", content: echoContent(blocks.filter(Boolean))}); continue; }
      break;
    }
    if (last.stop === "pause_turn") throw new ProviderError("공식 사이트 읽기가 너무 오래 걸려 멈췄습니다 — 링크를 줄이거나 다시 시도하세요");
    if (last.stop === "refusal") throw new ProviderError(`AI 가 이 요청을 거절했습니다(분류: ${(last.stopDetails || {}).category || "-"}) — ① AI 무료 반자동으로 써 보세요`);
    if (last.stop === "max_tokens") throw new ProviderError("답이 너무 길어 잘렸습니다 — 사진 수를 줄이거나 다시 시도하세요");
    const text = texts.join("\n");
    if (!text.trim()) throw new ProviderError("빈 답변을 받았습니다 — 다시 시도하세요");
    usage.cost_usd = Math.round((usage.input / 1e6 * c.price_in_per_mtok + usage.output / 1e6 * c.price_out_per_mtok) * 1e4) / 1e4;
    log(`답 받음 — ${text.length.toLocaleString()}자 · 토큰 입력 ${usage.input.toLocaleString()} / 출력 ${usage.output.toLocaleString()} · 링크 읽기 ${usage.fetches}번 · 약 $${usage.cost_usd}`);
    return [text, usage];
  }

  /* ── ③ Gemini — REST(스트리밍 기본, 무응답 timeout_sec 이면 방식을 바꿔 한 번 더, 429 는 기다렸다 재시도) ── */
  const gHeaders = key => ({"x-goog-api-key": key, "Content-Type": "application/json"});
  async function gReq(method, path, key, body, {timeout = 120, log = () => {}, stream = false, isCancelled} = {}) {
    if (stream) path = path.replace(":generateContent", ":streamGenerateContent") + "?alt=sse";
    const data = body ? JSON.stringify(body) : null, t0 = performance.now(), el = () => ((performance.now() - t0) / 1000);
    if (data) log(`보내는 중 — ${Math.round(data.length / 1024)}KB (${stream ? "스트리밍" : "한 번에 받기"}, 무응답 ${timeout}초면 시간 초과)`);
    const tick = data ? setInterval(() => log(`Gemini 응답 기다리는 중 — ${el().toFixed(0)}초`), 5000) : null;
    const h = idleFetch(base("gemini") + path, {method, headers: gHeaders(key), body: data || undefined}, timeout, isCancelled);
    let resp;
    try { resp = await h.p; }
    catch (e) {
      clearInterval(tick);
      if (e instanceof TimeoutErr) throw new TimeoutErr(`응답 시간 초과 — 요청을 보낸 뒤 ${el().toFixed(0)}초 동안 Gemini 답이 오지 않았습니다(무응답 한도 ${timeout}초). ⚙ 설정 › AI 키 › 🔍 연결 진단을 해 보세요`);
      if (e instanceof ProviderError) throw e;
      throw new ProviderError("연결 실패 — 인터넷 연결을 확인하세요(와이파이 · 셀룰러). 회사 · 학교 와이파이라면 generativelanguage.googleapis.com 이 막혀 있을 수 있습니다");
    }
    clearInterval(tick);
    log(`응답 시작 (HTTP ${resp.status}, ${el().toFixed(1)}초)`);
    if (!resp.ok) { h.done(); const j = await errJson(resp); log(`HTTP ${resp.status} ${((j.error || {}).message || "").slice(0, 120)}`); return [resp.status, j, resp.headers]; }
    if (!stream) {
      let j; try { j = await resp.json(); } catch (e) { throw h.why() === "timeout" ? new TimeoutErr(`응답 시간 초과 — 받는 중 ${timeout}초 멈춤`) : new ProviderError("응답을 읽지 못했습니다"); } finally { h.done(); }
      log(`응답 받음 (${el().toFixed(1)}초)`); return [resp.status, j, resp.headers];
    }
    const text = []; let lastC = {}, n = 0, tl = performance.now();
    let got;
    try {
      got = await readSSE(resp, h, (ev, ch, g) => {
        n++; lastC = ch;
        for (const c of ch.candidates || []) for (const p of (c.content || {}).parts || []) if (p.text && !p.thought) text.push(p.text);
        if (performance.now() - tl > 2000) { log(`받는 중 — 조각 ${n}개 · ${(g / 1024).toFixed(1)}KB (${el().toFixed(0)}초)`); tl = performance.now(); }
      });
    } catch (e) { if (e instanceof TimeoutErr) throw new TimeoutErr(`응답 시간 초과 — 받는 중 ${timeout}초 동안 멈춤`); throw e; }
    log(`응답 다 받음 — 조각 ${n}개 · ${(got / 1024).toFixed(1)}KB (${el().toFixed(1)}초)`);
    const cand = (lastC.candidates || [{}])[0];
    return [200, {candidates: [{content: {parts: [{text: text.join("")}]}, finishReason: cand.finishReason, urlContextMetadata: cand.urlContextMetadata || cand.url_context_metadata}],
                  usageMetadata: lastC.usageMetadata || {}, modelVersion: lastC.modelVersion}, resp.headers];
  }
  function retryDelay(j, headers, attempt) {
    for (const d of ((j.error || {}).details || [])) {
      if (String(d["@type"] || "").endsWith("RetryInfo") && d.retryDelay) { const m = /([\d.]+)s/.exec(d.retryDelay); if (m) return Math.min(120, +m[1] + 1); }
    }
    const ra = headers && headers.get && headers.get("Retry-After"); if (ra && /^\d+$/.test(ra)) return Math.min(120, +ra);
    return Math.min(120, 10 * 2 ** attempt);
  }
  async function gTest(key) {
    const c = (await aiCfg()).gemini; key = key || c.key;
    if (!key) return {ok: false, msg: "Gemini API 키가 없습니다"};
    let st, j; try { [st, j] = await gReq("GET", `/models/${c.model}`, key, null, {timeout: 30}); } catch (e) { return {ok: false, msg: e.message}; }
    if (st === 200) return {ok: true, msg: `연결 성공 · 모델 ${j.name || c.model} (키 · 모델 확인만 — 실제 요청까지 보려면 🔍 연결 진단)`};
    const m = (j.error || {}).message || "";
    if ([400, 401, 403].includes(st) && /API key/.test(m)) return {ok: false, msg: "키가 올바르지 않습니다"};
    if (st === 404) return {ok: false, msg: `모델 '${c.model}' 를 찾을 수 없습니다 — 모델 이름을 확인하세요`};
    return {ok: false, msg: `오류 ${st}: ${m.slice(0, 200)}`};
  }
  async function gCall(imgs, prompt, urls, log, isCancelled, useTool = true) {
    const c = (await aiCfg()).gemini, key = c.key;
    if (!key) throw new ProviderError("Gemini API 키가 없습니다 — ⚙ 설정 › AI 키에서 입력하세요");
    if (!c.consent) throw new ProviderError("무료 등급 사용 동의가 필요합니다 — ⚙ 설정 › AI 키에서 동의하세요");
    const parts = [];
    for (const [n, b] of imgs) { if (!b) continue; parts.push({text: `사진 ${two(n)}`}, {inline_data: {mime_type: "image/jpeg", data: b}}); }
    parts.push({text: prompt});
    const body = {contents: [{role: "user", parts}]};
    if (urls.length && useTool) { body.tools = [{url_context: {}}]; log("공식 사이트 읽기 기능(url_context) 켬 — 지시문의 링크만 열도록 지시"); }
    const tries = +c.max_retries || 4, timeout = +c.timeout_sec || 120; let stream = c.stream !== false, timeouts = 0, st, j, h;
    for (let attempt = 0; attempt <= tries; attempt++) {
      if (isCancelled()) throw new ProviderError("중단됨");
      try { [st, j, h] = await gReq("POST", `/models/${c.model}:generateContent`, key, body, {timeout, log, stream, isCancelled}); }
      catch (e) {
        if (!(e instanceof TimeoutErr) || ++timeouts > 1 || isCancelled()) throw e;
        log(`⚠ ${e.message}`); stream = !stream; log(`한 번 더 시도 — 이번에는 ${stream ? "스트리밍" : "한 번에 받기"} 방식`); continue;
      }
      if (st === 200) break;
      const m = (j.error || {}).message || "";
      if (st === 400 && body.tools && /url_context|url context|[Tt]ool/.test(m)) throw new ToolUnavailable(`공식 사이트 읽기 기능(url_context)을 쓸 수 없음 (400): ${m.slice(0, 200)}`);
      if ([429, 500, 503].includes(st) && attempt < tries) {
        const d = retryDelay(j, h, attempt);
        log(`${st === 429 ? "호출 제한(무료 등급 한도)" : "서버 일시 오류"} — ${Math.round(d)}초 기다린 뒤 다시 시도 (${attempt + 1}/${tries})`);
        const end = Date.now() + d * 1000; while (Date.now() < end) { if (isCancelled()) throw new ProviderError("중단됨"); await sleep(300); }
        continue;
      }
      if ([400, 401, 403].includes(st) && /API key/.test(m)) throw new ProviderError("Gemini API 키가 올바르지 않습니다 — ⚙ 설정 › AI 키에서 바꾸세요");
      if (st === 404) throw new ProviderError(`모델 '${c.model}' 없음 — ⚙ 설정 › AI 키에서 모델 이름 확인`);
      if (st === 429) throw new ProviderError("무료 등급 호출 한도를 다 썼습니다(무료: 1분에 5번 · 하루 20번) — 잠시 뒤, 또는 내일(미국 태평양 자정에 초기화) 다시 시도하세요");
      throw new ProviderError(`Gemini 오류 ${st}: ${m.slice(0, 300)}`);
    }
    if (st !== 200) throw new ProviderError("Gemini 에서 답을 받지 못했습니다");
    const cand = (j.candidates || [{}])[0];
    if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "IMAGE_SAFETY"].includes(cand.finishReason)) throw new ProviderError(`Gemini 가 안전 필터로 답을 막았습니다 (${cand.finishReason}) — ① AI 무료 반자동으로 써 보세요`);
    if (cand.finishReason === "MAX_TOKENS") throw new ProviderError("답이 너무 길어 잘렸습니다 — 사진 수를 줄이거나 다시 시도하세요");
    const text = ((cand.content || {}).parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
    if (!text.trim()) throw new ProviderError(`빈 답변 (finishReason=${cand.finishReason})`);
    const md = cand.urlContextMetadata || cand.url_context_metadata || {};
    for (const m of md.urlMetadata || md.url_metadata || []) log(`링크 읽기 — ${m.retrievedUrl || m.retrieved_url}: ${m.urlRetrievalStatus || m.url_retrieval_status}`);
    const um = j.usageMetadata || {};
    log(`답 받음 — ${text.length.toLocaleString()}자 · 토큰 입력 ${(um.promptTokenCount || 0).toLocaleString()} / 출력 ${(um.candidatesTokenCount || 0).toLocaleString()}`);
    return [text, {input: um.promptTokenCount || 0, output: um.candidatesTokenCount || 0, model: j.modelVersion || c.model}];
  }
  /** 🔍 연결 진단(아이패드) — 브라우저는 DNS · 인증서를 볼 수 없어 키 확인 · 짧은 글 · 스트리밍 · 사진 요청만 */
  async function gDiagnose(key, log, isCancelled) {
    const c = (await aiCfg()).gemini; key = key || c.key; const to = +c.timeout_sec || 120;
    log(`환경 — ${navigator.userAgent} · 모델 ${c.model} · 스트리밍 ${c.stream !== false} · 무응답 한도 ${to}초 · 온라인 ${navigator.onLine}`);
    if (!key) { log("❌ Gemini API 키가 없습니다 — ⚙ 설정 › AI 키에서 입력"); return {ok: false, summary: "키 없음"}; }
    let t = performance.now();
    try {
      const [st, j] = await gReq("GET", `/models/${c.model}`, key, null, {timeout: 30});
      log(`${st === 200 ? "✅" : "❌"} 1 키·모델 확인 HTTP ${st} (${((performance.now() - t) / 1000).toFixed(1)}초) ${st === 200 ? "" : ((j.error || {}).message || "").slice(0, 150)}`);
      if (st !== 200) return {ok: false, summary: `키·모델 확인 실패 HTTP ${st}`};
    } catch (e) { log(`❌ 1 키·모델 확인: ${e.message}`); return {ok: false, summary: "연결 실패 — 인터넷 · 와이파이 확인"}; }
    const tiny = {contents: [{role: "user", parts: [{text: "Reply with just: OK"}]}]};
    const nc = document.createElement("canvas"); nc.width = 1280; nc.height = 960; const g = nc.getContext("2d"), id = g.createImageData(320, 240);
    for (let i = 0; i < id.data.length; i++) id.data[i] = i % 4 === 3 ? 255 : Math.random() * 255;
    const sc = document.createElement("canvas"); sc.width = 320; sc.height = 240; sc.getContext("2d").putImageData(id, 0, 0); g.drawImage(sc, 0, 0, 1280, 960);
    const img = String(nc.toDataURL("image/jpeg", 0.85)).split(",")[1];
    const steps = [["2 짧은 글 요청(한 번에 받기)", tiny, false], ["3 짧은 글 요청(스트리밍)", tiny, true],
      [`4 사진 요청(${Math.round(img.length * .75 / 1024)}KB 시험 그림, 스트리밍)`, {contents: [{role: "user", parts: [{inline_data: {mime_type: "image/jpeg", data: img}}, {text: "What is in this image? Answer in 3 words."}]}]}, true]];
    let allok = true; const okk = {};
    for (const [name, body, stream] of steps) {
      if (isCancelled()) { log("취소됨"); break; }
      t = performance.now(); log(`… ${name} 시작`);
      try {
        const [st, j] = await gReq("POST", `/models/${c.model}:generateContent`, key, body, {timeout: Math.min(to, 90), log: m => log("   " + m), stream});
        const txt = ((((j.candidates || [{}])[0].content) || {}).parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
        const ok = st === 200 && !!txt.trim();
        log(`${ok ? "✅" : "❌"} ${name} HTTP ${st} · ${((performance.now() - t) / 1000).toFixed(1)}초 · 답 '${txt.trim().slice(0, 40)}'` + (st === 200 ? "" : ` ${((j.error || {}).message || "").slice(0, 150)}`));
        allok = allok && ok; okk[name[0]] = ok;
        if (st === 429) { log("   무료 등급 한도 — 잠시 뒤 다시 진단하세요"); break; }
      } catch (e) { log(`❌ ${name}: ${e.message}`); allok = false; okk[name[0]] = false; }
    }
    let summ;
    if (allok) summ = "모두 정상 — ③ Gemini 글쓰기를 다시 해 보세요";
    else if (okk[2] && !okk[3]) summ = "스트리밍 방식만 막힘 — 글쓰기는 시간 초과 뒤 '한 번에 받기'로 자동 재시도합니다";
    else if (okk[3] && !okk[2]) summ = "한 번에 받기 방식만 막힘 — 기본(스트리밍)으로 쓰면 됩니다";
    else if (okk[2] && okk[3] && !okk[4]) summ = "짧은 요청은 되지만 사진(큰 요청)이 막힘 — 다른 와이파이 · 셀룰러로 비교해 보세요";
    else if (!okk[2] && !okk[3]) summ = "키 확인은 되지만 생성 요청이 모두 실패 — 기록의 HTTP 번호 · 메시지를 확인(한도 429, 지역 제한 400/403 등)";
    else summ = "일부 실패 — 기록을 확인";
    log(`결과: ${summ}`);
    return {ok: allok, summary: summ};
  }

  /* ── 작업(② ③ 글쓰기 · 연결 진단) — PC 의 runner.py 와 같은 모양 ── */
  const JOBS = new Map();
  function newJob(kind, extra) {
    const id = Math.random().toString(36).slice(2, 10);
    JOBS.set(id, {kind, status: "running", progress: 0, msg: "준비 중", log: [], logfile: null, result: null, error: null, cancel: false, ...extra});
    return id;
  }
  const pub = j => { const o = {...j}; delete o.cancel; o.log = j.log.slice(); return o; };
  async function runWrite(id, provider, pid, prompt) {
    const j = JOBS.get(id), name = provider === "anthropic" ? "②Anthropic" : "③Gemini";
    const log = makeLog(`글쓰기_${name}`, j), isCancelled = () => j.cancel; let ok = false, extra = "";
    try {
      const R = await rec(pid); if (!R) throw new ProviderError("프로젝트를 찾을 수 없습니다");
      const p = R.project, cfg = await aiCfg(), L = p.links || {};
      const urls = L.on ? (L.urls || []).map(u => String(u).trim()).filter(Boolean) : [];
      log(`시작 — ${name} · 모델 ${cfg[provider].model} · 프로젝트 ${pid} · 템플릿 ${p.template} · 사진 ${(p.photos || []).length}장 · 링크 ${urls.length}개 · 지시문 ${prompt.length.toLocaleString()}자`);
      j.progress = 0.1;
      const imgs = await aiImages(R.uid, p.photos || [], cfg.image_px, log);
      if (isCancelled()) throw new ProviderError("중단됨");
      j.progress = 0.25;
      const call = provider === "anthropic" ? aCall : gCall;
      let text, usage;
      try { [text, usage] = await call(imgs, prompt, urls, log, isCancelled); }
      catch (e) {
        if (!(e instanceof ToolUnavailable)) throw e;
        log(`⚠ ${e.message}`);
        log("대체 방법 — 아이패드 웹앱은 링크 글을 직접 읽을 수 없어, 링크 없이 다시 요청합니다(링크는 '열지 못함'으로 표시)");
        j.progress = 0.4;
        [text, usage] = await call(imgs, prompt + "\n\n(이번에는 공식 사이트 링크를 열 수 없습니다. #링크 줄의 상태는 모두 '열지 못함'으로 적고, 링크 내용 없이 입력한 내용만으로 쓰세요.)", urls, log, isCancelled, false);
        usage.links_unread = true;
      }
      j.result = {text, usage}; j.status = "done"; j.progress = 1; ok = true; extra = "사용량 " + JSON.stringify(usage);
      log("완료"); j.msg = "완료";
    } catch (e) {
      j.status = j.cancel ? "canceled" : "failed"; j.error = e.message || String(e);
      log(`❌ ${j.error}`);
      if (!(e instanceof ProviderError)) extra = (e && e.stack) || "";
    }
    await log.finish(ok, extra);
  }
  async function runDiag(id, key) {
    const j = JOBS.get(id), log = makeLog("Gemini_연결진단", j); let ok = false;
    try {
      const r = await gDiagnose(key, log, () => j.cancel);
      j.result = r; j.status = r.ok ? "done" : "failed"; ok = !!r.ok; if (!ok) j.error = r.summary;
    } catch (e) { j.status = "failed"; j.error = `${e.name}: ${e.message}`; log(`❌ ${j.error}`); }
    await log.finish(ok);
  }

  /* ── 지침: 웹앱에 함께 올린 기본 지침(guide/*.md) + 이 기기에서 고친 것(우선) ── */
  const GFILE = {fixed: "guide/고정규칙.md", style: "guide/말투분석.md"};
  async function defaults() {
    const out = {};
    for (const [k, f] of Object.entries(GFILE)) {
      const r = await fetch(f, {cache: "no-cache"}).catch(() => null) || await caches.match(f).catch(() => null);
      if (!r || !r.ok) throw new Error("기본 지침 파일을 읽지 못했습니다(" + f + ") — 인터넷에 연결해 웹앱을 한 번 다시 여세요");
      out[k] = await r.text();
    }
    return out;
  }
  async function guide() {
    const d = await defaults(), o = (await kvGet("guide")) || {};
    return {fixed: o.fixed ?? d.fixed, style: o.style ?? d.style, has_default: {fixed: o.fixed != null, style: o.style != null}, archive: [], edited: {fixed: o.fixed != null, style: o.style != null}};
  }

  /* ── 공개 함수(store_pc.js 와 같은 이름) ── */
  return {
    kind: "ipad",
    async list() {
      const all = await tx("projects", "readonly", s => req(s.getAll()));
      const out = all.map(r => { UID.set(r.id, r.uid); const p = r.project; return {id: r.id, name: r.id, count: (p.photos || []).length, created: p.created || "", cover: (p.photos || [])[0]?.file || null, uid: r.uid}; });
      await Promise.all(out.filter(x => x.cover).map(x => loadUrls(x.uid, [x.cover], ["thumb"])));
      out.sort((a, b) => (b.created || "").localeCompare(a.created || ""));
      return out;
    },
    async get(id) {
      const r = await rec(id); if (!r) throw new Error(`'${id}' 프로젝트가 없습니다`);
      UID.set(id, r.uid);
      const files = (r.project.photos || []).map(x => x.file).concat(((r.project.draft || {}).photos || []).map(x => x.file).filter(Boolean));
      await loadUrls(r.uid, [...new Set(files)]);
      return {project: r.project, mtime: r.mtime};
    },
    /** 사진 선택 창(사진첩) → File 목록. 버튼을 누른 그 순간에 불러야 함(아이패드 규칙) */
    pickPhotos() {
      return new Promise(res => {
        const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.multiple = true;
        inp.style.cssText = "position:fixed;left:-1000px;top:0;opacity:0";
        document.body.appendChild(inp); let done = false;
        const fin = v => { if (done) return; done = true; setTimeout(() => inp.remove(), 0); res(v); };
        inp.onchange = () => fin([...inp.files]);
        inp.addEventListener("cancel", () => fin([]));
        Store._cancelPick = () => fin([]);
        inp.click();
      });
    },
    checkName,
    async create(name, files, onProgress) {
      const id = await checkName(name), uid = newUid();
      const project = {schema: 1, created: now(), photos: [], template: "제품설명", fields: {}, links: {on: false, urls: []}};
      await tx("projects", "readwrite", s => { s.add({id, uid, project, mtime: String(Date.now())}); });
      UID.set(id, uid);
      const photos = await importPhotos(uid, files, new Set(), onProgress);
      const key = x => [x.taken || "9999", x.file.toLowerCase()];                 // PC 와 같은 순서(찍은 시각 → 이름, 글자 코드 순)
      photos.sort((a, b) => { const A = key(a), B = key(b); return A[0] < B[0] ? -1 : A[0] > B[0] ? 1 : A[1] < B[1] ? -1 : A[1] > B[1] ? 1 : 0; });
      project.photos = photos;
      await tx("projects", "readwrite", s => { s.put({id, uid, project, mtime: String(Date.now())}); });
      return id;
    },
    async save(id, project, baseMtime, force) {
      const r = await rec(id); if (!r) throw new Error("프로젝트가 없습니다");
      if (!force && baseMtime && r.mtime !== String(baseMtime)) { const e = new Error("다른 곳에서 먼저 저장되었습니다."); e.conflict = true; throw e; }
      const seen = new Set();
      const have = new Set((await tx("photos", "readonly", s => req(s.getAllKeys()))).filter(k => k.startsWith(r.uid + "/")).map(k => k.slice(r.uid.length + 1).toLowerCase()));
      for (const ph of project.photos || []) {
        const f = String(ph.file || "").toLowerCase();
        if (seen.has(f)) throw new Error(`사진이 두 번 들어 있습니다: ${ph.file}`);
        if (!have.has(f)) throw new Error(`사진 파일이 없습니다: ${ph.file}`);
        seen.add(f);
      }
      const q = {...r.project}; for (const k of ["photos", "template", "fields", "links", "draft"]) if (k in project) q[k] = project[k];
      q.schema = 1; q.updated = now();
      const mtime = String(Math.max(Date.now(), +r.mtime + 1));
      await tx("projects", "readwrite", s => { s.put({...r, project: q, mtime}); });
      const keep = new Set(seen); for (const x of (q.draft || {}).photos || []) if (x.file) keep.add(String(x.file).toLowerCase());
      await cleanup(r.uid, keep);
      return {mtime, project: q};
    },
    async addPhotos(id, files, onProgress) {
      const r = await rec(id); if (!r) throw new Error("프로젝트가 없습니다");
      const used = new Set((await tx("photos", "readonly", s => req(s.getAllKeys()))).filter(k => k.startsWith(r.uid + "/")).map(k => k.slice(r.uid.length + 1).toLowerCase()));
      return importPhotos(r.uid, files, used, onProgress);
    },
    getGuide: guide,
    async saveGuide(fixed, style) {
      const o = (await kvGet("guide")) || {};
      if (fixed != null) o.fixed = fixed; if (style != null) o.style = style;
      await kvSet("guide", o); return guide();
    },
    async resetGuide(which) { const o = (await kvGet("guide")) || {}; delete o[which]; await kvSet("guide", o); return guide(); },
    refTexts: async () => { throw new Error("아이패드 웹앱에는 ref 원고가 없습니다(원고는 올리지 않음). 말투 분석 다시 만들기는 PC 에서 하고 웹앱을 다시 올리세요."); },
    canRegen: false,
    async saveDraft(id, draft, baseSaved, force) {
      if (!draft || !Array.isArray(draft.photos)) throw new Error("초안 형식이 잘못되었습니다.");
      const r = await rec(id); if (!r) throw new Error("프로젝트가 없습니다");
      const cur = r.project.draft || {};
      if (!force && baseSaved != null && (cur.saved || "") !== (baseSaved || "")) { const e = new Error("다른 초안 창에서 먼저 저장되었습니다."); e.conflict = true; throw e; }
      const d = {...draft, saved: new Date().toISOString()};
      const mtime = String(Math.max(Date.now(), +r.mtime + 1));
      await tx("projects", "readwrite", s => { s.put({...r, project: {...r.project, draft: d, updated: now()}, mtime}); });
      return {draft: d, mtime};
    },
    /** 사진 앨범으로 저장용 — 초안 사진 순서대로 '프로젝트명_01.jpg …'.
        사진첩 · 네이버 앱은 '찍은 날짜' 순으로 보여 주므로(사용자 확인 12-09) 모든 사진을 새 JPG(화질 0.93)로 다시 만들고
        찍은 날짜를 01 = 지금, 02 = 1초 뒤 … 로 새로 적는다 → 날짜순 = 초안 순서. 원래 날짜 · 위치 · 카메라 정보는 사본에서 빠짐(사진첩 원본은 그대로).
        이 기기에서 못 여는 사진만 원본 그대로(날짜를 못 바꿈 → missing 이 아니라 keptOrig 로 알림). */
    async exportFiles(id, draft) {
      const r = await rec(id); if (!r) throw new Error("프로젝트가 없습니다");
      const list = ((draft || r.project.draft || {}).photos || []).map(x => x.file).filter(Boolean);
      const files = list.length ? list : (r.project.photos || []).map(x => x.file);
      const width = Math.max(2, String(files.length).length), out = [], missing = [], keptOrig = [];
      const t0 = Date.now();
      for (let i = 0; i < files.length; i++) {
        const g = await tx("photos", "readonly", s => req(s.get(`${r.uid}/${files[i]}`)));
        if (!g) { missing.push(files[i]); continue; }
        const no = String(i + 1).padStart(width, "0"), when = new Date(t0 + i * 1000);
        try {
          const b = await jpeg(g.orig, EXPORT_MAX_PX, 0.93);
          out.push(new File([await withDate(b, when)], `${id}_${no}.jpg`, {type: "image/jpeg", lastModified: when.getTime()}));
        } catch (e) {
          const ext = (files[i].split(".").pop() || "jpg").toLowerCase(); keptOrig.push(files[i]);
          out.push(new File([g.orig], `${id}_${no}.${ext}`, {type: g.orig.type || "application/octet-stream", lastModified: when.getTime()}));
        }
      }
      return {files: out, missing, keptOrig};
    },
    canOpenFolder: false,
    webUrl: (id, file) => url(id, file, "orig"),
    draftUrl: id => `draft.html?p=${encodeURIComponent(id)}`,
    async aiSettings() {
      const c = await aiCfg(), out = {};
      for (const p of ["anthropic", "gemini"]) out[p] = {has_key: !!c[p].key, masked: mask(c[p].key), model: c[p].model, key_unreadable: false};
      out.gemini.consent = !!c.gemini.consent;
      return out;
    },
    aiSetKey: (p, key) => aiPatch(p, {key: String(key || "").trim()}),
    aiSetModel: (p, model) => { if (!String(model || "").trim()) throw new Error("모델 이름을 입력하세요."); return aiPatch(p, {model: String(model).trim()}); },
    aiConsent: v => aiPatch("gemini", {consent: !!v}),
    aiTest: (p, key) => p === "anthropic" ? aTest(key) : gTest(key),
    async aiRun(provider, pid, prompt) {
      if (!String(prompt || "").trim()) throw new Error("지시문이 비어 있습니다.");
      const id = newJob("write", {provider, pid}); runWrite(id, provider, pid, prompt); return id;
    },
    async aiDiagnose(key) { const id = newJob("diag", {provider: "gemini"}); runDiag(id, key); return id; },
    async aiJob(id) { const j = JOBS.get(id); if (!j) throw new Error("작업 정보가 없습니다"); return pub(j); },
    async aiCancel(id) { const j = JOBS.get(id); if (j) j.cancel = true; },
    async logs() { return {files: (await tx("logs", "readonly", s => req(s.getAllKeys()))).sort().reverse()}; },
    async logText(name) { const r = await tx("logs", "readonly", s => req(s.get(name))); return r ? r.text : ""; },
    async deleteLog(name) { await tx("logs", "readwrite", s => { if (name) s.delete(name); else s.clear(); }); },
    openLogs: null,
    logPlace: "⚙ 설정 › AI 키 · 진행 기록",
    keyNote: "키는 이 아이패드의 웹앱 저장소에만 보관하고 그 AI 회사로만 보냅니다(아이패드 잠금이 보호막). 쓰지 않을 때는 ⚙ 설정에서 지울 수 있어요.",
    async rename(id, name) {
      const n = cleanName(name); if (!n) throw new Error("이름을 입력하세요.");
      if (n === id) return id;
      if (n.toLowerCase() !== id.toLowerCase() && (await ids()).some(x => x.toLowerCase() === n.toLowerCase())) throw new Error(`'${n}' 은(는) 이미 있는 프로젝트 이름입니다.`);
      await tx("projects", "readwrite", async s => { const r = await req(s.get(id)); s.delete(id); s.put({...r, id: n}); });
      UID.set(n, UID.get(id)); return n;
    },
    async remove(id) {
      const r = await rec(id); if (!r) return;
      await tx(["projects", "photos"], "readwrite", async S => {
        S.projects.delete(id);
        for (const k of await req(S.photos.getAllKeys())) if (k.startsWith(r.uid + "/")) S.photos.delete(k);
      });
      for (const [k, u] of URLS) if (k.startsWith(r.uid + "/")) { URL.revokeObjectURL(u); URLS.delete(k); }
    },
    thumbUrl: (id, file) => url(id, file, "thumb"),
    photoUrl: (id, file) => url(id, file, "orig"),
    deleteNote: "이 아이패드의 웹앱 저장소에서 프로젝트(사진 사본 · 입력 · 초안)를 <b>완전히 지웁니다</b>(되살릴 수 없음). 사진첩의 원래 사진과 '사진 앨범으로 저장'으로 만든 앨범은 그대로 있습니다.",
    /** 저장 용량 · 오래 보관 요청 */
    async storageInfo() {
      const e = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : {};
      const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
      const projects = await tx("projects", "readonly", s => req(s.getAll()));
      return {usage: e.usage || 0, quota: e.quota || 0, persisted, projects: projects.map(r => ({id: r.id, count: (r.project.photos || []).length}))};
    },
    persist: () => navigator.storage && navigator.storage.persist ? navigator.storage.persist() : Promise.resolve(false),
    async projectSize(id) {
      const r = await rec(id); if (!r) return 0; let n = 0;
      await tx("photos", "readonly", async s => { const keys = (await req(s.getAllKeys())).filter(k => k.startsWith(r.uid + "/")); for (const k of keys) { const g = await req(s.get(k)); n += ((g.orig || {}).size || 0) + ((g.thumb || {}).size || 0); } });
      return n;
    },
  };
})();
