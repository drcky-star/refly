// Refly istemci tarafı (çok dilli — metinler t() ile çevrilir)
let state = { collection: "all", tag: "", view: "library", refs: [], selected: new Set() };

const $ = (s) => document.querySelector(s);
const api = async (url, opts = {}) => {
  const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...opts });
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || t("Hata")); }
  return r.json();
};
const esc = (s) => (s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function toast(msg, ms = 2400) {
  const el = $("#toast"); el.textContent = msg; el.classList.remove("hidden");
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.add("hidden"), ms);
}

// ---------------------------------------------------------- kullanım / kota göstergesi
function renderUsage(u) {
  const box = $("#usageBox");
  if (!box || !u) return;
  const m = u.metrics || {};
  const row = (key, label) => {
    const it = m[key];
    if (!it || it.limit == null) return "";   // sınırsız → gösterme
    const pct = Math.min(100, Math.round((it.used / it.limit) * 100));
    const col = pct >= 100 ? "#f87171" : pct >= 80 ? "#fbbf24" : "#4ade80";
    return `<div class="u-row"><span>${esc(label)}</span><span>${it.used}/${it.limit}</span></div>
      <div class="u-bar"><span style="width:${pct}%;background:${col}"></span></div>`;
  };
  const rows = row("autocite", "AI citations") + row("autotag", "Auto-tag") + row("refs", "Library");
  const upg = (u.plan && u.plan !== "unlimited")
    ? `<button onclick="openUpgrade()" style="width:100%;margin-top:9px;padding:8px;border:none;border-radius:10px;font-weight:600;color:#fff;background:linear-gradient(135deg,#6366f1,#8b5cf6);cursor:pointer">⬆ ${t("Planı yükselt")}</button>`
    : "";
  box.innerHTML = `<div class="u-plan">Plan: <b>${esc(u.plan)}</b>${rows ? "" : " · ∞"}</div>${rows}${upg}`;
}

// -------------------------------------------------- plan yükseltme (Stripe checkout)
async function openUpgrade() {
  let cfg = {}; try { cfg = await api("/api/billing/config"); } catch (e) {}
  const PLANS = {
    student: { name: "Student", price: "$7/mo", feats: ["25 AI citations / month", "Up to 5,000 sources", "All exports + Word add-in"] },
    pro: { name: "Pro", price: "$14.99/mo", feats: ["40 AI citations / month", "Up to 50,000 sources", "Priority speed"] },
  };
  const buyable = cfg.buyable || [];
  const cards = ["student", "pro"].map(p => {
    const pl = PLANS[p], can = buyable.includes(p);
    return `<div style="flex:1;min-width:200px;border:1px solid ${p === "pro" ? "#6366f1" : "#e6e9f2"};border-radius:14px;padding:16px">
      <div style="font-weight:700">${pl.name}${p === "pro" ? ` <span style="font-size:11px;color:#6366f1">★</span>` : ""}</div>
      <div style="font-size:22px;font-weight:800;margin:4px 0">${pl.price}</div>
      <ul style="font-size:12px;color:#6b7785;padding-left:16px;margin:8px 0;line-height:1.6">${pl.feats.map(f => `<li>${t(f)}</li>`).join("")}</ul>
      <button class="primary" style="width:100%" ${can ? "" : "disabled"} onclick="startCheckout('${p}')">${can ? t("Yükselt") : t("Yakında")}</button>
    </div>`;
  }).join("");
  const note = cfg.enabled ? `<p style="font-size:12px;color:#6b7785;margin-top:10px">${t("Güvenli ödeme Stripe ile. İstediğin zaman iptal edebilirsin.")}</p>`
    : `<p style="font-size:12px;color:#d98c00;margin-top:10px">${t("Ödeme sistemi yakında aktifleşecek — bu arada ihtiyaçların için bize yazabilirsin.")}</p>`;
  showModal(`<h2>${t("⬆ Planı yükselt")}</h2>
    <div style="display:flex;gap:10px;flex-wrap:wrap">${cards}</div>${note}
    <div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button></div>`, true);
}
async function startCheckout(plan) {
  toast(t("Ödeme sayfası hazırlanıyor…"), 5000);
  const r = await api("/api/billing/checkout", { method: "POST", body: JSON.stringify({ plan }) });
  if (r.error) return toast(r.error);
  if (r.url) window.location.href = r.url;   // Stripe Checkout'a yönlendir
}

// Baştaki emoji'yi ikon-chip'e, kalan metni etikete ayırır (premium kenar çubuğu ikonları)
function splitIcon(label, fallback) {
  const m = String(label).match(/^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s+(.*)$/u);
  if (m) return { ic: m[1], text: m[2] };
  return { ic: fallback || "📁", text: String(label) };
}

// ---------------------------------------------------------- koleksiyonlar + etiketler
async function loadCollections() {
  const { collections, total, trash, tags, usage } = await api("/api/collections");
  renderUsage(usage);
  const nav = $("#collections");
  nav.innerHTML = "";
  const add = (key, label, n, special) => {
    const div = document.createElement("div");
    const active = state.view === "library" && state.collection === key && !state.tag;
    div.className = "coll" + (active ? " active" : "");
    div.onclick = () => selectView("library", key);
    const { ic, text } = splitIcon(label, "📁");
    div.innerHTML = `<span class="cic">${ic}</span><span class="cl">${esc(text)}</span><span class="n">${n ?? ""}</span>`;
    if (!special) {
      const del = document.createElement("span");
      del.className = "del"; del.textContent = "🗑";
      del.onclick = (e) => { e.stopPropagation(); deleteCollection(key, label); };
      div.appendChild(del);
    }
    nav.appendChild(div);
  };
  add("all", t("📑 Tüm kaynaklar"), total, true);
  add("none", t("📂 Koleksiyonsuz"), "", true);
  collections.forEach(c => add(String(c.id), c.name, c.n));

  const star = document.createElement("div");
  star.className = "coll" + (state.view === "starred" ? " active" : "");
  star.onclick = () => selectView("starred");
  const si = splitIcon(t("⭐ Yıldızlılar"), "⭐");
  star.innerHTML = `<span class="cic">${si.ic}</span><span class="cl">${esc(si.text)}</span>`;
  nav.appendChild(star);
  const tr = document.createElement("div");
  tr.className = "coll" + (state.view === "trash" ? " active" : "");
  tr.onclick = () => selectView("trash");
  const ti = splitIcon(t("🗑 Çöp kutusu"), "🗑");
  tr.innerHTML = `<span class="cic">${ti.ic}</span><span class="cl">${esc(ti.text)}</span><span class="n">${trash || ""}</span>`;
  nav.appendChild(tr);

  const tb = $("#tagBox");
  tb.innerHTML = (tags || []).map(tg =>
    `<span class="tg ${state.tag === tg.tag ? "active" : ""}" onclick="filterTag('${esc(tg.tag)}')">#${esc(tg.tag)} ${tg.n}</span>`).join("");
}

function selectView(view, collection = "all") {
  state.view = view; state.collection = collection; state.tag = "";
  state.selected.clear();
  loadCollections(); loadRefs();
}
function filterTag(tg) {
  state.tag = state.tag === tg ? "" : tg; state.view = "library";
  state.selected.clear(); loadCollections(); loadRefs();
}

async function newCollection() {
  const name = prompt(t("Koleksiyon adı:"));
  if (!name) return;
  await api("/api/collections", { method: "POST", body: JSON.stringify({ name }) });
  loadCollections();
}
async function deleteCollection(id, name) {
  if (!confirm(t("\"{0}\" koleksiyonu silinsin mi? (İçindeki kaynaklar 'Koleksiyonsuz'a taşınır)", name))) return;
  await api(`/api/collections/${id}/delete`, { method: "POST" });
  if (state.collection === String(id)) state.collection = "all";
  loadCollections(); loadRefs();
}

// ---------------------------------------------------------- referans listesi
let _deb;
function debouncedLoad() { clearTimeout(_deb); _deb = setTimeout(loadRefs, 280); }

function _skeletonRows(n) {
  let s = "";
  for (let i = 0; i < n; i++) s += '<div class="skel-row"><div class="skel w70"></div><div class="skel w40"></div><div class="skel w90"></div></div>';
  return s;
}

async function loadRefs() {
  const search = $("#search").value.trim();
  if (state.view === "trash") {
    const { refs } = await api("/api/trash");
    state.refs = refs; renderTrash(); return;
  }
  const _box = $("#refList");
  if (_box) _box.innerHTML = _skeletonRows(4);   // yüklenirken iskelet göster
  let url = `/api/refs?collection=${state.collection}&search=${encodeURIComponent(search)}`;
  if (state.view === "starred") url += "&starred=1";
  if (state.tag) url += `&tag=${encodeURIComponent(state.tag)}`;
  if (state.reading) url += "&reading=" + state.reading;
  const { refs } = await api(url);
  state.refs = refs;
  renderRefs();
}

function renderRefs() {
  const box = $("#refList");
  if (!state.refs.length) {
    // İlk kez / boş kütüphane → onboarding (yalnızca ana görünümde, arama/filtre yokken)
    const pristine = state.view === "library" && state.collection === "all" && !state.tag && !$("#search").value.trim();
    if (pristine) {
      box.innerHTML = `<div class="empty onboard">
        <h3>${t("Refly'a hoş geldin 👋")}</h3>
        <p style="color:#6b7785;margin:-4px 0 18px">${t("Başlamak için iki yol:")}</p>
        <div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">
          <div style="flex:1;min-width:240px;max-width:320px;background:#fff;border:1px solid #e6e9ef;border-radius:14px;padding:18px;text-align:left">
            <div style="font-size:24px">✨</div>
            <b style="display:block;margin:6px 0 4px">${t("Otomatik referansla")}</b>
            <span style="font-size:13px;color:#6b7785;display:block;margin-bottom:12px">${t("ChatGPT'yle yazdığın metni yapıştır; Refly gerçek kaynakları bulup atıfları yerleştirsin.")}</span>
            <button class="primary magic" onclick="openAutoCiteSample()">${t("Örnekle dene")}</button>
          </div>
          <div style="flex:1;min-width:240px;max-width:320px;background:#fff;border:1px solid #e6e9ef;border-radius:14px;padding:18px;text-align:left">
            <div style="font-size:24px">＋</div>
            <b style="display:block;margin:6px 0 4px">${t("Kaynak ekle")}</b>
            <span style="font-size:13px;color:#6b7785;display:block;margin-bottom:12px">${t("DOI/PMID, toplu liste, PubMed araması, PDF ya da RIS/BibTeX ile kütüphaneni kur.")}</span>
            <button onclick="openImport('id')">${t("Referans ekle")}</button>
          </div>
        </div></div>`;
    } else {
      box.innerHTML = `<div class="empty"><h3>${t("Henüz kaynak yok")}</h3>
        <p>${t("Sağ üstten <b>+ Referans ekle</b> ile DOI/PMID, toplu liste, PubMed araması, PDF veya RIS/BibTeX ile başla.")}</p></div>`;
    }
    updateSel(); return;
  }
  box.innerHTML = "";
  for (const r of state.refs) {
    const authors = (r.authors || []).slice(0, 4).join(", ") + ((r.authors || []).length > 4 ? ", et al." : "");
    const journal = r.iso || r.journal || "";
    const integ = r.integrity;
    const row = document.createElement("div");
    row.className = "ref-row" + (integ && integ.severity === "high" ? " flagged" : "");
    row.innerHTML = `
      <input type="checkbox" ${state.selected.has(r.id) ? "checked" : ""} onchange="toggleSel(${r.id})">
      <span class="star ${r.starred ? "on" : ""}" onclick="toggleStar(${r.id})" title="${t("Yıldızla")}">${r.starred ? "★" : "☆"}</span>
      <span class="rdot r${r.reading || 0}" onclick="cycleReading(event,${r.id},${r.reading || 0})" title="${readingLabel(r.reading || 0)}">●</span>
      <div class="ref-main">
        <div class="ref-title" onclick="openEdit(${r.id})">${esc(r.title) || t("(başlıksız)")}</div>
        <div class="ref-meta">${esc(authors)}${authors ? " · " : ""}<i>${esc(journal)}</i>${r.year ? " · " + esc(r.year) : ""}</div>
        <div class="ref-badges">
          ${r.doi ? `<span class="badge doi">DOI</span>` : ""}
          ${r.pmid ? `<span class="badge">PMID ${esc(r.pmid)}</span>` : ""}
          ${r.has_attachment ? `<span class="badge pdf" onclick="openPdf(event,${r.id})" title="${t("PDF'i aç")}">📎 PDF</span>` : ""}
          ${r.has_note ? `<span class="badge" onclick="openEdit(${r.id})" title="${t("Not var — aç")}" style="cursor:pointer">📝</span>` : ""}
          ${integ ? `<span class="badge ${integ.kind}" title="${esc(integ.note)}">${integ.kind === "retracted" ? t("⚠ GERİ ÇEKİLMİŞ") : integ.kind === "concern" ? t("⚠ Endişe ifadesi") : t("Erratum")}</span>` : ""}
          ${(r.tags || []).map(tg => `<span class="badge">#${esc(tg)}</span>`).join("")}
        </div>
      </div>
      <div class="row-actions">
        ${isIncomplete(r) ? `<button onclick="enrichOne(${r.id})" title="${t("Eksik alanları CrossRef/PubMed'den doldur")}">${t("🩹 Tamamla")}</button>` : ""}
        <button onclick="showRelated(${r.id})" title="${t("Benzer/ilgili makaleler öner")}">${t("🔗 İlgili")}</button>
        <button onclick="showSnowball(${r.id})" title="${t("Atıf ağı: kaynakça + atıf verenler")}">${t("🌐 Ağ")}</button>
        ${r.doi && !r.has_attachment ? `<button onclick="fetchOaPdf(${r.id})" title="${t("Açık-erişim tam metni bul ve ekle (Unpaywall)")}">${t("📥 OA PDF")}</button>` : ""}
        <button onclick="showMetrics(${r.id})" title="${t("Dergi metrikleri (etki, h-index)")}">📊</button>
        <button onclick="showTldr(${r.id})" title="${t("AI özeti (TL;DR)")}">📝</button>
        <button onclick="copyOne(${r.id})">${t("Kopyala")}</button>
        <button onclick="openEdit(${r.id})">${t("Düzenle")}</button>
        <button onclick="removeRef(${r.id})">${t("Sil")}</button>
      </div>`;
    box.appendChild(row);
  }
  updateSel();
}

function renderTrash() {
  const box = $("#refList");
  if (!state.refs.length) { box.innerHTML = `<div class="empty"><h3>${t("Çöp kutusu boş")}</h3></div>`; updateSel(); return; }
  box.innerHTML = `<div style="padding:8px 0;color:#6b7785">${t("Silinen kayıtlar — geri yükleyebilirsin.")}</div>`;
  for (const r of state.refs) {
    const row = document.createElement("div");
    row.className = "ref-row";
    row.innerHTML = `<div class="ref-main">
        <div class="ref-title">${esc(r.title) || t("(başlıksız)")}</div>
        <div class="ref-meta">${esc((r.authors || []).slice(0, 3).join(", "))} · ${esc(r.iso || r.journal)} · ${esc(r.year)}</div></div>
      <div class="row-actions" style="opacity:1"><button class="primary" onclick="restoreRef(${r.id})">${t("↩ Geri yükle")}</button></div>`;
    box.appendChild(row);
  }
  $("#selInfo").textContent = t("{0} silinmiş kayıt", state.refs.length);
}

function toggleSel(id) { state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id); updateSel(); }
function updateSel() {
  const n = state.selected.size;
  $("#selInfo").textContent = n ? t("{0} kaynak seçili", n) : t("{0} kaynak", state.refs.length);
}

function openPdf(e, id) { e.stopPropagation(); window.open(`/api/refs/${id}/attachment`, "_blank"); }
function isIncomplete(r) {
  return !r.doi || !r.year || !r.volume || !r.pages || !(r.journal || r.iso) || !(r.authors || []).length;
}
async function enrichOne(id) {
  toast(t("Tamamlanıyor…"), 4000);
  const j = await api(`/api/refs/${id}/enrich`, { method: "POST" });
  toast(j.filled.length ? t("Dolduruldu: {0} ✓", j.filled.join(", ")) : t("Yeni bilgi bulunamadı"));
  loadRefs();
}
async function enrichAll() {
  const { count } = await api(`/api/incomplete?collection=${state.collection}`);
  if (!count) return toast(t("Tüm kayıtlar zaten tam 🎉"));
  if (!confirm(t("{0} eksik kayıt CrossRef + PubMed'den tamamlanacak. Devam?", count))) return;
  toast(t("Kütüphane tamamlanıyor… (biraz sürebilir)"), 8000);
  const j = await api("/api/enrich/all", { method: "POST", body: JSON.stringify({ collection: state.collection }) });
  let m = t("{0}/{1} kayıt zenginleştirildi ({2} alan)", j.enriched, j.processed, j.fields_filled);
  if (j.remaining) m += t(" · {0} kaldı, tekrar çalıştır", j.remaining);
  toast(m, 5000); loadRefs();
}
async function toggleStar(id) { await api(`/api/refs/${id}/star`, { method: "POST" }); loadRefs(); loadCollections(); }
const READING_NAMES = ["—", "Okunacak", "Okunuyor", "Okundu"];
function readingLabel(s) { return t("Okuma durumu") + ": " + t(READING_NAMES[s] || "—"); }
async function cycleReading(ev, id, cur) {
  ev.stopPropagation();
  const next = (cur + 1) % 4;
  try { await api(`/api/refs/${id}/reading`, { method: "POST", body: JSON.stringify({ status: next }) }); loadRefs(); }
  catch (e) { toast(e.message); }
}
function setReadingFilter(v) { state.reading = parseInt(v) || 0; loadRefs(); }
// ---------------------------------------------------------- PDF içinde tam-metin arama
function openFulltextSearch() {
  showModal(`<h2>${t("🔎 PDF içinde ara")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Eklediğin PDF'lerin TAM METNİNDE ara — başlık/özette değil, makalenin içinde.")}</p>
    <div class="field"><input id="ftQ" placeholder="${t("Metinde geçen kelime/ifade")}" onkeydown="if(event.key==='Enter')runFulltextSearch()" autocomplete="off"></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button class="primary" onclick="runFulltextSearch()">${t("Ara")}</button></div>
    <div id="ftBody"></div>`, true);
}
async function runFulltextSearch() {
  const q = $("#ftQ").value.trim(); if (q.length < 2) return toast(t("Sorgu yaz"));
  $("#ftBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Aranıyor…")}</div>`;
  try {
    const r = await api("/api/library/fulltext-search", { method: "POST", body: JSON.stringify({ query: q }) });
    let html = "";
    if (r.unindexed > 0) html += `<div style="margin:10px 0;padding:8px 10px;background:#fff7e6;border:1px solid #fde4b0;border-radius:8px;font-size:12.5px">${t("{0} PDF henüz indekslenmedi.", r.unindexed)} <button onclick="reindexPdfs()" style="margin-left:6px;padding:3px 10px">${t("Şimdi indeksle")}</button></div>`;
    if (!r.results || !r.results.length) html += `<p style="margin-top:8px">${t("Eşleşme yok.")}</p>`;
    else html += `<p style="font-size:12px;color:#8a97a8;margin:8px 0 4px">${t("{0} PDF'te bulundu:", r.results.length)}</p>` +
      r.results.map(c => `<div class="cand" style="display:block">
        <div class="cand-title" onclick="openEdit(${c.id})" style="cursor:pointer">${esc(c.title)}</div>
        <div class="cand-meta">${esc((c.authors || [])[0] || "")} · ${esc(c.year)}${refLinks(c)}</div>
        ${c.snippet ? `<div class="verify-quote">${esc(c.snippet)}</div>` : ""}</div>`).join("");
    $("#ftBody").innerHTML = html;
  } catch (e) { $("#ftBody").innerHTML = `<p style="color:#c0392b;margin-top:12px">${esc(e.message)}</p>`; }
}
async function reindexPdfs() {
  toast(t("PDF'ler indeksleniyor…"), 9000);
  try {
    const r = await api("/api/library/reindex-pdfs", { method: "POST" });
    toast(r.remaining ? t("{0} PDF indekslendi, {1} kaldı — tekrar bas", r.indexed, r.remaining) : t("{0} PDF indekslendi ✓", r.indexed), 5000);
    runFulltextSearch();
  } catch (e) { toast(e.message); }
}
// ---------------------------------------------------------- atıf tutarlılık denetimi
function ccType(x) { return { orphan: "Yetim atıf (kaynakçada yok)", uncited: "Atıfsız kaynak (metinde yok)", numbering: "Numaralama sorunu", duplicate: "Yinelenen kaynak", other: "Diğer" }[x] || x; }
function openCiteCheck() {
  showModal(`<h2>${t("✅ Atıf tutarlılığı")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Makale metnini + kaynakçayı yapıştır; metindeki atıflar kaynakçayla eşleşiyor mu, eksik/yetim atıf, numara boşluğu kontrol edilir.")}</p>
    <div class="field"><textarea id="ccText" placeholder="${t("Makale metni + kaynakça (sonundaki numaralı liste)…")}" style="min-height:200px"></textarea></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button class="primary magic" onclick="runCiteCheck()">${t("Denetle")}</button></div>
    <div id="ccBody"></div>`, true);
}
async function runCiteCheck() {
  const text = $("#ccText").value.trim(); if (text.length < 40) return toast(t("Metin + kaynakça yapıştır"));
  $("#ccBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Denetleniyor…")}</div>`;
  try {
    const r = await api("/api/cite-check", { method: "POST", body: JSON.stringify({ text }) });
    let html = `<p style="font-size:12.5px;color:#6b7785;margin-top:10px">${t("Stil")}: <b>${esc(r.style || "—")}</b>`;
    if (r.in_text_count != null) html += ` · ${t("Metin-içi atıf")}: <b>${r.in_text_count}</b>`;
    if (r.reference_count != null) html += ` · ${t("Kaynakça girdisi")}: <b>${r.reference_count}</b>`;
    html += `</p>`;
    if (r.no_reference_list) html += `<p style="color:#b45309">${t("⚠ Kaynakça listesi bulunamadı.")}</p>`;
    if (r.ok) html += `<p style="color:#15803d;font-weight:600;margin-top:8px">${t("✓ Tutarsızlık bulunamadı.")}</p>`;
    else {
      const icon = { orphan: "🔗", uncited: "📄", numbering: "🔢", duplicate: "♻️", other: "•" };
      html += (r.issues || []).map(i => `<div class="cand" style="display:block"><b>${icon[i.type] || "•"} ${esc(t(ccType(i.type)))}</b><div style="font-size:13px;margin-top:2px">${esc(i.detail)}</div></div>`).join("");
    }
    $("#ccBody").innerHTML = html;
  } catch (e) { $("#ccBody").innerHTML = `<p style="color:#c0392b;margin-top:12px">${esc(e.message)}</p>`; }
}
// ---------------------------------------------------------- çıkar çatışması & fon beyanı
function openCoi() {
  showModal(`<h2>${t("📄 Çıkar çatışması & fon beyanı")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Fon kaynağını ve varsa çıkar çatışmasını gir; Refly yayına hazır beyanı üretir. Yoksa standart 'yok' ifadesi yazılır.")}</p>
    <div class="field"><label>${t("Fon / destek (yoksa boş bırak)")}</label><textarea id="coiFund" placeholder="${t("ör. Bu çalışma X Vakfı (hibe no 123) tarafından desteklenmiştir.")}" style="min-height:58px"></textarea></div>
    <div class="field"><label>${t("Çıkar çatışması (yoksa boş bırak)")}</label><textarea id="coiConf" placeholder="${t("ör. Yazar A, Y şirketinden danışmanlık ücreti almıştır.")}" style="min-height:58px"></textarea></div>
    <div id="coiOut" class="ac-text hidden" style="white-space:pre-wrap;margin-top:4px"></div>
    <div class="modal-actions">
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button id="coiCopyBtn" class="hidden" onclick="copyStr($('#coiOut').textContent)">${t("📋 Kopyala")}</button>
      <button id="coiGenBtn" class="primary" onclick="genCoi()">${t("Beyanı üret")}</button></div>`, true);
}
async function genCoi() {
  const funding = $("#coiFund").value.trim(), conflicts = $("#coiConf").value.trim();
  const btn = $("#coiGenBtn"), lbl = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "…"; }
  try {
    const d = await api("/api/coi-statement", { method: "POST", body: JSON.stringify({ funding, conflicts }) });
    const out = $("#coiOut"); out.textContent = d.statement || ""; out.classList.remove("hidden");
    $("#coiCopyBtn").classList.remove("hidden");
  } catch (e) { toast(e.message); }
  if (btn) { btn.disabled = false; btn.textContent = lbl; }
}
// ---------------------------------------------------------- PICO klinik soru oluşturucu
function openPico() {
  showModal(`<h2>${t("🧭 PICO klinik soru")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Klinik soruyu PICO olarak gir; Refly bunu etkili bir arama sorgusuna çevirip kaynakları getirir.")}</p>
    <div class="field"><label>${t("P — Popülasyon / hasta")}</label><input id="picoP" placeholder="${t("ör. kronik bel ağrısı olan erişkinler")}"></div>
    <div class="field"><label>${t("I — Girişim")}</label><input id="picoI" placeholder="${t("ör. egzersiz tedavisi")}"></div>
    <div class="field"><label>${t("C — Karşılaştırma (opsiyonel)")}</label><input id="picoC" placeholder="${t("ör. standart bakım")}"></div>
    <div class="field"><label>${t("O — Sonuç")}</label><input id="picoO" placeholder="${t("ör. ağrı ve fonksiyon")}"></div>
    <div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
      <button class="primary magic" onclick="runPico()">${t("Sorgu oluştur & ara")}</button></div>
    <div id="picoBody"></div>`, true);
}
function _picoQueryBox(q) {
  return `<div class="verify-quote" style="margin-top:10px"><b>${t("Sorgu")}:</b> ${esc(q.query)}${q.rationale ? `<div style="color:#8a97a8;font-size:12px;margin-top:4px">${esc(q.rationale)}</div>` : ""}</div>`;
}
async function runPico() {
  const p = $("#picoP").value.trim(), i = $("#picoI").value.trim(), c = $("#picoC").value.trim(), o = $("#picoO").value.trim();
  if (!(p || i || c || o)) return toast(t("En az bir alan doldur"));
  $("#picoBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Sorgu oluşturuluyor…")}</div>`;
  try {
    const q = await api("/api/pico-query", { method: "POST", body: JSON.stringify({ p, i, c, o }) });
    $("#picoBody").innerHTML = _picoQueryBox(q) + `<div class="ac-prog-label" style="margin-top:10px"><span class="spin"></span> ${t("Kaynaklar aranıyor…")}</div>`;
    const { candidates } = await api("/api/import/search", { method: "POST", body: JSON.stringify({ query: q.query }) });
    _cands = candidates;
    $("#picoBody").innerHTML = _picoQueryBox(q) + (candidates.length
      ? candidates.map((c, i) => `<div class="cand"><input type="checkbox" id="c${i}" checked>
          <div><div class="cand-title">${esc(c.title)}</div>
          <div class="cand-meta">${esc((c.authors || []).slice(0, 3).join(", "))} · ${esc(c.iso || c.journal)} · ${esc(c.year)}</div></div></div>`).join("")
        + `<div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
            <button class="primary" onclick="addSelectedCands()">${t("Seçilenleri ekle")}</button></div>`
      : `<p style="margin-top:8px">${t("Sonuç bulunamadı.")}</p>`);
  } catch (e) { $("#picoBody").innerHTML = `<p style="color:#c0392b;margin-top:12px">${esc(e.message)}</p>`; }
}
// ---------------------------------------------------------- hesap verisi dışa aktarma (#9)
function exportData() {
  toast(t("Verin indiriliyor…"));
  window.location.href = "/api/account/export";
}
// ---------------------------------------------------------- güvenlik / 2FA (#10, opt-in)
function _2faErr(e) { return e.message === "bad_code" ? t("Kod hatalı veya süresi dolmuş.") : (e.message === "no_setup" ? t("Önce kurulumu başlat.") : e.message); }
async function openSecurity() {
  showModal(`<h2>${t("🔐 Güvenlik")}</h2><div id="secBody"><div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span></div></div>`, true);
  try { renderSecurity((await api("/account/2fa/status")).enabled); }
  catch (e) { $("#secBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}
function renderSecurity(enabled) {
  if (enabled) {
    $("#secBody").innerHTML = `<p style="color:#15803d;font-weight:600;margin-top:6px">${t("✓ İki aşamalı doğrulama açık.")}</p>
      <p style="color:#6b7785;font-size:13px">${t("Kapatmak için authenticator kodunu veya bir kurtarma kodunu gir.")}</p>
      <div class="field"><input id="sec2faCode" placeholder="${t("6 haneli kod / kurtarma kodu")}" autocomplete="one-time-code"></div>
      <div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
        <button class="primary" style="background:var(--danger);box-shadow:none" onclick="disable2fa()">${t("2FA'yı kapat")}</button></div>`;
  } else {
    $("#secBody").innerHTML = `<p style="color:#6b7785;font-size:13px;margin-top:6px">${t("Hesabına ekstra güvenlik: girişte parolana ek olarak authenticator kodu istenir. İsteğe bağlı.")}</p>
      <div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
        <button class="primary" onclick="setup2fa()">${t("2FA'yı kur")}</button></div>`;
  }
}
async function setup2fa() {
  $("#secBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span></div>`;
  try {
    const d = await api("/account/2fa/setup", { method: "POST" });
    $("#secBody").innerHTML = `
      <p style="font-size:13px;margin-top:6px">${t("1) Authenticator uygulamana (Google Authenticator, Authy, 1Password…) bu anahtarı ekle:")}</p>
      <div class="verify-quote" style="user-select:all;font-family:monospace;font-size:15px;letter-spacing:1.5px">${esc(d.secret)}</div>
      <p style="font-size:12px;margin-top:6px"><a href="${esc(d.otpauth)}" style="color:var(--brand)">${t("📲 Uygulamada aç")}</a></p>
      <p style="font-size:13px;margin-top:12px">${t("2) Uygulamada beliren 6 haneli kodu gir:")}</p>
      <div class="field"><input id="sec2faCode" placeholder="123456" inputmode="numeric" autocomplete="one-time-code" onkeydown="if(event.key==='Enter')confirm2fa()"></div>
      <div class="modal-actions"><button onclick="openSecurity()">${t("Geri")}</button>
        <button class="primary" onclick="confirm2fa()">${t("Etkinleştir")}</button></div>`;
  } catch (e) { $("#secBody").innerHTML = `<p style="color:#c0392b">${esc(_2faErr(e))}</p>`; }
}
async function confirm2fa() {
  const code = ($("#sec2faCode").value || "").trim();
  try {
    const d = await api("/account/2fa/enable", { method: "POST", body: JSON.stringify({ code }) });
    $("#secBody").innerHTML = `<p style="color:#15803d;font-weight:600;margin-top:6px">${t("✓ İki aşamalı doğrulama etkinleştirildi.")}</p>
      <p style="font-size:13px;margin-top:8px">${t("⚠ Bu kurtarma kodlarını güvenli bir yere kaydet — telefonunu kaybedersen giriş için gerekir. Bir daha gösterilmez:")}</p>
      <div class="verify-quote" style="font-family:monospace;font-size:14px;line-height:1.9;user-select:all">${(d.recovery_codes || []).map(esc).join("<br>")}</div>
      <div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Kaydettim, kapat")}</button></div>`;
  } catch (e) { toast(_2faErr(e)); }
}
async function disable2fa() {
  const code = ($("#sec2faCode").value || "").trim();
  try { await api("/account/2fa/disable", { method: "POST", body: JSON.stringify({ code }) }); toast(t("2FA kapatıldı.")); renderSecurity(false); }
  catch (e) { toast(_2faErr(e)); }
}
async function restoreRef(id) { await api(`/api/refs/${id}/restore`, { method: "POST" }); toast(t("Geri yüklendi ✓")); loadRefs(); loadCollections(); }
async function fetchOaPdf(id) {
  toast(t("Açık-erişim PDF aranıyor…"), 8000);
  try {
    const j = await api(`/api/refs/${id}/fetch-pdf`, { method: "POST" });
    if (j.downloaded) { toast(t("PDF bulundu ve eklendi ✓")); loadRefs(); }
    else if (j.url) { window.open(j.url, "_blank", "noopener"); toast(t("Ücretsiz tam metin açıldı (otomatik eklenemedi — yayıncı engeli).")); }
    else toast(t("Ücretsiz tam metin bulunamadı."));
  } catch (e) { toast(e.message); }
}

async function removeRef(id) {
  if (!confirm(t("Bu kaynak silinsin mi? (Çöp kutusundan geri alınabilir)"))) return;
  await api(`/api/refs/${id}/delete`, { method: "POST" });
  state.selected.delete(id); loadRefs(); loadCollections();
}

async function copyOne(id) {
  const { entries } = await api("/api/format", { method: "POST", body: JSON.stringify({ ids: [id], style: $("#style").value }) });
  const text = (entries[0] || "").replace(/^\d+\.\s*/, "");
  navigator.clipboard.writeText(text).then(() => toast(t("Kaynak panoya kopyalandı ✓")));
}

// ---------------------------------------------------------- ekle menüsü
function toggleAdd() { $("#addDropdown").classList.toggle("hidden"); }
document.addEventListener("click", (e) => {
  if (!e.target.closest(".add-menu")) $("#addDropdown").classList.add("hidden");
});

// ---------------------------------------------------------- modal yardımcıları
function showModal(html, wide) {
  $("#modal").innerHTML = html;
  $("#modal").style.width = wide ? "820px" : "560px";
  $("#modalBg").classList.remove("hidden");
}
function closeModal() { $("#modalBg").classList.add("hidden"); }
function closePanel(id) { $("#" + id).classList.add("hidden"); }
function collForImport() { return ["all", "none"].includes(state.collection) || state.view !== "library" ? null : state.collection; }
function importedMsg(j) {
  let m = t("{0} kaynak eklendi ✓", j.added);
  if (j.skipped_duplicates) m += t(" · {0} kopya atlandı", j.skipped_duplicates);
  if (j.failed && j.failed.length) m += t(" · {0} çekilemedi", j.failed.length);
  return m;
}

// ---------------------------------------------------------- import akışları
function openImport(kind) {
  $("#addDropdown").classList.add("hidden");
  const cancel = t("Vazgeç");
  if (kind === "id") showModal(`
    <h2>${t("DOI / PMID ile ekle")}</h2>
    <div class="field"><label>${t("DOI veya PMID")}</label>
      <input id="idVal" placeholder="10.1056/NEJMoa2034577  ·  …  ·  33301246" autofocus></div>
    <div class="modal-actions"><button onclick="closeModal()">${cancel}</button>
      <button class="primary" onclick="doImportId()">${t("Ekle")}</button></div>`);
  if (kind === "bulk") showModal(`
    <h2>${t("Toplu ekle")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Her satıra bir DOI veya PMID yapıştır. Kopyalar otomatik atlanır.")}</p>
    <div class="field"><textarea id="bulkVal" style="min-height:160px" placeholder="10.1056/NEJMoa2034577&#10;33301246&#10;10.1016/S0140-6736(20)31180-6" autofocus></textarea></div>
    <div class="modal-actions"><button onclick="closeModal()">${cancel}</button>
      <button class="primary" onclick="doImportBulk()">${t("Hepsini ekle")}</button></div>`);
  if (kind === "search") showModal(`
    <h2>${t("🔍 PubMed'de ara")}</h2>
    <div class="field"><label>${t("Arama terimi")}</label>
      <input id="q" placeholder="${t("ör: lumbar disc herniation microdiscectomy")}" autofocus></div>
    <div class="modal-actions"><button onclick="closeModal()">${cancel}</button>
      <button class="primary" onclick="doSearch()">${t("Ara")}</button></div>
    <div id="cands"></div>`);
  if (kind === "pdf") showModal(`
    <h2>${t("PDF'ten ekle")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Makale PDF'ini seç; Refly içindeki DOI'yi bulup kaydı çeker.")}</p>
    <div class="field"><input type="file" id="pdfFile" accept=".pdf"></div>
    <div class="modal-actions"><button onclick="closeModal()">${cancel}</button>
      <button class="primary" onclick="doImportPdf()">${t("Yükle")}</button></div>`);
  if (kind === "pdfbulk") showModal(`
    <h2>${t("Toplu PDF import")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Bir klasördeki tüm makale PDF'lerini seç. Refly her birinin DOI'sini bulup kaydı çeker <b>ve PDF'i kayda ekler</b>. DOI bulunamayanlar atlanır.")}</p>
    <div class="field"><input type="file" id="pdfBulkFiles" accept=".pdf" multiple></div>
    <div class="modal-actions"><button onclick="closeModal()">${cancel}</button>
      <button class="primary" onclick="doImportPdfBulk()">${t("Hepsini içe aktar")}</button></div>`);
  if (kind === "file") showModal(`
    <h2>${t("RIS / BibTeX yükle")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("EndNote, Zotero veya Mendeley'den dışa aktardığın <b>.ris</b> / <b>.bib</b> dosyasını seç.")}</p>
    <div class="field"><input type="file" id="impFile" accept=".ris,.bib,.txt,.nbib"></div>
    <div class="modal-actions"><button onclick="closeModal()">${cancel}</button>
      <button class="primary" onclick="doImportFile()">${t("Yükle")}</button></div>`);
}

async function doImportId(force) {
  const value = $("#idVal").value.trim();
  if (!value) return;
  const btn = $("#modal .primary"); btn.innerHTML = '<span class="spin"></span>';
  try {
    const j = await api("/api/import/identifier", { method: "POST", body: JSON.stringify({ value, collection: collForImport(), force: !!force }) });
    if (j.duplicate) {
      if (confirm(t("Bu kaynak zaten kütüphanede:\n\"{0}\"\n\nYine de eklensin mi?", j.title))) return doImportId(true);
      btn.innerHTML = t("Ekle"); return;
    }
    closeModal(); toast(t("Eklendi ✓")); loadRefs(); loadCollections();
  } catch (e) { toast(e.message); btn.innerHTML = t("Ekle"); }
}

async function doImportBulk() {
  const text = $("#bulkVal").value.trim();
  if (!text) return;
  const btn = $("#modal .primary"); btn.innerHTML = `<span class="spin"></span> ${t("İşleniyor…")}`;
  try {
    const j = await api("/api/import/bulk", { method: "POST", body: JSON.stringify({ text, collection: collForImport() }) });
    closeModal(); toast(importedMsg(j)); loadRefs(); loadCollections();
  } catch (e) { toast(e.message); btn.innerHTML = t("Hepsini ekle"); }
}

let _cands = [];
async function doSearch() {
  const query = $("#q").value.trim();
  if (!query) return;
  const btn = $("#modal .primary"); btn.innerHTML = '<span class="spin"></span>';
  try {
    const { candidates } = await api("/api/import/search", { method: "POST", body: JSON.stringify({ query }) });
    _cands = candidates;
    $("#cands").innerHTML = candidates.length ? candidates.map((c, i) => `
      <div class="cand"><input type="checkbox" id="c${i}" checked>
        <div><div class="cand-title">${esc(c.title)}</div>
        <div class="cand-meta">${esc((c.authors || []).slice(0, 3).join(", "))} · ${esc(c.iso || c.journal)} · ${esc(c.year)}</div></div></div>`).join("") +
      `<div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
        <button class="primary" onclick="addSelectedCands()">${t("Seçilenleri ekle")}</button></div>`
      : `<p>${t("Sonuç bulunamadı.")}</p>`;
  } catch (e) { toast(e.message); }
  btn.innerHTML = t("Ara");
}
async function addSelectedCands() {
  const items = _cands.filter((_, i) => $("#c" + i)?.checked);
  if (!items.length) return;
  const j = await api("/api/import/add", { method: "POST", body: JSON.stringify({ items, collection: collForImport() }) });
  closeModal(); toast(importedMsg(j)); loadRefs(); loadCollections();
}

async function doImportFile() {
  const f = $("#impFile").files[0];
  if (!f) return toast(t("Dosya seç"));
  await uploadFile("/api/import/file", f);
}
async function doImportPdf() {
  const f = $("#pdfFile").files[0];
  if (!f) return toast(t("PDF seç"));
  await uploadFile("/api/import/pdf", f);
}
async function doImportPdfBulk() {
  const files = $("#pdfBulkFiles").files;
  if (!files.length) return toast(t("PDF seç"));
  const fd = new FormData();
  for (const f of files) fd.append("files", f);
  if (collForImport()) fd.append("collection", collForImport());
  const btn = $("#modal .primary"); btn.innerHTML = `<span class="spin"></span> ${t("İşleniyor…")}`;
  try {
    const r = await fetch("/api/import/pdf-bulk", { method: "POST", body: fd });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    let m = t("{0} PDF eklendi ✓", j.added);
    if (j.skipped_duplicates) m += t(" · {0} kopya", j.skipped_duplicates);
    if (j.no_doi && j.no_doi.length) m += t(" · {0} DOI'siz atlandı", j.no_doi.length);
    closeModal(); toast(m); loadRefs(); loadCollections();
  } catch (e) { toast(e.message); btn.innerHTML = t("Hepsini içe aktar"); }
}
async function uploadFile(url, f) {
  const fd = new FormData(); fd.append("file", f);
  if (collForImport()) fd.append("collection", collForImport());
  const btn = $("#modal .primary"); btn.innerHTML = '<span class="spin"></span>';
  try {
    const r = await fetch(url, { method: "POST", body: fd });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    if (j.duplicate) { toast(t("Zaten kütüphanede: \"{0}\"", j.title)); }
    else { toast(j.added != null ? importedMsg(j) : t("Eklendi ✓")); }
    closeModal(); loadRefs(); loadCollections();
  } catch (e) { toast(e.message); btn.innerHTML = t("Yükle"); }
}

// ---------------------------------------------------------- elle gir / düzenle
async function openEdit(id) {
  $("#addDropdown").classList.add("hidden");
  let r = { authors: [], tags: [] };
  if (id) r = await api(`/api/refs/${id}`);
  const v = (k) => esc(r[k] || "");
  showModal(`
    <h2>${id ? t("Referansı düzenle") : t("Yeni referans")}</h2>
    <div class="field"><label>${t("Başlık *")}</label><textarea id="f_title">${v("title")}</textarea></div>
    <div class="field"><label>${t("Yazarlar (her satıra biri, ör: Smith J)")}</label>
      <textarea id="f_authors">${esc((r.authors || []).join("\n"))}</textarea></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field"><label>${t("Dergi")}</label><input id="f_journal" value="${v("journal")}"></div>
      <div class="field"><label>${t("Kısaltma (ISO)")}</label><input id="f_iso" value="${v("iso")}"></div>
      <div class="field"><label>${t("Yıl")}</label><input id="f_year" value="${v("year")}"></div>
      <div class="field"><label>${t("Cilt")}</label><input id="f_volume" value="${v("volume")}"></div>
      <div class="field"><label>${t("Sayı")}</label><input id="f_issue" value="${v("issue")}"></div>
      <div class="field"><label>${t("Sayfa")}</label><input id="f_pages" value="${v("pages")}"></div>
      <div class="field"><label>DOI</label><input id="f_doi" value="${v("doi")}"></div>
      <div class="field"><label>PMID</label><input id="f_pmid" value="${v("pmid")}"></div>
    </div>
    <div class="field"><label>${t("Etiketler (virgülle)")} ${id ? `<button type="button" style="float:right;padding:2px 8px;font-size:12px" onclick="autotagOne(${id})">${t("🏷 Öner")}</button>` : ""}</label>
      <input id="f_tags" value="${esc((r.tags || []).join(", "))}"></div>
    <div class="field"><label>${t("Not")}</label><textarea id="f_notes">${v("notes")}</textarea></div>
    ${id ? `<div class="field"><label>${t("PDF eki")}</label>
      <div id="pdfZone" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${r.has_attachment ? `<button onclick="openPdf(event,${id})">${t("📎 PDF'i aç")}</button>
          <button onclick="detachPdf(${id})">${t("Kaldır")}</button>
          <span style="color:#6b7785;font-size:12px">${t("değiştirmek için yeni PDF seç:")}</span>` : ""}
        <input type="file" id="f_pdf" accept=".pdf" onchange="attachPdf(${id})">
      </div></div>` : ""}
    <div class="modal-actions"><button onclick="closeModal()">${t("Vazgeç")}</button>
      <button class="primary" onclick="saveRef(${id || "null"})">${t("Kaydet")}</button></div>`);
}

async function attachPdf(id) {
  const f = $("#f_pdf").files[0];
  if (!f) return;
  const fd = new FormData(); fd.append("file", f);
  const r = await fetch(`/api/refs/${id}/attach`, { method: "POST", body: fd });
  if (r.ok) { toast(t("PDF eklendi ✓")); openEdit(id); loadRefs(); }
  else toast(t("PDF eklenemedi"));
}
async function detachPdf(id) {
  if (!confirm(t("PDF eki kaldırılsın mı?"))) return;
  await api(`/api/refs/${id}/detach`, { method: "POST" });
  toast(t("Kaldırıldı")); openEdit(id); loadRefs();
}

async function saveRef(id) {
  const val = (k) => ($("#f_" + k)?.value || "").trim();
  const data = {
    title: val("title"), journal: val("journal"), iso: val("iso"), year: val("year"),
    volume: val("volume"), issue: val("issue"), pages: val("pages"), doi: val("doi"), pmid: val("pmid"),
    notes: val("notes"),
    authors: val("authors").split("\n").map(s => s.trim()).filter(Boolean),
    tags: val("tags").split(",").map(s => s.trim()).filter(Boolean),
    collection_id: collForImport(),
  };
  if (!data.title) return toast(t("Başlık gerekli"));
  try {
    if (id) await api(`/api/refs/${id}`, { method: "PUT", body: JSON.stringify(data) });
    else await api("/api/refs", { method: "POST", body: JSON.stringify(data) });
    closeModal(); toast(t("Kaydedildi ✓")); loadRefs(); loadCollections();
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------- stiller + kaynakça
async function loadStyles() {
  const { styles } = await api("/api/styles");
  $("#style").innerHTML = styles.map(([id, label]) => `<option value="${esc(id)}">${esc(label)}</option>`).join("");
}

function openStyleSearch() {
  showModal(`<h2>${t("Dergi stili ara")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("2000+ dergi stili (Vancouver, AMA, Spine, Neurosurgery…). Seçince stil listesine eklenir.")}</p>
    <div class="field"><input id="styleQ" placeholder="${t("ör: spine, neurosurgery, jama…")}" autofocus oninput="runStyleSearch()"></div>
    <div id="styleResults" style="max-height:340px;overflow:auto;border:1px solid var(--line);border-radius:8px"></div>`);
  runStyleSearch();
}
let _sdeb;
function runStyleSearch() {
  clearTimeout(_sdeb);
  _sdeb = setTimeout(async () => {
    const { results } = await api(`/api/styles/search?q=${encodeURIComponent($("#styleQ").value.trim())}`);
    $("#styleResults").innerHTML = results.map(r =>
      `<div class="style-result" onclick="pickStyle('${esc(r.id)}','${esc(r.label)}')">${esc(r.label)}</div>`).join("") || `<div style='padding:12px'>${t("Sonuç yok.")}</div>`;
  }, 220);
}
function pickStyle(id, label) {
  const sel = $("#style");
  if (![...sel.options].some(o => o.value === id)) {
    const o = document.createElement("option"); o.value = id; o.textContent = label + " ✓"; sel.appendChild(o);
  }
  sel.value = id; closeModal(); toast(t("Stil seçildi: {0}", label));
}

function formatPayload() {
  const ids = [...state.selected];
  return ids.length ? { ids, style: $("#style").value } : { collection: state.collection, style: $("#style").value };
}

async function buildBibliography() {
  const { entries } = await api("/api/format", { method: "POST", body: JSON.stringify(formatPayload()) });
  $("#biblioList").innerHTML = entries.length
    ? entries.map(e => `<li>${esc(e.replace(/^\d+\.\s*/, ""))}</li>`).join("")
    : `<p style='padding:16px'>${t("Kaynak yok.")}</p>`;
  $("#biblioPanel").classList.remove("hidden");
}
function copyBiblio() {
  const text = [...$("#biblioList").querySelectorAll("li")].map((li, i) => `${i + 1}. ${li.textContent}`).join("\n");
  navigator.clipboard.writeText(text).then(() => toast(t("Kaynakça panoya kopyalandı ✓")));
}

async function exportAs(format) {
  const body = JSON.stringify({ ...formatPayload(), format });
  const r = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body });
  if (!r.ok) return toast(t("Dışa aktarma hatası"));
  downloadBlob(await r.blob(), r);
}
function downloadBlob(blob, r) {
  const cd = r.headers.get("Content-Disposition") || "";
  const name = ((cd.match(/filename=([^;]+)/) || [])[1] || "refly-export").replace(/"/g, "");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}

// ---------------------------------------------------------- çok stilde kopyala
const STYLE_LABELS = { vancouver: "Vancouver", ama: "AMA / JAMA", apa: "APA 7", harvard: "Harvard", "the-lancet": "Lancet", nature: "Nature" };
async function openMultiStyle() {
  const ids = [...state.selected];
  const payload = ids.length ? { ids: ids.slice(0, 1) } : { collection: state.collection };
  if (!ids.length && !state.refs.length) return toast(t("Önce bir kaynak seç"));
  if (!ids.length) payload.ids = [state.refs[0].id];
  const styles = Object.keys(STYLE_LABELS);
  const { styles: res } = await api("/api/format/multi", { method: "POST", body: JSON.stringify({ ...payload, styles }) });
  showModal(`<h2>${t("🎨 Çok stilde")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Aynı kaynağın farklı dergi stillerinde hali — tıkla, kopyala.")}</p>
    ${styles.map(s => {
      const txt = (res[s] && res[s][0]) || "";
      return `<div style="margin-bottom:10px"><div style="font-size:12px;color:#6d28d9;font-weight:600">${STYLE_LABELS[s]}</div>
        <div style="display:flex;gap:8px;align-items:flex-start">
          <div style="flex:1;font-size:13px;line-height:1.5">${esc(txt)}</div>
          <button onclick="copyText(${JSON.stringify(txt).replace(/"/g, "&quot;")})">${t("Kopyala")}</button></div></div>`;
    }).join("")}
    <div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`);
}
function copyText(x) { navigator.clipboard.writeText(x).then(() => toast(t("Kopyalandı ✓"))); }

// ---------------------------------------------------------- atıf aracı
function openManuscript() {
  showModal(`<h2>${t("Atıf aracı")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Metnine kaynak no'larını <b>{{id}}</b> veya <b>[#id]</b> olarak yaz. (id = listedeki kaynak; satırın üstüne gelince PMID rozetinde görünür.) Refly sırayla [1],[2]… numaralar ve kaynakçayı üretir.")}</p>
    <div class="ms-grid">
      <textarea id="msText" oninput="msPreview()" placeholder="{{1}} … {{2}} …"></textarea>
      <div class="ms-preview" id="msOut"><i style="color:#9aa6b2">${t("Önizleme burada görünecek…")}</i></div>
    </div>
    <div class="modal-actions">
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button onclick="copyManuscriptText()">${t("📋 Metni kopyala")}</button>
      <button class="primary" onclick="msExport()">${t("Word olarak indir")}</button>
    </div>`, true);
}
// ---------------------------------------------------------- yaz & atıfla editörü (#8)
function openWriter() {
  showModal(`<h2>${t("✍️ Yaz & atıfla")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Yaz; imlecin olduğu yere kütüphaneden atıf ekle. Sağda numaralı metin + kaynakça canlı oluşur, Word olarak indir.")}</p>
    <div style="display:flex;gap:6px;margin-bottom:6px;position:relative">
      <input id="wCite" placeholder="${t("➕ Atıf ekle: kütüphanede ara…")}" oninput="wSearch()" autocomplete="off" style="flex:1">
      <select id="wStyle" onchange="wPreview()" style="max-width:150px"></select>
      <div id="wResults" class="dropdown hidden" style="top:42px;left:0;right:auto;max-height:230px;overflow:auto;min-width:280px"></div>
    </div>
    <div class="ms-grid">
      <textarea id="wText" oninput="wPreview()" placeholder="${t("Metnini buraya yaz…")}" style="min-height:300px"></textarea>
      <div class="ms-preview" id="wOut" style="min-height:300px"><i style="color:#9aa6b2">${t("Önizleme burada görünecek…")}</i></div>
    </div>
    <div class="modal-actions">
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button id="wRephraseBtn" class="magic" onclick="wRephrase()" title="${t("Seçili metni (yoksa tümünü) daha net/akademik yaz — atıflar korunur")}">${t("✍️ Yeniden ifade et")}</button>
      <button onclick="wCopy()">${t("📋 Metni kopyala")}</button>
      <button class="primary" onclick="wExport()">${t("Word olarak indir")}</button>
    </div>`, true);
  const ws = $("#wStyle"); ws.innerHTML = $("#style").innerHTML; ws.value = $("#style").value;
}
let _wDeb, _wResult = null;
async function wSearch() {
  const q = $("#wCite").value.trim(), box = $("#wResults");
  if (q.length < 2) { box.classList.add("hidden"); return; }
  const { refs } = await api(`/api/refs?collection=all&search=${encodeURIComponent(q)}`);
  box.innerHTML = refs.length
    ? refs.slice(0, 8).map(r => `<a onclick="insertCite(${r.id})">${esc((r.authors || [])[0] || "")} ${esc(r.year || "")} — ${esc((r.title || "").slice(0, 52))}</a>`).join("")
    : `<a style="color:#8a97a8">${t("Sonuç yok — önce kütüphanene ekle")}</a>`;
  box.classList.remove("hidden");
}
function insertCite(id) {
  const ta = $("#wText"), pos = ta.selectionStart ?? ta.value.length, marker = `[#${id}]`;
  ta.value = ta.value.slice(0, pos) + marker + ta.value.slice(pos);
  ta.focus(); ta.selectionStart = ta.selectionEnd = pos + marker.length;
  $("#wResults").classList.add("hidden"); $("#wCite").value = "";
  wPreview();
}
function wPreview() {
  clearTimeout(_wDeb);
  _wDeb = setTimeout(async () => {
    const text = $("#wText").value;
    if (!text.trim()) { $("#wOut").innerHTML = `<i style='color:#9aa6b2'>${t("Önizleme…")}</i>`; _wResult = null; return; }
    const d = await api("/api/manuscript", { method: "POST", body: JSON.stringify({ text, style: $("#wStyle").value }) });
    _wResult = d;
    let html = `<div style="white-space:pre-wrap">${esc(d.text)}</div>`;
    if (d.missing && d.missing.length) html += `<p style="color:#c0392b">${t("⚠ Bulunamayan id: {0}", d.missing.join(", "))}</p>`;
    if (d.entries.length) html += `<hr><b>${t("Kaynaklar")}</b><ol style="padding-left:18px">${d.entries.map(e => `<li>${esc(e.replace(/^\d+\.\s*/, ""))}</li>`).join("")}</ol>`;
    $("#wOut").innerHTML = html;
  }, 300);
}
function wCopy() {
  if (!_wResult) return toast(t("Önce yaz"));
  let txt = _wResult.text || "";
  if (_wResult.entries && _wResult.entries.length) txt += "\n\n" + t("Kaynaklar") + "\n" + _wResult.entries.join("\n");
  copyStr(txt);
}
async function wExport() {
  const text = $("#wText").value;
  if (!text.trim()) return toast(t("Önce metin yaz"));
  const r = await fetch("/api/manuscript/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, style: $("#wStyle").value }) });
  if (!r.ok) return toast(t("Hata"));
  downloadBlob(await r.blob(), r); toast(t("İndirildi ✓"));
}
async function wRephrase() {
  const ta = $("#wText");
  let s = ta.selectionStart, e = ta.selectionEnd;
  if (s === e) { s = 0; e = ta.value.length; }        // seçim yoksa tüm metin
  const sel = ta.value.slice(s, e).trim();
  if (!sel) return toast(t("Önce yaz"));
  const btn = $("#wRephraseBtn"), lbl = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "…"; }
  try {
    const d = await api("/api/rephrase", { method: "POST", body: JSON.stringify({ text: sel }) });
    if (d && d.text) {
      ta.value = ta.value.slice(0, s) + d.text + ta.value.slice(e);
      ta.selectionStart = s; ta.selectionEnd = s + d.text.length;
      wPreview();
      toast(t("Yeniden yazıldı ✓"));
    }
  } catch (err) { toast(err.message || t("Hata")); }
  if (btn) { btn.disabled = false; btn.textContent = lbl; }
  ta.focus();
}
function openDisclosure() {
  showModal(`<h2>${t("📄 AI kullanım beyanı")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Dergilerin istediği 'AI'yı nerede kullandım' beyanını dürüstçe üretir — şeffaflık için, gizlemek için değil.")}</p>
    <div class="field"><label>${t("Refly'da hangi AI yardımlarını kullandın?")}</label>
      <label class="dchk"><input type="checkbox" class="dUse" value="autocite" checked> ${t("Otomatik referanslama (gerçek kaynak + atıf)")}</label>
      <label class="dchk"><input type="checkbox" class="dUse" value="rephrase"> ${t("Metin netleştirme (Rephrase)")}</label>
      <label class="dchk"><input type="checkbox" class="dUse" value="synthesis"> ${t("AI literatür sentezi")}</label>
      <label class="dchk"><input type="checkbox" class="dUse" value="asklibrary"> ${t("Kütüphaneye sor (atıflı yanıt)")}</label>
      <label class="dchk"><input type="checkbox" class="dUse" value="audit"> ${t("Atıf denetimi / geri çekilme kontrolü")}</label>
      <label class="dchk"><input type="checkbox" class="dUse" value="autotag"> ${t("Otomatik etiketleme")}</label>
    </div>
    <div class="field" style="display:flex;gap:8px">
      <input id="dJournal" placeholder="${t("Dergi / politika (opsiyonel), ör. ICMJE, Nature")}" style="flex:1" autocomplete="off">
      <select id="dPlace" style="max-width:180px" title="${t("Nerede görünecek")}">
        <option value="Methods">${t("Yöntemler")}</option>
        <option value="Acknowledgements">${t("Teşekkür")}</option>
        <option value="Declaration">${t("Beyan")}</option>
        <option value="Cover letter">${t("Ön yazı")}</option>
      </select>
    </div>
    <div id="dOut" class="ac-text hidden" style="white-space:pre-wrap;margin-top:4px"></div>
    <div class="modal-actions">
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button id="dCopyBtn" class="hidden" onclick="copyStr($('#dOut').textContent)">${t("📋 Kopyala")}</button>
      <button id="dGenBtn" class="primary" onclick="genDisclosure()">${t("Beyanı üret")}</button>
    </div>`, true);
}
async function genDisclosure() {
  const uses = [...document.querySelectorAll(".dUse:checked")].map(c => c.value);
  const journal = $("#dJournal").value.trim(), placement = $("#dPlace").value;
  const btn = $("#dGenBtn"), lbl = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "…"; }
  try {
    const d = await api("/api/ai-disclosure", { method: "POST", body: JSON.stringify({ uses, journal, placement }) });
    const out = $("#dOut");
    out.textContent = d.statement || "";
    out.classList.remove("hidden");
    $("#dCopyBtn").classList.remove("hidden");
  } catch (err) { toast(err.message || t("Hata")); }
  if (btn) { btn.disabled = false; btn.textContent = lbl; }
}

let _mdeb, _msResult = null;
function msPreview() {
  clearTimeout(_mdeb);
  _mdeb = setTimeout(async () => {
    const text = $("#msText").value;
    if (!text.trim()) { $("#msOut").innerHTML = `<i style='color:#9aa6b2'>${t("Önizleme…")}</i>`; _msResult = null; return; }
    const d = await api("/api/manuscript", { method: "POST", body: JSON.stringify({ text, style: $("#style").value }) });
    _msResult = d;
    let html = `<div style="white-space:pre-wrap">${esc(d.text)}</div>`;
    if (d.missing && d.missing.length) html += `<p style="color:#c0392b">${t("⚠ Bulunamayan id: {0}", d.missing.join(", "))}</p>`;
    if (d.entries.length) html += `<hr><b>${t("Kaynaklar")}</b><ol style="padding-left:18px">${d.entries.map(e => `<li>${esc(e.replace(/^\d+\.\s*/, ""))}</li>`).join("")}</ol>`;
    $("#msOut").innerHTML = html;
  }, 300);
}
async function msExport() {
  const text = $("#msText").value;
  if (!text.trim()) return toast(t("Önce metin yaz"));
  const r = await fetch("/api/manuscript/export", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, style: $("#style").value }) });
  if (!r.ok) return toast(t("Hata")); downloadBlob(await r.blob(), r); toast(t("İndirildi ✓"));
}
function copyManuscriptText() {
  if (!_msResult) return toast(t("Önce metin yaz"));
  let txt = (_msResult.text || "").trim();
  if (_msResult.entries && _msResult.entries.length) txt += "\n\n" + t("Kaynaklar") + "\n" + _msResult.entries.join("\n");
  navigator.clipboard.writeText(txt).then(() => toast(t("Metin kopyalandı ✓")));
}

// ---------------------------------------------------------- ilgili makale öner
let _relCands = [];
async function showRelated(id) {
  showModal(`<h2>${t("🔗 İlgili makaleler")}</h2><div id="relBody"><span class="spin"></span> ${t("PubMed taranıyor…")}</div>`);
  try {
    const j = await api(`/api/refs/${id}/related`);
    _relCands = j.candidates;
    if (!j.candidates.length) { $("#relBody").innerHTML = `<p>${t("Yeni öneri bulunamadı (hepsi zaten kütüphanende olabilir).")}</p>`; return; }
    $("#relBody").innerHTML = `<p style="color:#6b7785;font-size:13px">${t("\"{0}…\" makalesine benzer, kütüphanende olmayan makaleler. Atıf sayısı = etki göstergesi.", esc(j.source_title.slice(0, 70)))}</p>` +
      j.candidates.map((c, i) => `<div class="cand"><input type="checkbox" id="r${i}">
        <div><div class="cand-title">${esc(c.title)}</div>
        <div class="cand-meta">${esc((c.authors || []).slice(0, 3).join(", "))} · ${esc(c.iso || c.journal)} · ${esc(c.year)}
          <b style="color:#2257c5"> · ${t("{0} atıf", c.citations)}</b>${refLinks(c)}</div></div></div>`).join("") +
      `<div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
        <button class="primary" onclick="addSelectedRelated()">${t("Seçilenleri ekle")}</button></div>`;
  } catch (e) { $("#relBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}
async function addSelectedRelated() {
  const items = _relCands.filter((_, i) => $("#r" + i)?.checked);
  if (!items.length) return toast(t("Seçim yok"));
  const j = await api("/api/import/add", { method: "POST", body: JSON.stringify({ items, collection: collForImport() }) });
  closeModal(); toast(importedMsg(j)); loadRefs(); loadCollections();
}
// ---------------------------------------------------------- atıf ağı (snowball)
let _snowRefs = [], _snowCits = [];
async function showSnowball(id) {
  showModal(`<h2>${t("🌐 Atıf ağı")}</h2><div id="snowBody"><span class="spin"></span> ${t("Atıf ağı taranıyor…")}</div>`, true);
  try {
    const j = await api(`/api/refs/${id}/snowball`);
    _snowRefs = j.references || []; _snowCits = j.citations || [];
    if (!_snowRefs.length && !_snowCits.length) { $("#snowBody").innerHTML = `<p>${t("Yeni makale bulunamadı (hepsi zaten kütüphanende olabilir).")}</p>`; return; }
    const sect = (title, arr, pfx) => arr.length ? `<h3 style="margin:14px 0 6px;font-size:14.5px">${title} <span style="color:#8a97a8;font-weight:400">(${arr.length})</span></h3>` +
      arr.map((c, i) => `<div class="cand"><input type="checkbox" id="${pfx}${i}">
        <div><div class="cand-title">${esc(c.title)}</div>
        <div class="cand-meta">${esc((c.authors || []).slice(0, 3).join(", "))} · ${esc(c.journal)} · ${esc(c.year)}${refLinks(c)}</div></div></div>`).join("") : "";
    $("#snowBody").innerHTML =
      `<p style="color:#6b7785;font-size:13px">${t("\"{0}…\" makalesinin atıf ağı — kütüphanende olmayanlar.", esc((j.source_title || "").slice(0, 70)))}</p>` +
      sect(t("📖 Kaynakçası (bu makalenin atıf yaptıkları)"), _snowRefs, "sr") +
      sect(t("📈 Atıf verenler (bu makaleyi gösterenler)"), _snowCits, "sc") +
      `<div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
        <button class="primary" onclick="addSelectedSnowball()">${t("Seçilenleri ekle")}</button></div>`;
  } catch (e) { $("#snowBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}
async function addSelectedSnowball() {
  const items = [..._snowRefs.filter((_, i) => $("#sr" + i)?.checked), ..._snowCits.filter((_, i) => $("#sc" + i)?.checked)];
  if (!items.length) return toast(t("Seçim yok"));
  const j = await api("/api/import/add", { method: "POST", body: JSON.stringify({ items, collection: collForImport() }) });
  closeModal(); toast(importedMsg(j)); loadRefs(); loadCollections();
}
// ---------------------------------------------------------- kanıt-yönü (Consensus Meter)
function openEvidence() {
  showModal(`<h2>${t("⚖️ Kanıt kontrolü")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Evet/hayır klinik bir soru yaz; Refly gerçek makaleleri bulup her birini destekliyor/desteklemiyor/karışık diye sınıflar.")}</p>
    <div class="field"><input id="evQ" placeholder="${t("ör. Egzersiz tedavisi kronik bel ağrısını azaltır mı?")}" onkeydown="if(event.key==='Enter')runEvidence()" autocomplete="off"></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button class="primary magic" onclick="runEvidence()">${t("Kanıtı tara")}</button></div>
    <div id="evBody"></div>`, true);
}
async function runEvidence() {
  const q = $("#evQ").value.trim(); if (!q) return toast(t("Soru yaz"));
  $("#evBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Kanıt taranıyor…")}</div>`;
  try {
    const r = await api("/api/evidence", { method: "POST", body: JSON.stringify({ question: q }) });
    if (!r.verdicts || !r.verdicts.length) { $("#evBody").innerHTML = `<p style="margin-top:12px">${t("Kaynak bulunamadı — soruyu sadeleştir.")}</p>`; return; }
    const c = r.counts, tot = r.n || 1, pct = k => Math.round((c[k] || 0) / tot * 100);
    const meter = `<div style="display:flex;height:14px;border-radius:8px;overflow:hidden;margin:14px 0 5px">
      <div style="width:${pct('yes')}%;background:#16a34a"></div><div style="width:${pct('no')}%;background:#e11d48"></div>
      <div style="width:${pct('mixed')}%;background:#d97706"></div><div style="width:${pct('unclear')}%;background:#cbd5e1"></div></div>
      <div style="font-size:12.5px;color:#6b7785;margin-bottom:6px">
        <span style="color:#16a34a">● ${t("Destekliyor")}: ${c.yes || 0}</span> · <span style="color:#e11d48">● ${t("Desteklemiyor")}: ${c.no || 0}</span> · <span style="color:#d97706">● ${t("Karışık")}: ${c.mixed || 0}</span> · <span style="color:#94a3b8">● ${t("Belirsiz")}: ${c.unclear || 0}</span></div>`;
    const badge = s => ({ yes: `<span class="badge" style="background:#dcfce7;color:#15803d">${t("Destekliyor")}</span>`, no: `<span class="badge" style="background:#ffe4e6;color:#be123c">${t("Desteklemiyor")}</span>`, mixed: `<span class="badge" style="background:#fef3c7;color:#b45309">${t("Karışık")}</span>`, unclear: `<span class="badge">${t("Belirsiz")}</span>` }[s] || "");
    const cards = r.verdicts.map(v => `<div class="cand" style="display:block">
      <div style="margin-bottom:3px">${badge(v.stance)}</div>
      <div class="cand-title">${esc(v.title)}</div>
      <div class="cand-meta">${esc((v.authors || [])[0] || "")} · ${esc(v.journal)} · ${esc(v.year)}${refLinks(v)}</div>
      ${v.finding ? `<div style="font-size:13px;margin-top:4px">${esc(v.finding)}</div>` : ""}</div>`).join("");
    $("#evBody").innerHTML = meter + `<p style="font-size:11.5px;color:#8a97a8;margin:2px 0 8px">${t("Not: sınıflama AI tahminidir, kesin gerçek değildir — kaynakları kendin doğrula.")}</p>` + cards;
  } catch (e) { $("#evBody").innerHTML = `<p style="color:#c0392b;margin-top:12px">${esc(e.message)}</p>`; }
}
// ---------------------------------------------------------- karşılaştırma matrisi
let _cmp = null;
function cmpCol(k) { return { design: "Çalışma tasarımı", sample: "Örneklem (N / popülasyon)", outcome: "Ana sonuç / bulgu", limitations: "Sınırlılıklar / rigor" }[k] || k; }
async function openCompare() {
  if (state.selected.size < 2) return toast(t("Karşılaştırmak için en az 2 kaynak seç (satırdaki kutucuk)."));
  showModal(`<h2>${t("📊 Karşılaştırma matrisi")}</h2><div id="cmpBody"><div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Çıkarılıyor…")}</div></div>`, true);
  try {
    _cmp = await api("/api/compare", { method: "POST", body: JSON.stringify({ ids: [...state.selected] }) });
    const rows = _cmp.rows || [];
    if (!rows.length) { $("#cmpBody").innerHTML = `<p>${t("Sonuç yok")}</p>`; return; }
    let html = `<div style="overflow:auto;max-height:58vh"><table class="cmp-table"><thead><tr><th>${t("Makale")}</th>${_cmp.columns.map(cl => `<th>${t(cmpCol(cl.key))}</th>`).join("")}</tr></thead><tbody>`;
    rows.forEach(row => {
      html += `<tr><td><b>${esc((row.authors || [])[0] || "")} ${esc(row.year || "")}</b><br><span style="color:#6b7785">${esc((row.title || "").slice(0, 90))}</span>${refLinks(row)}</td>
        <td>${esc(row.design)}</td><td>${esc(row.sample)}</td><td>${esc(row.outcome)}</td><td>${esc(row.limitations)}</td></tr>`;
    });
    html += `</tbody></table></div><div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button><button class="primary" onclick="exportCompareCsv()">${t("⬇ CSV indir")}</button></div>`;
    $("#cmpBody").innerHTML = html;
  } catch (e) { $("#cmpBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}
function exportCompareCsv() {
  if (!_cmp || !_cmp.rows) return;
  const cell = s => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const head = ["Author", "Year", "Title", "DOI", "PMID", "Design", "Sample", "Outcome", "Limitations"];
  const lines = [head.map(cell).join(",")];
  _cmp.rows.forEach(r => lines.push([(r.authors || [])[0] || "", r.year, r.title, r.doi, r.pmid, r.design, r.sample, r.outcome, r.limitations].map(cell).join(",")));
  const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "refly-comparison.csv"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
// ---------------------------------------------------------- anlamsal (AI) kütüphane araması
function openSemanticSearch() {
  showModal(`<h2>${t("🧠 Akıllı arama")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Doğal dille yaz; Refly kütüphanendeki kayıtları ANLAMCA sıralar (kelime birebir geçmese de).")}</p>
    <div class="field"><input id="semQ" placeholder="${t("ör. yaşlılarda bel ağrısı için egzersizin etkinliği")}" onkeydown="if(event.key==='Enter')runSemanticSearch()" autocomplete="off"></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button class="primary magic" onclick="runSemanticSearch()">${t("Ara")}</button></div>
    <div id="semBody"></div>`, true);
}
async function runSemanticSearch() {
  const q = $("#semQ").value.trim(); if (!q) return toast(t("Sorgu yaz"));
  $("#semBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Kütüphane sıralanıyor…")}</div>`;
  try {
    const r = await api("/api/library/semantic-search", { method: "POST", body: JSON.stringify({ query: q }) });
    if (!r.results || !r.results.length) { $("#semBody").innerHTML = `<p style="margin-top:12px">${t("İlgili kayıt bulunamadı ({0} tarandı).", r.scanned || 0)}</p>`; return; }
    $("#semBody").innerHTML = `<p style="font-size:12px;color:#8a97a8;margin:10px 0 6px">${t("{0} kayıt tarandı — en ilgili {1} tanesi:", r.scanned, r.results.length)}</p>` +
      r.results.map(c => `<div class="cand" style="display:block">
        <div class="cand-title" onclick="openEdit(${c.id})" style="cursor:pointer">${esc(c.title)}</div>
        <div class="cand-meta">${esc((c.authors || [])[0] || "")} · ${esc(c.journal)} · ${esc(c.year)}${refLinks(c)}</div>
        ${c.reason ? `<div style="font-size:12.5px;margin-top:3px;color:#6b7785">${esc(c.reason)}</div>` : ""}</div>`).join("");
  } catch (e) { $("#semBody").innerHTML = `<p style="color:#c0392b;margin-top:12px">${esc(e.message)}</p>`; }
}
// ---------------------------------------------------------- dergi bul (journal finder)
function openJournalFinder() {
  showModal(`<h2>${t("📰 Dergi bul")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Makalenin başlığını ve özetini yapıştır; Refly uygun hedef dergileri önerir.")}</p>
    <div class="field"><input id="jrnTitle" placeholder="${t("Makale başlığı")}" autocomplete="off"></div>
    <div class="field"><textarea id="jrnAbs" placeholder="${t("Özet (abstract)…")}" style="min-height:120px"></textarea></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button class="primary magic" onclick="runJournalFinder()">${t("Dergi öner")}</button></div>
    <div id="jrnBody"></div>`, true);
}
async function runJournalFinder() {
  const title = $("#jrnTitle").value.trim(), abstract = $("#jrnAbs").value.trim();
  if (!title && !abstract) return toast(t("Başlık ya da özet gir"));
  $("#jrnBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Dergiler öneriliyor…")}</div>`;
  try {
    const r = await api("/api/journal-suggest", { method: "POST", body: JSON.stringify({ title, abstract }) });
    if (!r.journals || !r.journals.length) { $("#jrnBody").innerHTML = `<p style="margin-top:12px">${t("Öneri üretilemedi.")}</p>`; return; }
    $("#jrnBody").innerHTML = `<p style="font-size:11.5px;color:#8a97a8;margin:10px 0 6px">${t("Not: öneriler AI tahminidir — kapsamı derginin sitesinden doğrula.")}</p>` +
      r.journals.map(j => `<div class="cand" style="display:block">
        <div class="cand-title">${esc(j.name)}</div>
        ${j.fit ? `<div style="font-size:13px;margin-top:2px">${esc(j.fit)}</div>` : ""}
        ${j.scope ? `<div class="cand-meta">${esc(j.scope)}</div>` : ""}</div>`).join("");
  } catch (e) { $("#jrnBody").innerHTML = `<p style="color:#c0392b;margin-top:12px">${esc(e.message)}</p>`; }
}
// ---------------------------------------------------------- AI özeti (TL;DR)
async function showTldr(id) {
  showModal(`<h2>${t("📝 AI özeti")}</h2><div id="tldrBody"><span class="spin"></span> ${t("Özetleniyor…")}</div>`);
  try {
    const r = await api(`/api/refs/${id}/tldr`, { method: "POST" });
    let html = r.tldr ? `<p style="font-size:15px;line-height:1.5">${esc(r.tldr)}</p>` : "";
    if (r.points && r.points.length) html += `<ul style="margin-top:10px;padding-left:18px;line-height:1.6">${r.points.map(p => `<li>${esc(p)}</li>`).join("")}</ul>`;
    if (!html) html = `<p>${t("Özet üretilemedi.")}</p>`;
    const h = r.health || {};
    let hbits = [];
    if (h.kind === "retracted") hbits.push(`<b style="color:#be123c">${t("⚠ GERİ ÇEKİLMİŞ")}</b>`);
    else if (h.kind === "concern") hbits.push(`<b style="color:#b45309">${t("⚠ Endişe ifadesi")}</b>`);
    else if (h.kind === "erratum") hbits.push(`<b style="color:#a16207">${t("Erratum")}</b>`);
    else hbits.push(`<span>${t("Bütünlük bayrağı yok")}</span>`);
    if (h.citations != null) hbits.push(`${t("Atıf")}: <b>${h.citations}</b>`);
    const health = `<div class="rhealth"><span>${t("Referans sağlığı")}:</span>${hbits.join("")}</div>`;
    $("#tldrBody").innerHTML = html + health + `<p style="font-size:11px;color:#9aa6b2;margin-top:10px">${t("AI özeti — orijinali doğrula.")}</p><div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`;
  } catch (e) { $("#tldrBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}
// ---------------------------------------------------------- yönetim paneli (admin)
async function openAdmin() {
  showModal(`<h2>${t("🛠 Yönetim paneli")}</h2><div id="admBody"><span class="spin"></span></div>`, true);
  try {
    const s = await api("/api/admin/overview");
    const plans = Object.entries(s.plans || {}).map(([k, v]) => `${esc(k)}: <b>${v}</b>`).join(" · ") || "—";
    const usage = Object.entries(s.usage_this_month || {}).map(([k, v]) => `${esc(k)}: <b>${v}</b>`).join(" · ") || "—";
    $("#admBody").innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="num">${s.users}</div><div class="lbl">${t("Toplam kullanıcı")}</div></div>
        <div class="stat-card"><div class="num">${s.new7}</div><div class="lbl">${t("Son 7 gün")}</div></div>
        <div class="stat-card"><div class="num">${s.new30}</div><div class="lbl">${t("Son 30 gün")}</div></div>
        <div class="stat-card"><div class="num">${s.total_refs}</div><div class="lbl">${t("Toplam kaynak")}</div></div>
      </div>
      <p style="margin-top:12px"><b>${t("Planlar")}:</b> ${plans} &nbsp;·&nbsp; ${t("Doğrulanmış")}: <b>${s.verified}</b></p>
      <p style="margin-top:4px"><b>${t("Bu ay AI kullanımı")} (${esc(s.period)}):</b> ${usage}</p>
      <p style="font-size:11.5px;color:#8a97a8;margin-top:10px">${t("AI kullanım sayıları maliyetin ana göstergesidir; ücretli planlar bunları kullanıcı başına sınırlar.")}</p>
      <div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`;
  } catch (e) { $("#admBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}
// ---------------------------------------------------------- derin arama (iterative deep search)
let _deepResults = [];
function openDeepSearch() {
  showModal(`<h2>${t("🔭 Derin arama")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Çok turlu arama: her tur yeni açılar üretir, tek aramadan çok daha fazlasını bulur; sonunda dürüst bir kapsama tahmini verir. ~30 sn sürebilir.")}</p>
    <div class="field"><input id="deepQ" placeholder="${t("Araştırma sorusu / konu")}" onkeydown="if(event.key==='Enter')runDeepSearch()" autocomplete="off"></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button class="primary magic" onclick="runDeepSearch()">${t("Derin ara")}</button></div>
    <div id="deepBody"></div>`, true);
}
async function runDeepSearch() {
  const q = $("#deepQ").value.trim(); if (!q) return toast(t("Soru yaz"));
  $("#deepBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Derin arama sürüyor (çok tur)… ~30 sn")}</div>`;
  try {
    const r = await api("/api/deep-search", { method: "POST", body: JSON.stringify({ query: q }) });
    _deepResults = r.results || [];
    if (!_deepResults.length) { $("#deepBody").innerHTML = `<p style="margin-top:12px">${t("Sonuç bulunamadı.")}</p>`; return; }
    const cov = (r.coverage != null) ? r.coverage : null;
    const covBar = cov != null ? `<div style="margin:12px 0 2px"><div style="display:flex;justify-content:space-between;font-size:12.5px;color:#6b7785"><span>${t("Tahmini kapsama")}</span><b>${cov}%</b></div>
      <div style="height:10px;background:#e9edf6;border-radius:6px;overflow:hidden;margin-top:3px"><div style="width:${cov}%;height:100%;background:var(--grad)"></div></div></div>` : "";
    const note = r.note ? `<p style="font-size:12px;color:#8a97a8;margin:6px 0">${t("Kaçırılmış olabilir")}: ${esc(r.note)}</p>` : "";
    const meta = `<p style="font-size:12px;color:#8a97a8;margin:8px 0 4px">${t("{0} turda {1} benzersiz makale bulundu.", r.rounds, _deepResults.length)}</p>`;
    const list = _deepResults.map((c, i) => `<div class="cand">${c.in_library ? `<span class="badge" style="margin-top:2px">${t("kütüphanede")}</span>` : `<input type="checkbox" id="d${i}">`}
      <div><div class="cand-title">${esc(c.title)}</div>
      <div class="cand-meta">${esc((c.authors || []).slice(0, 3).join(", "))} · ${esc(c.journal)} · ${esc(c.year)}${refLinks(c)}</div></div></div>`).join("");
    $("#deepBody").innerHTML = covBar + note + meta + list +
      `<div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button>
       <button class="primary" onclick="addSelectedDeep()">${t("Seçilenleri ekle")}</button></div>`;
  } catch (e) { $("#deepBody").innerHTML = `<p style="color:#c0392b;margin-top:12px">${esc(e.message)}</p>`; }
}
async function addSelectedDeep() {
  const items = _deepResults.filter((c, i) => !c.in_library && $("#d" + i)?.checked);
  if (!items.length) return toast(t("Seçim yok"));
  const j = await api("/api/import/add", { method: "POST", body: JSON.stringify({ items, collection: collForImport() }) });
  closeModal(); toast(importedMsg(j)); loadRefs(); loadCollections();
}

// ---------------------------------------------------------- otomatik etiketleme
async function autotagAll() {
  if (!confirm(t("Etiketsiz kayıtlar Claude ile otomatik etiketlenecek. Devam?"))) return;
  toast(t("Etiketleniyor… (biraz sürebilir)"), 8000);
  try {
    const j = await api("/api/autotag/all", { method: "POST", body: JSON.stringify({ collection: state.collection }) });
    let m = t("{0}/{1} kayıt etiketlendi", j.tagged, j.processed);
    if (j.remaining) m += t(" · {0} kaldı, tekrar çalıştır", j.remaining);
    toast(m, 5000); loadRefs(); loadCollections();
  } catch (e) { toast(e.message); }
}
async function autotagOne(id) {
  toast(t("Etiket öneriliyor…"), 4000);
  const j = await api(`/api/refs/${id}/autotag`, { method: "POST" });
  const inp = $("#f_tags");
  if (inp) inp.value = j.tags.join(", ");
  toast(j.added.length ? t("Önerilen: {0} ✓", j.added.join(", ")) : t("Etiket önerilemedi"));
  loadCollections();
}

// ---------------------------------------------------------- otomatik referanslama
let _acJob = null, _acTimer = null, _acResult = null;
function openAutoCite() {
  showModal(`<h2>${t("✨ Otomatik referansla")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("ChatGPT'yle yazdığın (referanssız ya da <b>sahte referanslı</b>) metni yapıştır ya da Word/PDF olarak yükle. Refly her iddiayı okur, PubMed'de <b>gerçek</b> kaynağı bulur, özetini doğrular ve atıfları yerleştirir.")}</p>
    <div class="field"><textarea id="acText" style="min-height:170px" placeholder="${t("Metnini buraya yapıştır…")}"></textarea></div>
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px">
      <label style="font-size:13px;color:#6b7785">${t("📎 ya da dosya:")} <input type="file" id="acFile" accept=".docx,.pdf,.txt"></label>
      <label style="font-size:13px;color:#6b7785"><input type="checkbox" id="acClean" checked> ${t("Mevcut/sahte atıfları temizle")}</label>
    </div>
    <div style="display:flex;align-items:center;gap:10px">
      <label style="font-size:13px;color:#6b7785">${t("Stil:")} <b id="acStyle"></b></label>
      <span style="flex:1"></span>
      <button onclick="closeModal()">${t("Vazgeç")}</button>
      <button class="primary magic" onclick="startAutoCite()">${t("Tara ve referansla")}</button>
    </div>
    <div id="acBody"></div>`, true);
  $("#acStyle").textContent = $("#style").options[$("#style").selectedIndex]?.text || "Vancouver";
}

// Onboarding: auto-cite modalını örnek metinle açar (kullanıcı sihri hemen görsün)
const _AC_SAMPLE = "Chronic low back pain is one of the leading causes of disability worldwide. " +
  "Exercise therapy reduces pain and improves function in patients with chronic low back pain. " +
  "Lumbar disc herniation is a common cause of sciatica. " +
  "Microdiscectomy provides faster short-term relief of sciatica than conservative care.";
function openAutoCiteSample() {
  openAutoCite();
  const ta = $("#acText");
  if (ta) { ta.value = _AC_SAMPLE; ta.focus(); }
}

async function startAutoCite() {
  const file = $("#acFile").files[0];
  const text = $("#acText").value.trim();
  if (!file && text.length < 40) return toast(t("Metin yapıştır ya da dosya seç"));
  $("#acBody").innerHTML = `<div class="progress"><div class="fill" id="acFill"></div></div>
    <div class="ac-prog-label" id="acLabel"><span class="spin"></span> ${t("Başlatılıyor…")}</div>`;
  const clean = $("#acClean").checked;
  try {
    let resp;
    if (file) {
      const fd = new FormData();
      fd.append("file", file); fd.append("style", $("#style").value);
      fd.append("clean_existing", clean ? "1" : "0");
      resp = await (await fetch("/api/autocite/start", { method: "POST", body: fd })).json();
    } else {
      resp = await api("/api/autocite/start", { method: "POST",
        body: JSON.stringify({ text, style: $("#style").value, clean_existing: clean }) });
    }
    if (resp.error) throw new Error(resp.error);
    _acJob = resp.job_id;
    _acTimer = setInterval(pollAutoCite, 1500);
  } catch (e) { $("#acBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}

async function pollAutoCite() {
  if (!_acJob) return;
  const j = await api(`/api/autocite/status/${_acJob}`);
  if (j.state === "running") {
    const pct = j.total ? Math.round(j.done / j.total * 100) : 8;
    $("#acFill").style.width = pct + "%";
    $("#acLabel").innerHTML = `<span class="spin"></span> ${esc(t(j.stage || ""))} ${j.total ? `(${j.done}/${j.total})` : ""}`;
    return;
  }
  clearInterval(_acTimer); _acTimer = null;
  if (j.state === "error") { $("#acBody").innerHTML = `<p style="color:#c0392b">${t("Hata")}: ${esc(j.error)}</p>`; return; }
  _acResult = j.result;
  renderAutoCiteResult(j.result);
}

function confColor(c) { return c >= 85 ? "#1f9d57" : c >= 70 ? "#d98c00" : "#c0392b"; }

// Bir kayda erişim/indirme linkleri (DOI yayıncıya, PubMed özet+tam metin linklerine)
function refLinks(c) {
  if (!c) return "";
  const parts = [];
  if (c.doi) parts.push(`<a href="https://doi.org/${encodeURIComponent(c.doi)}" target="_blank" rel="noopener" style="color:#2257c5">DOI</a>`);
  if (c.pmid) parts.push(`<a href="https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(c.pmid)}/" target="_blank" rel="noopener" style="color:#2257c5">PubMed</a>`);
  return parts.length ? ` <span style="font-size:12px;white-space:nowrap">🔗 ${parts.join(" · ")}</span>` : "";
}

// İnceleme paneli durumu: atıf stili + reddedilen atıf numaraları (kabul/ret)
var _acStyle = "num";        // "num" | "authoryear"
var _acRejected = new Set();

function renderAutoCiteResult(r) {
  _acResult = r; _acStyle = "num"; _acRejected = new Set();
  drawAutoCiteResult();
}
function acSetStyle(s) { _acStyle = s; drawAutoCiteResult(); }
function acToggle(num) { _acRejected.has(num) ? _acRejected.delete(num) : _acRejected.add(num); drawAutoCiteResult(); }
function acAccepted() { return (_acResult.citations || []).filter(c => !_acRejected.has(c.num)); }

function acLabel(c, newNum) {
  if (_acStyle === "authoryear") {
    const fam = ((c && c.author) || "").split(/\s+/)[0] || "?";
    return `(${fam}${c && c.year ? " " + c.year : ""})`;
  }
  return `[${newNum}]`;
}
// annotated_text'i güncel stil + kabul/ret'e göre yeniden kurar (html=true → önizleme)
function acRenderText(html) {
  const r = _acResult, accepted = acAccepted(), map = {};
  accepted.forEach((c, i) => map[c.num] = i + 1);
  return (html ? esc(r.annotated_text) : r.annotated_text).replace(/\s*\[(\d+)\]/g, (m, n) => {
    n = +n;
    if (_acRejected.has(n)) return "";           // reddedilen: işaretçi + öndeki boşluk çıkar
    const c = (r.citations || []).find(x => x.num === n);
    const lab = acLabel(c, map[n]);
    return html ? ` <span class="cite" title="${esc(c ? c.title + ' (%' + c.confidence + ')' : '')}">${esc(lab)}</span>` : ` ${lab}`;
  });
}

function drawAutoCiteResult() {
  const r = _acResult, accepted = acAccepted(), map = {};
  accepted.forEach((c, i) => map[c.num] = i + 1);
  let html = `<div class="ac-stats">
      <div><b>${r.n_claims}</b>${t("iddia bulundu")}</div>
      <div><b style="color:#1f9d57">${accepted.length}</b>${t("kaynak (kabul)")}</div>
      ${_acRejected.size ? `<div><b style="color:#c0392b">${_acRejected.size}</b>${t("reddedildi")}</div>` : ""}
      <div><b style="color:${r.unmatched.length ? '#d98c00' : '#6b7785'}">${r.unmatched.length}</b>${t("eşleşmedi")}</div>
    </div>
    <div style="display:flex;align-items:center;gap:8px;margin:8px 0 4px">
      <span style="font-size:12px;color:#6b7785">${t("Atıf stili:")}</span>
      <button class="${_acStyle === 'num' ? 'primary' : ''}" style="padding:4px 11px;font-size:12px" onclick="acSetStyle('num')">[1]</button>
      <button class="${_acStyle === 'authoryear' ? 'primary' : ''}" style="padding:4px 11px;font-size:12px" onclick="acSetStyle('authoryear')">(Smith 2020)</button>
    </div>
    <div class="ac-text">${acRenderText(true)}</div>`;
  if (r.citations && r.citations.length) {
    html += `<b style="display:block;margin:12px 0 4px">${t("Kaynakları incele — kutucuğu kaldırınca atıf metinden çıkar")}</b>
      <div style="font-size:13px">` + r.citations.map((c, i) => {
      const rej = _acRejected.has(c.num), col = confColor(c.confidence);
      const entry = (r.entries[i] || c.title || "").replace(/^\d+\.\s*/, "");
      const alts = (c.alternatives || []).length
        ? `<div style="font-size:11px;color:#98a3b3;margin-top:3px">${t("Diğer adaylar:")} ${c.alternatives.map(a => esc((a.title || "").slice(0, 55))).join(" · ")}</div>` : "";
      return `<div style="display:flex;gap:9px;padding:8px 0;border-bottom:1px solid #eef2f7;${rej ? 'opacity:.5' : ''}">
        <input type="checkbox" ${rej ? '' : 'checked'} onchange="acToggle(${c.num})" style="margin-top:3px;accent-color:var(--brand)">
        <div style="flex:1">
          <div style="${rej ? 'text-decoration:line-through' : ''}">${rej ? '' : `<b>${map[c.num]}.</b> `}${esc(entry)}${refLinks(c)}</div>
          <div style="display:flex;align-items:center;gap:6px;margin-top:4px">
            <div style="height:5px;width:74px;background:#eef2f7;border-radius:4px;overflow:hidden"><div style="height:100%;width:${c.confidence}%;background:${col}"></div></div>
            <span style="font-size:11px;color:${col};font-weight:600">${t("güven")} %${c.confidence}</span>
          </div>${alts}
        </div></div>`;
    }).join("") + `</div>`;
  }
  if (r.unmatched.length) html += `<div class="ac-unmatched"><b>${t("Kaynak bulunamayan iddialar (uydurma atmamak için boş bırakıldı):")}</b>
    <ul>${r.unmatched.map(u => `<li>"${esc(u.sentence)}" — ${esc(u.reason)}</li>`).join("")}</ul></div>`;
  html += `<div style="margin-top:12px">
      <label style="font-size:12px;color:#6b7785;display:block;margin-bottom:4px">${t("Kopyalanabilir metin (seçip kopyala):")}</label>
      <textarea id="acPlain" readonly onclick="this.select()" style="width:100%;min-height:150px;font-size:13px;line-height:1.55;border:1px solid var(--line);border-radius:8px;padding:10px;box-sizing:border-box;resize:vertical">${esc(autociteToText())}</textarea>
    </div>`;
  html += `<div class="modal-actions" style="flex-wrap:wrap">
      <button onclick="closeModal()">${t("Kapat")}</button>
      <button onclick="saveAutoCite()">${t("📚 Kaynakları kütüphaneye ekle")}</button>
      <button onclick="exportAutoCite('docx')">${t("📄 Word indir")}</button>
      <button onclick="exportAutoCite('endnote')" title="EndNote'a import edilebilir (.xml)">📚 EndNote</button>
      <button onclick="exportAutoCite('ris')" title="EndNote/Zotero/Mendeley (.ris)">RIS</button>
      <button class="primary" onclick="copyAutoCiteText()">${t("📋 Metni kopyala")}</button>
    </div>`;
  $("#acBody").innerHTML = html;
}

// Kopyalanabilir metin — güncel stil + kabul edilen atıflara göre yeniden numaralı kaynakça
function autociteToText() {
  const r = _acResult, accepted = acAccepted();
  let txt = acRenderText(false).trim();
  if (accepted.length) {
    txt += "\n\n" + t("Kaynaklar") + "\n" + accepted.map((c, i) => {
      const entry = (r.entries[(r.citations || []).indexOf(c)] || c.title || "").replace(/^\d+\.\s*/, "");
      const url = c.doi ? "https://doi.org/" + c.doi : (c.pmid ? "https://pubmed.ncbi.nlm.nih.gov/" + c.pmid + "/" : "");
      const prefix = _acStyle === "authoryear" ? "• " : (i + 1) + ". ";
      return url ? `${prefix}${entry}  ${url}` : `${prefix}${entry}`;
    }).join("\n");
  }
  return txt;
}
function copyAutoCiteText() {
  const ta = $("#acPlain");
  if (!ta) return;
  ta.select();
  navigator.clipboard.writeText(ta.value).then(() => toast(t("Metin kopyalandı ✓")));
}

async function saveAutoCite() {
  const j = await api(`/api/autocite/save/${_acJob}`, { method: "POST", body: JSON.stringify({ collection: collForImport() }) });
  toast(importedMsg(j)); loadRefs(); loadCollections();
}
async function exportAutoCite(format) {
  const r = await fetch(`/api/autocite/export/${_acJob}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ format: format || "docx" }) });
  if (!r.ok) return toast(t("Hata")); downloadBlob(await r.blob(), r); toast(t("İndirildi ✓"));
}

// ---------------------------------------------------------- atıf denetleyici (Citation Audit)
var _auditJob = null, _auditTimer = null;
function openAudit() {
  showModal(`<h2>${t("🕵️ Atıf denetle")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Bir makalenin kaynakçasını ya da metindeki atıfları yapıştır. Refly her referansın <b>gerçekten var olup olmadığını</b> CrossRef ve PubMed'de doğrular — ChatGPT'nin uydurduğu sahte atıfları yakalar.")}</p>
    <div class="field"><textarea id="auditText" style="min-height:170px" placeholder="${t("Kaynakçayı buraya yapıştır (her satır bir referans)…")}"></textarea></div>
    <div style="display:flex;align-items:center;gap:10px">
      <span style="flex:1"></span>
      <button onclick="closeModal()">${t("Vazgeç")}</button>
      <button class="primary magic" onclick="startAudit()">${t("Referansları doğrula")}</button>
    </div>
    <div id="auditBody"></div>`, true);
}
async function startAudit() {
  const text = $("#auditText").value.trim();
  if (text.length < 30) return toast(t("Kaynakça yapıştır"));
  $("#auditBody").innerHTML = `<div class="progress"><div class="fill" id="auditFill"></div></div>
    <div class="ac-prog-label" id="auditLabel"><span class="spin"></span> ${t("Başlatılıyor…")}</div>`;
  try {
    const resp = await api("/api/audit/start", { method: "POST", body: JSON.stringify({ text }) });
    if (resp.error) throw new Error(resp.error);
    _auditJob = resp.job_id;
    _auditTimer = setInterval(pollAudit, 1500);
  } catch (e) { $("#auditBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}
async function pollAudit() {
  if (!_auditJob) return;
  const j = await api(`/api/audit/status/${_auditJob}`);
  if (j.state === "running") {
    const pct = j.total ? Math.round(j.done / j.total * 100) : 8;
    $("#auditFill").style.width = pct + "%";
    $("#auditLabel").innerHTML = `<span class="spin"></span> ${esc(t(j.stage || ""))} ${j.total ? `(${j.done}/${j.total})` : ""}`;
    return;
  }
  clearInterval(_auditTimer); _auditTimer = null;
  if (j.state === "error") { $("#auditBody").innerHTML = `<p style="color:#c0392b">${t("Hata")}: ${esc(j.error)}</p>`; return; }
  renderAuditResult(j.result);
}
function renderAuditResult(r) {
  const meta = { real: ["#1f9d57", "✓", t("Gerçek")], uncertain: ["#d98c00", "?", t("Belirsiz")],
                 fabricated: ["#c0392b", "✗", t("Bulunamadı")] };
  let html = `<h2>${t("🕵️ Atıf denetimi")}</h2>
    <div class="ac-stats">
      <span>✅ <b style="color:#1f9d57">${r.n_real}</b> ${t("gerçek")}</span>
      <span>⚠️ <b style="color:#d98c00">${r.n_uncertain}</b> ${t("belirsiz")}</span>
      <span>❌ <b style="color:#c0392b">${r.n_fabricated}</b> ${t("şüpheli")}</span>
      <span style="color:#6b7785;align-self:center">${t("Toplam {0}", r.n)}</span>
    </div>`;
  if (r.n_fabricated) html += `<div class="ac-unmatched" style="margin-top:0">${t("⚠ {0} referans CrossRef/PubMed'de bulunamadı — uydurma (ör. ChatGPT) olabilir, elle doğrula.", r.n_fabricated)}</div>`;
  html += r.references.map(x => {
    const [col, ic, lbl] = meta[x.status] || meta.uncertain;
    let m = "";
    if (x.match) m = `<div style="font-size:12px;color:#5a6675;margin-top:5px;padding-top:5px;border-top:1px dashed #e6e9f2">
      ${t("Eşleşen gerçek kaynak:")} <b>${esc(x.match.title)}</b> — ${esc(x.match.journal || "")} ${esc(x.match.year || "")}
      ${x.match.link ? `· <a href="${esc(x.match.link)}" target="_blank" rel="noopener" style="color:#2257c5">${t("aç")} ↗</a>` : ""}</div>`;
    return `<div style="border-left:3px solid ${col};background:#fbfcfe;border-radius:8px;padding:10px 12px;margin-bottom:8px">
      <div style="display:flex;gap:8px;align-items:baseline"><b style="color:${col};white-space:nowrap">${ic} ${lbl}</b>
        <span style="font-size:12px;color:#8a97a8">${esc(x.reason)}</span></div>
      <div style="font-size:13px;margin-top:4px;color:#1c2530">${esc(x.given.raw)}</div>${m}
    </div>`;
  }).join("");
  html += `<div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`;
  showModal(html, true);
}

// ------------------------------------------- AI derleme + kütüphaneye sor + dergi metrikleri
function refScope() {
  const ids = [...state.selected];
  return ids.length ? { ids } : { collection: state.collection };
}
function scopeLabel() {
  const n = state.selected.size;
  return n ? t("{0} seçili kaynak", n) : t("bu koleksiyondaki tüm kaynaklar");
}
function copyStr(s) { navigator.clipboard.writeText(s).then(() => toast(t("Kopyalandı ✓"))); }
var _synText = "";

function openSynthesize() {
  showModal(`<h2>${t("🧪 AI literatür derlemesi")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Claude, {0} üzerinden atıflı bir sentez paragrafı yazar. İstersen bir odak sorusu ekle.", scopeLabel())}</p>
    <div class="field"><input id="synQ" placeholder="${t("Odak sorusu (opsiyonel)")}"></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Vazgeç")}</button>
      <button class="primary magic" onclick="runSynthesize()">${t("Derle")}</button></div>
    <div id="synBody"></div>`, true);
}
async function runSynthesize() {
  $("#synBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Derleniyor…")}</div>`;
  try {
    const r = await api("/api/synthesize", { method: "POST", body: JSON.stringify({ ...refScope(), question: $("#synQ").value.trim() }) });
    if (r.error) throw new Error(r.error);
    _synText = r.synthesis || "";
    let html = `<div class="ac-text" style="margin-top:12px">${esc(_synText)}</div>`;
    if (r.sources && r.sources.length) html += `<div style="margin-top:10px;font-size:12px;color:#6b7785"><b>${t("Kullanılan kaynaklar:")}</b><br>` +
      r.sources.map(s => `[${s.n}] ${esc(s.title)} ${s.year ? "(" + esc(s.year) + ")" : ""}${refLinks(s)}`).join("<br>") + `</div>`;
    html += `<div class="modal-actions"><button onclick="copyStr(_synText)">${t("📋 Kopyala")}</button><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`;
    $("#synBody").innerHTML = html;
  } catch (e) { $("#synBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}

function openAskLibrary() {
  showModal(`<h2>${t("💬 Kütüphanene sor")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Claude, {0} özet/PDF metnine dayanarak sorunu ATIFLI yanıtlar — kütüphanende olmayanı uydurmaz.", scopeLabel())}</p>
    <div class="field"><input id="askQ" placeholder="${t("Sorunu yaz…")}" onkeydown="if(event.key==='Enter')runAsk()"></div>
    <div style="display:flex;gap:10px"><span style="flex:1"></span>
      <button onclick="closeModal()">${t("Vazgeç")}</button>
      <button class="primary magic" onclick="runAsk()">${t("Sor")}</button></div>
    <div id="askBody"></div>`, true);
}
async function runAsk() {
  const q = $("#askQ").value.trim();
  if (q.length < 4) return toast(t("Soru yaz"));
  $("#askBody").innerHTML = `<div class="ac-prog-label" style="margin-top:12px"><span class="spin"></span> ${t("Kütüphane taranıyor…")}</div>`;
  try {
    const r = await api("/api/library/ask", { method: "POST", body: JSON.stringify({ ...refScope(), question: q }) });
    if (r.error) throw new Error(r.error);
    let html = `<div class="ac-text" style="margin-top:12px">${esc(r.answer)}</div>`;
    if (r.sources && r.sources.length) html += `<div style="margin-top:12px"><b style="font-size:13px">${t("📌 Doğrula — her kaynağın destekleyen pasajı:")}</b>` +
      r.sources.map(s => `<div class="cand" style="display:block;margin-top:6px">
        <div class="cand-title">${esc(s.title)}${refLinks(s)}</div>
        ${s.quote ? `<div class="verify-quote">“${esc(s.quote)}”</div>` : ""}</div>`).join("") + `</div>`;
    else html += `<div style="margin-top:8px;font-size:12px;color:#8a97a8">${t("(Yanıtta kütüphane kaynağı kullanılmadı)")}</div>`;
    $("#askBody").innerHTML = html;
  } catch (e) { $("#askBody").innerHTML = `<p style="color:#c0392b">${esc(e.message)}</p>`; }
}

async function showMetrics(id) {
  toast(t("Metrikler alınıyor…"), 4000);
  try {
    const { metrics: m } = await api(`/api/refs/${id}/metrics`);
    if (!m) return toast(t("Bu dergi için metrik bulunamadı"));
    showModal(`<h2>${t("📊 Dergi metrikleri")}</h2>
      <div style="font-size:15px;font-weight:600">${esc(m.name)}</div>
      <div style="color:#6b7785;font-size:13px;margin-bottom:12px">${esc(m.publisher || "")}${m.issn ? " · ISSN " + esc(m.issn) : ""}</div>
      <div class="stat-grid" style="grid-template-columns:repeat(3,1fr)">
        <div class="stat-card"><div class="num">${m.impact ?? "–"}</div><div class="lbl">${t("Etki (2y ort. atıf)")}</div></div>
        <div class="stat-card"><div class="num">${m.h_index ?? "–"}</div><div class="lbl">h-index</div></div>
        <div class="stat-card"><div class="num" style="font-size:16px">${esc(m.tier || "–")}</div><div class="lbl">${t("Seviye")}</div></div>
      </div>
      <p style="font-size:11px;color:#8a97a8;margin-top:10px">${t("Kaynak: OpenAlex. 'Etki' 2 yıllık ortalama atıftır (JCR Impact Factor değil); seviye yaklaşıktır.")}</p>
      <div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`, true);
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------- ekip / paylaşımlı kütüphaneler
async function openSharing() {
  showModal(`<h2>${t("👥 Paylaşımlı kütüphaneler")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Koleksiyonlarını iş arkadaşlarınla paylaş (çok kullanıcılı sürümde). Kişi kendi Refly hesabıyla girince koleksiyonu görür.")}</p>
    <div id="shareBody"><div class="ac-prog-label"><span class="spin"></span></div></div>`, true);
  const [a, b] = await Promise.all([api("/api/collections"), api("/api/shared")]);
  const collections = a.collections || [], shared = b.shared || [];
  let html = `<h3 style="margin:8px 0 4px;font-size:14px">${t("Koleksiyonlarım")}</h3>`;
  html += collections.length ? collections.map(c => `<div style="border:1px solid #eef2f7;border-radius:10px;padding:10px;margin-bottom:8px">
      <b>${esc(c.name)}</b> <span style="color:#8a97a8;font-size:12px">(${c.n} ${t("kaynak")})</span>
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
        <input id="se${c.id}" placeholder="${t("e-posta")}" style="flex:1;min-width:140px">
        <select id="sr${c.id}"><option value="viewer">${t("Görüntüleyen")}</option><option value="editor">${t("Düzenleyen")}</option></select>
        <button class="primary" onclick="doShare(${c.id})">${t("Paylaş")}</button>
      </div><div id="sl${c.id}" style="margin-top:6px"></div></div>`).join("")
    : `<p style="color:#8a97a8;font-size:13px">${t("Henüz koleksiyon yok.")}</p>`;
  html += `<h3 style="margin:14px 0 4px;font-size:14px">${t("Bana paylaşılanlar")}</h3>`;
  html += shared.length ? shared.map(s => `<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid #eef2f7">
      <div style="flex:1;min-width:0"><b>${esc(s.name)}</b> <span style="font-size:12px;color:#8a97a8">· ${esc(s.owner)} · ${s.n} ${t("kaynak")} · ${s.role === "editor" ? t("düzenleyen") : t("görüntüleyen")}</span></div>
      <button onclick="viewShared(${s.collection_id})">${t("Aç")}</button></div>`).join("")
    : `<p style="color:#8a97a8;font-size:13px">${t("Sana paylaşılan koleksiyon yok.")}</p>`;
  $("#shareBody").innerHTML = html;
  collections.forEach(c => loadShares(c.id));
}
async function loadShares(cid) {
  const el = $("#sl" + cid);
  if (!el) return;
  const { shares } = await api(`/api/collections/${cid}/shares`);
  el.innerHTML = shares.length ? shares.map(s => `<span style="display:inline-flex;align-items:center;gap:4px;background:#eef2ff;color:#4f46e5;border-radius:14px;padding:2px 9px;margin:2px;font-size:12px">
      ${esc(s.email)} · ${s.role === "editor" ? t("düz.") : t("gör.")} <span onclick="revokeShare(${s.id},${cid})" style="cursor:pointer;font-weight:700">✕</span></span>`).join("")
    : `<span style="color:#98a3b3;font-size:12px">${t("Kimseyle paylaşılmadı")}</span>`;
}
async function doShare(cid) {
  const email = $("#se" + cid).value.trim();
  if (!email) return toast(t("E-posta gir"));
  const r = await api(`/api/collections/${cid}/share`, { method: "POST", body: JSON.stringify({ email, role: $("#sr" + cid).value }) });
  if (r.error) return toast(r.error);
  $("#se" + cid).value = ""; toast(t("Paylaşıldı ✓")); loadShares(cid);
}
async function revokeShare(sid, cid) { await api(`/api/shares/${sid}`, { method: "DELETE" }); loadShares(cid); }
async function viewShared(cid) {
  const { refs, role } = await api(`/api/shared/${cid}/refs`);
  showModal(`<h2>👥 ${t("Paylaşılan koleksiyon")}</h2>
    <p style="color:#8a97a8;font-size:12px">${role === "editor" ? t("Düzenleyen erişimi") : t("Görüntüleyen erişimi")} · ${refs.length} ${t("kaynak")}</p>
    <div style="font-size:13px;max-height:50vh;overflow:auto">${refs.map(r => `<div style="padding:7px 0;border-bottom:1px solid #eef2f7">
      <b>${esc(r.title)}</b><div style="font-size:12px;color:#6b7785">${esc((r.authors || []).slice(0, 3).join(", "))} · ${esc(r.iso || r.journal || "")} · ${esc(r.year || "")}${refLinks(r)}</div></div>`).join("")}</div>
    <div class="modal-actions"><button onclick="openSharing()">${t("← Paylaşımlar")}</button><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`, true);
}

// ---------------------------------------------------------- konu alarmları
async function openAlerts() {
  showModal(`<h2>${t("🔔 Konu alarmları")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Bir PubMed araması kaydet; yeni makale çıkınca öğren. E-posta girersen (SMTP ayarlıysa) özet gönderilir.")}</p>
    <div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap">
      <input id="alQuery" placeholder="${t("PubMed araması, ör. lumbar disc herniation")}" style="flex:2;min-width:180px">
      <input id="alEmail" placeholder="${t("e-posta (opsiyonel)")}" style="flex:1;min-width:120px">
      <button class="primary" onclick="addAlert()">${t("Ekle")}</button>
    </div>
    <div id="alList" style="margin-top:8px"></div>`, true);
  renderAlerts();
}
async function renderAlerts() {
  const box = $("#alList");
  box.innerHTML = `<div class="ac-prog-label"><span class="spin"></span></div>`;
  const { alerts } = await api("/api/alerts");
  if (!alerts.length) { box.innerHTML = `<p style="color:#8a97a8;font-size:13px">${t("Henüz alarm yok.")}</p>`; return; }
  box.innerHTML = alerts.map(a => `<div style="display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid #eef2f7">
      <div style="flex:1;min-width:0"><b>${esc(a.query)}</b>
        <div style="font-size:11px;color:#8a97a8">${a.email ? "✉ " + esc(a.email) + " · " : ""}${a.last_checked ? t("son: {0}", esc(a.last_checked)) : t("henüz kontrol edilmedi")}</div></div>
      <button onclick="checkAlert(${a.id})" title="${t("Şimdi kontrol et")}">🔄</button>
      <button onclick="deleteAlert(${a.id})" title="${t("Sil")}">✕</button>
    </div>`).join("");
}
async function addAlert() {
  const query = $("#alQuery").value.trim();
  if (query.length < 3) return toast(t("Arama yaz"));
  await api("/api/alerts", { method: "POST", body: JSON.stringify({ query, email: $("#alEmail").value.trim() }) });
  $("#alQuery").value = ""; $("#alEmail").value = "";
  toast(t("Alarm eklendi ✓ (temel kuruldu)")); renderAlerts();
}
async function checkAlert(id) {
  toast(t("PubMed kontrol ediliyor…"), 6000);
  const r = await api(`/api/alerts/${id}/check`, { method: "POST", body: "{}" });
  if (r.first_run) toast(t("Temel kuruldu — sonraki kontrolde yeniler bildirilecek"));
  else if (!r.n_new) toast(t("Yeni makale yok"));
  else showAlertResults(r.new);
  renderAlerts();
}
function showAlertResults(recs) {
  showModal(`<h2>${t("🆕 {0} yeni makale", recs.length)}</h2>
    <div style="font-size:13px">${recs.map(r => `<div style="padding:8px 0;border-bottom:1px solid #eef2f7">
      <b>${esc(r.title)}</b><div style="font-size:12px;color:#6b7785">${esc((r.authors || []).slice(0, 3).join(", "))} · ${esc(r.iso || r.journal || "")} · ${esc(r.year || "")}${refLinks(r)}</div></div>`).join("")}</div>
    <div class="modal-actions"><button onclick="openAlerts()">${t("← Alarmlar")}</button><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`, true);
}
async function deleteAlert(id) { await api(`/api/alerts/${id}`, { method: "DELETE" }); renderAlerts(); }

// ---------------------------------------------------------- geri çekilme kontrolü
async function checkIntegrity() {
  toast(t("PubMed taranıyor…"), 6000);
  try {
    const j = await api("/api/integrity/check", { method: "POST", body: JSON.stringify({ collection: state.collection }) });
    if (!j.flagged.length) toast(t("{0} kaynak tarandı — sorun yok 🎉", j.checked));
    else toast(t("⚠ {0} sorunlu kaynak işaretlendi ({1} tarandı)", j.flagged.length, j.checked));
    loadRefs();
  } catch (e) { toast(e.message); }
}

// ---------------------------------------------------------- panel / istatistik
async function openStats() {
  const s = await api("/api/stats");
  const maxJ = Math.max(1, ...s.by_journal.map(x => x.n));
  const maxY = Math.max(1, ...s.by_year.map(x => x.n));
  showModal(`<h2>${t("📊 Kütüphane paneli")}</h2>
    <div class="stat-grid">
      <div class="stat-card"><div class="num">${s.total}</div><div class="lbl">${t("Kaynak")}</div></div>
      <div class="stat-card"><div class="num">${s.with_doi}</div><div class="lbl">${t("DOI'li")}</div></div>
      <div class="stat-card"><div class="num">${s.starred}</div><div class="lbl">${t("Yıldızlı")}</div></div>
      <div class="stat-card"><div class="num" style="color:${s.flagged ? '#c0392b' : 'inherit'}">${s.flagged}</div><div class="lbl">${t("İşaretli")}</div></div>
    </div>
    <b>${t("En çok dergi")}</b>
    ${s.by_journal.map(x => `<div class="bar-row"><span class="k">${esc(x.journal)}</span><span class="bar" style="width:${x.n / maxJ * 240}px"></span> ${x.n}</div>`).join("") || "<p style='color:#9aa6b2'>—</p>"}
    <b style="display:block;margin-top:14px">${t("Yıllara göre")}</b>
    ${s.by_year.map(x => `<div class="bar-row"><span class="k">${esc(x.year)}</span><span class="bar" style="width:${x.n / maxY * 240}px"></span> ${x.n}</div>`).join("") || "<p style='color:#9aa6b2'>—</p>"}
    <div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Kapat")}</button></div>`);
}

// ---------------------------------------------------------- yedekleme
async function openBackup() {
  const { snapshots } = await api("/api/backups");
  showModal(`<h2>${t("💾 Yedekleme")}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Kütüphane + PDF ekleri tek zip'te. Refly her birkaç saatte bir otomatik yedek alır.")}</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
      <button class="primary" onclick="downloadBackup()">${t("⬇ Yedeği indir")}</button>
      <button onclick="snapshotNow()">${t("📸 Şimdi yedek al")}</button>
      <label class="button" style="border:1px solid var(--line);border-radius:7px;padding:7px 12px;cursor:pointer">
        ${t("⬆ Geri yükle")}<input type="file" id="restoreFile" accept=".zip" style="display:none" onchange="restoreBackup()"></label>
    </div>
    <b style="font-size:13px">${t("Otomatik yedekler")}</b>
    <div style="max-height:200px;overflow:auto;margin-top:6px;font-size:13px">
      ${snapshots.length ? snapshots.map(s => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line)">
        <span>${esc(s.name)}</span><span style="color:#9aa6b2">${esc(s.when)} · ${s.size_kb} KB</span></div>`).join("")
      : `<p style='color:#9aa6b2'>${t("Henüz otomatik yedek yok.")}</p>`}
    </div>
    <div class="modal-actions"><button onclick="closeModal()">${t("Kapat")}</button></div>`);
}
function downloadBackup() { window.location = "/api/backup"; toast(t("Yedek indiriliyor ✓")); }
async function snapshotNow() {
  const j = await api("/api/backup/now", { method: "POST" });
  toast(t("Yedek alındı: {0} ✓", j.name)); openBackup();
}
async function restoreBackup() {
  const f = $("#restoreFile").files[0];
  if (!f) return;
  if (!confirm(t("DİKKAT: Mevcut kütüphanenin üzerine yazılacak (önce otomatik güvenlik yedeği alınır). Devam?"))) return;
  const fd = new FormData(); fd.append("file", f);
  const r = await fetch("/api/restore", { method: "POST", body: fd });
  const j = await r.json();
  if (!r.ok) return toast(j.error);
  toast(t("Geri yüklendi ({0} PDF) ✓", j.restored_pdf)); closeModal(); loadRefs(); loadCollections();
}

// ---------------------------------------------------------- kopyalar (dedup)
async function openDuplicates() {
  const { groups } = await api(`/api/duplicates?collection=${state.collection}`);
  if (!groups.length) { showModal(`<h2>${t("Kopya yok 🎉")}</h2><p>${t("Bu görünümde yinelenen kayıt bulunamadı.")}</p>
    <div class="modal-actions"><button class="primary" onclick="closeModal()">${t("Tamam")}</button></div>`); return; }
  let html = `<h2>${t("{0} kopya grubu bulundu", groups.length)}</h2>
    <p style="color:#6b7785;font-size:13px">${t("Her grupta tutulacak kaydı seç; diğerleri silinecek (geri alınabilir).")}</p>`;
  groups.forEach((g, gi) => {
    html += `<div class="dupgroup">` + g.map((r, ri) => `
      <label class="opt"><input type="radio" name="g${gi}" value="${r.id}" ${ri === 0 ? "checked" : ""}>
        <span><b>${esc(r.title)}</b><br><span class="cand-meta">${esc(r.journal)} · ${esc(r.year)} ${r.doi ? "· DOI" : ""}</span></span>
      </label>`).join("") + `</div>`;
  });
  html += `<div class="modal-actions"><button onclick="closeModal()">${t("Vazgeç")}</button>
    <button class="primary" onclick='mergeDupes(${JSON.stringify(groups.map(g => g.map(r => r.id)))})'>${t("Kopyaları temizle")}</button></div>`;
  showModal(html);
}
async function mergeDupes(groups) {
  let dropped = 0;
  for (let gi = 0; gi < groups.length; gi++) {
    const keep = +document.querySelector(`input[name="g${gi}"]:checked`).value;
    const drop = groups[gi].filter(id => id !== keep);
    if (drop.length) { await api("/api/duplicates/merge", { method: "POST", body: JSON.stringify({ keep_id: keep, drop_ids: drop }) }); dropped += drop.length; }
  }
  closeModal(); toast(t("{0} kopya temizlendi ✓", dropped)); loadRefs(); loadCollections();
}

// ---------------------------------------------------------- e-posta doğrulama bandı
async function checkAccount() {
  let me; try { me = await api("/api/me"); } catch { return; }
  if (!me.verify_required || me.verified) return;
  if (document.getElementById("verifyBanner")) return;
  const bar = document.createElement("div");
  bar.id = "verifyBanner";
  bar.style.cssText = "background:#fff7ed;border-bottom:1px solid #fed7aa;color:#9a3412;" +
    "padding:9px 16px;font-size:13.5px;display:flex;align-items:center;gap:12px;justify-content:center;flex-wrap:wrap";
  bar.innerHTML = `<span>${t("✉️ E-postanı doğrula — bağlantıyı {0} adresine gönderdik. Otomatik referanslama doğruladıktan sonra açılır.", "<b>" + esc(me.email || "") + "</b>")}</span>
    <button id="resendBtn" style="background:#9a3412;color:#fff;border:0;border-radius:7px;padding:6px 12px;font-weight:600;cursor:pointer">${t("Tekrar gönder")}</button>`;
  document.body.prepend(bar);
  $("#resendBtn").onclick = resendVerification;
}
async function resendVerification() {
  const b = $("#resendBtn");
  if (b) { b.disabled = true; b.textContent = t("Gönderiliyor…"); }
  try {
    const r = await api("/resend-verification", { method: "POST" });
    toast(r.already_verified ? t("Zaten doğrulanmış ✓") : t("Doğrulama e-postası gönderildi ✓"));
    if (r.already_verified) { const bar = $("#verifyBanner"); if (bar) bar.remove(); }
  } catch (e) { toast(e.message); }
  if (b) { b.disabled = false; b.textContent = t("Tekrar gönder"); }
}

// ---------------------------------------------------------- tema (karanlık mod #7)
function applyTheme(mode) {
  const dark = mode === "dark";
  document.body.classList.toggle("dark", dark);
  try { localStorage.setItem("refly_theme", mode); } catch (e) { }
  const b = $("#themeBtn"); if (b) b.textContent = dark ? "☀️" : "🌙";
}
function toggleTheme() { applyTheme(document.body.classList.contains("dark") ? "light" : "dark"); }
function _savedTheme() { try { return localStorage.getItem("refly_theme"); } catch (e) { return null; } }

// ---------------------------------------------------------- başlat
applyStatic();
applyTheme(_savedTheme() || "light");
const _ls = $("#langSel"); if (_ls) _ls.value = reflyLang();
loadCollections(); loadRefs(); loadStyles(); checkAccount();
