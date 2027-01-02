/* A2: 馬柱ページ本体 描画・操作ロジック（C4承認済み即実装10項目＋ROOT解説列維持） */
(function () {
  "use strict";

  const D = (window.K18_DATA && typeof window.K18_DATA === "object") ? window.K18_DATA : {};

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function resolveTargetRaceId() {
    const params = new URLSearchParams(window.location.search);
    const qid = params.get("race_id");
    if (qid) return qid;
    // 指定なし時は注目3R先頭、または racesPage 先頭レース
    if (Array.isArray(D.featured) && D.featured.length && D.featured[0].raceId) {
      return D.featured[0].raceId;
    }
    const venues = (D.racesPage && Array.isArray(D.racesPage.venues)) ? D.racesPage.venues : [];
    for (const v of venues) {
      if (v.races && v.races.length && v.races[0].raceId) return v.races[0].raceId;
    }
    return "";
  }

  function markClass(m) {
    if (m === "◎") return "m-honmei";
    if (m === "○") return "m-taiko";
    if (m === "▲") return "m-tanana";
    if (m === "△") return "m-renka";
    return "m-none";
  }

  function paceLabel(p) {
    if (p === "high") return "ハイペース想定（差し有利）";
    if (p === "slow") return "スロー想定（逃げ・先行有利）";
    if (p === "middle") return "ミドルペース想定";
    return "標準ペース想定";
  }

  function renderRaceDetail(detail) {
    const headEl = document.getElementById("umaHeader");
    const wrapEl = document.getElementById("umaTableWrap");
    const resEl = document.getElementById("umaResultCard");
    if (!detail || !Array.isArray(detail.runners)) {
      headEl.innerHTML = `<p class="muted">対象レースの馬柱データが見つかりませんでした。</p>`;
      wrapEl.innerHTML = "";
      return;
    }

    const m = detail.meta || {};
    const pd = detail.paceDiagram || {};
    document.title = `${m.venue || ""}${m.no || ""} ${m.name || ""}｜馬柱｜競馬AIラボ K18`;

    const renderNums = arr => (Array.isArray(arr) && arr.length)
      ? arr.map(n => `<span class="pnum">${esc(n)}</span>`).join("")
      : `<span class="muted" style="font-size:11px">—</span>`;

    headEl.innerHTML = `
      <span class="tag red">${esc(m.venue || "—")}${esc(m.no || "")}</span>
      <span class="tag gray">${esc(m.postTime || "—")}発走</span>
      <h2 style="margin-top:8px;border:none;padding:0">${esc(m.name || "—")}</h2>
      <div class="uma-head-meta">
        <span>${esc(m.course || "—")}</span>
        <span>天候: ${esc(m.weather || "—")}</span>
        <span>馬場: ${esc(m.going || "—")}</span>
        <span>バイアス: ${esc(m.biasLabel || "集計中")}</span>
      </div>
      <div class="pace-box">
        <div class="pace-title">
          <span>展開予想図（近走通過順より）</span>
          <span class="tag">${esc(paceLabel(m.paceForecast))}</span>
        </div>
        <div class="pace-grid">
          <div class="pace-col"><small>逃げ</small><div class="pace-nums">${renderNums(pd.nige)}</div></div>
          <div class="pace-col"><small>先行</small><div class="pace-nums">${renderNums(pd.senko)}</div></div>
          <div class="pace-col"><small>差し</small><div class="pace-nums">${renderNums(pd.sashi)}</div></div>
          <div class="pace-col"><small>追込</small><div class="pace-nums">${renderNums(pd.oikomi)}</div></div>
        </div>
      </div>
    `;

    const experts = Array.isArray(detail.experts) ? detail.experts : [];
    const totalCols = 1 + experts.length;

    const headCols = experts.map(e => {
      const isRoot = e.id === "root" || e.roleType === "commentary_only";
      return `
        <th class="exp-col exp-th">
          <div class="exp-head">
            <img src="${esc(e.avatar || "assets/experts/expert_core.webp")}" alt="${esc(e.name)}">
            <span>${esc(e.name)}</span>
            ${isRoot ? `<span class="sub-pill">解説</span>` : ""}
          </div>
        </th>
      `;
    }).join("");

    let prevWaku = null;
    const rowsHtml = detail.runners.map((r, idx) => {
      const isSameWaku = (prevWaku === r.waku);
      prevWaku = r.waku;
      const wCls = `w${Math.min(8, Math.max(1, Number(r.waku || 1)))}`;
      const oddsHtml = r.odds != null
        ? `<span class="odds-txt">${Number(r.odds).toFixed(1)}倍${r.popRank ? ` (${r.popRank}人気)` : ""}</span>`
        : (r.aiPredictedOdds != null
            ? `<span class="odds-txt"><span class="ai-est">AI予想</span>${Number(r.aiPredictedOdds).toFixed(1)}倍</span>`
            : `<span class="odds-txt">—</span>`);

      const markCells = experts.map(e => {
        const isRoot = e.id === "root" || e.roleType === "commentary_only";
        if (isRoot) {
          return `<td class="exp-col mark-cell m-none" title="解説担当">解説</td>`;
        }
        const mk = (r.marks && r.marks[e.id]) ? r.marks[e.id] : "";
        return `<td class="exp-col mark-cell ${markClass(mk)}">${mk ? esc(mk) : "—"}</td>`;
      }).join("");

      const ped = r.pedigree || {};
      const pedStr = (ped.sire || ped.bms) ? `父${ped.sire || "—"} × 母父${ped.bms || "—"}` : "—";
      const whStr = (Array.isArray(r.weightHistory) && r.weightHistory.length) ? r.weightHistory.map(w => `${w}kg`).join(" → ") : "—";
      const pastsHtml = (Array.isArray(r.pasts) && r.pasts.length)
        ? r.pasts.map((p, pi) => {
            const rk = String(p.rank || "—");
            const rCls = rk === "1" ? "r1" : (rk === "2" || rk === "3" ? "r23" : "");
            const diffStr = p.diff != null ? `着差 ${p.diff}` : "";
            const l3Str = p.last3f != null ? `上り ${p.last3f}` : "";
            const wtStr = p.weight != null ? `馬体重 ${p.weight}kg` : "";
            return `
              <div class="past-item">
                <div class="past-top">
                  <span class="past-rank ${rCls}">${esc(rk)}着</span>
                  <span>${pi + 1}走前 ${esc(p.date)} ${esc(p.track)} ${esc(p.dist)}</span>
                </div>
                <div class="past-sub">通過: ${esc(p.passing)} ${diffStr ? `／ ${esc(diffStr)}` : ""} ${l3Str ? `／ ${esc(l3Str)}` : ""} ${wtStr ? `／ ${esc(wtStr)}` : ""}</div>
              </div>
            `;
          }).join("")
        : `<p class="muted">前走データなし</p>`;

      return `
        <tr>
          <td class="sticky-col">
            <div class="horse-cell" data-toggle-detail="det_${idx}" role="button" tabindex="0">
              <div class="waku-bar ${wCls} ${isSameWaku ? "cont" : ""}">${isSameWaku ? "〃" : esc(r.waku)}</div>
              <div class="h-main">
                <div class="h-top">
                  <span class="h-num">${esc(r.num)}</span>
                  <span class="h-name">${esc(r.name)}</span>
                  <span class="h-tap-hint">▾</span>
                </div>
                <div class="h-ai-row">
                  <span class="ai-idx"><small>AI</small>${r.aiIndex != null ? Number(r.aiIndex).toFixed(1) : "—"}</span>
                  ${oddsHtml}
                </div>
                <div class="h-jockey">${esc(r.jockey)} (${esc(r.kinryo)})${r.jockeyTrackTop3Pct != null ? `・場複${r.jockeyTrackTop3Pct}%` : ""}</div>
              </div>
            </div>
          </td>
          ${markCells}
        </tr>
        <tr class="detail-row" id="det_${idx}">
          <td colspan="${totalCols}" style="padding:0">
            <div class="detail-box">
              <div class="detail-meta">
                <span><b>騎手</b>: ${esc(r.jockey)}${r.jockeyTop3Pct != null ? `（通算複勝${r.jockeyTop3Pct}% / 当場${r.jockeyTrackTop3Pct ?? "—"}%）` : ""}</span>
                <span><b>調教師</b>: ${esc(r.trainer)}${r.trainerTop3Pct != null ? `（複勝${r.trainerTop3Pct}%）` : ""}</span>
                <span><b>当日馬体重</b>: ${esc(r.horseWeight || "—")}</span>
                <span><b>馬体重推移</b>: ${esc(whStr)}</span>
                <span><b>血統</b>: ${esc(pedStr)}</span>
              </div>
              <div class="past-list">${pastsHtml}</div>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    wrapEl.innerHTML = `
      <table class="uma-table" id="umaTable">
        <thead>
          <tr>
            <th class="sticky-col">枠 / 馬名・AI指数・オッズ</th>
            ${headCols}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    // 馬名タップで縦アコーディオン展開
    wrapEl.querySelectorAll("[data-toggle-detail]").forEach(btn => {
      const toggle = () => {
        const id = btn.getAttribute("data-toggle-detail");
        const row = document.getElementById(id);
        if (row) row.classList.toggle("open");
      };
      btn.addEventListener("click", toggle);
      btn.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); } });
    });

    // 確定結果・払戻金カード
    if (detail.result) {
      const res = detail.result;
      const top3 = Array.isArray(res.top3) ? res.top3.join(" - ") : "—";
      resEl.style.display = "block";
      resEl.innerHTML = `
        <h2>確定レース結果</h2>
        <p><b>着順（1〜3着）</b>: ${esc(top3)}</p>
        <p class="muted">投資 ¥${Number(res.invest || 0).toLocaleString()} ／ 払戻 ¥${Number(res.return || 0).toLocaleString()}</p>
      `;
    } else {
      resEl.style.display = "none";
    }
  }

  // 印の表示/非表示トグル
  const btnToggle = document.getElementById("btnToggleMarks");
  if (btnToggle) {
    btnToggle.addEventListener("click", () => {
      const wrap = document.getElementById("umaTableWrap");
      if (!wrap) return;
      const hidden = wrap.classList.toggle("marks-hidden");
      btnToggle.classList.toggle("off", hidden);
      btnToggle.textContent = hidden ? "印を表示する" : "印を隠す";
    });
  }

  // 対象レースJSを動的ロード
  const raceId = resolveTargetRaceId();
  if (!raceId) {
    document.getElementById("umaHeader").innerHTML = `<p class="muted">表示対象のレースがありません。</p>`;
    return;
  }
  const sc = document.createElement("script");
  sc.src = `u_data/${encodeURIComponent(raceId)}.js`;
  sc.onload = () => renderRaceDetail(window.K18_RACE_DETAIL);
  sc.onerror = () => {
    document.getElementById("umaHeader").innerHTML = `<p class="muted">馬柱データ（${esc(raceId)}）を読み込めませんでした。</p>`;
  };
  document.body.appendChild(sc);
})();
