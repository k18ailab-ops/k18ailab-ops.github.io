/* K18 AI Lab リニューアルHP 共通表示ロジック（C1: window.K18_DATA 実データ接続・フォールバック対応） */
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

  function formatUpdatedAt(iso) {
    if (typeof iso !== "string" || !iso) return { text: "更新日時: —", stale: false };
    const ts = Date.parse(iso);
    if (Number.isNaN(ts)) return { text: "更新日時: —", stale: false };
    const dt = new Date(ts);
    const pad = n => String(n).padStart(2, "0");
    const label = `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()} ${pad(dt.getHours())}:${pad(dt.getMinutes())} 更新`;
    const ageHours = (Date.now() - ts) / 3600000;
    return { text: label, stale: ageHours >= 24 };
  }

  function formatCountdown(postTimeIso, fallbackMins) {
    if (typeof postTimeIso === "string" && postTimeIso) {
      const ts = Date.parse(postTimeIso);
      if (!Number.isNaN(ts)) {
        const diffMin = Math.ceil((ts - Date.now()) / 60000);
        if (diffMin <= 0) return "発走済";
        if (diffMin >= 60) {
          const h = Math.floor(diffMin / 60);
          const m = diffMin % 60;
          return `発走まで あと${h}時間${m}分`;
        }
        return `発走まで あと${diffMin}分`;
      }
    }
    if (typeof fallbackMins === "number" && Number.isFinite(fallbackMins)) {
      return fallbackMins <= 0 ? "発走済" : `発走まで あと${fallbackMins}分`;
    }
    return "発走時刻確認中";
  }

  // 0. 更新日時・鮮度表示
  const upd = formatUpdatedAt(D.updatedAt);
  document.querySelectorAll("[data-updated-at]").forEach(el => {
    el.textContent = upd.stale ? `${upd.text}（最新データ確認中）` : upd.text;
    if (upd.stale) el.style.color = "#d92323";
  });

  // 1. お知らせ（最大5件）
  document.querySelectorAll("[data-notices]").forEach(el => {
    const list = Array.isArray(D.notices) ? D.notices.slice(0, 5) : [];
    if (!list.length) {
      el.innerHTML = `<div class="muted">現在お知らせはありません</div>`;
      return;
    }
    el.innerHTML = list.map(n => {
      const time = esc(n && n.time ? n.time : "—");
      const tag = esc(n && n.tag ? n.tag : "お知らせ");
      const cls = esc(n && n.cls ? n.cls : "");
      const text = esc(n && n.text ? n.text : "");
      if (!text) return "";
      return `<div><time>${time}</time><span class="tag ${cls}">${tag}</span><span>${text}</span></div>`;
    }).join("") || `<div class="muted">現在お知らせはありません</div>`;
  });

  // 2. 次のレース（postTime ISO8601 を正とし、発走済みなら racesPage から自動で次レースへ繰り上げ）
  function resolveActiveNextRace() {
    const nowMs = Date.now();
    const candidates = [];
    const venues = (D.racesPage && Array.isArray(D.racesPage.venues)) ? D.racesPage.venues : [];
    for (const v of venues) {
      for (const r of (v.races || [])) {
        if (!r || !r.postTime || r.status === "中止" || r.status === "確定" || r.status === "的中") continue;
        const ts = Date.parse(r.postTime);
        if (!Number.isNaN(ts) && ts > nowMs) {
          candidates.push({
            ts,
            venue: v.name || "—",
            no: r.no || "",
            name: r.name || "—",
            postTime: r.postTime,
            pick: r.pick || "判定待ち",
          });
        }
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.ts - b.ts);
      return candidates[0];
    }
    const nr = D.nextRace && typeof D.nextRace === "object" ? D.nextRace : null;
    if (nr && nr.postTime) {
      const ts = Date.parse(nr.postTime);
      if (!Number.isNaN(ts) && ts <= nowMs) return null;
    }
    return nr;
  }

  function renderNextRace() {
    document.querySelectorAll("[data-next-race]").forEach(el => {
      const nr = resolveActiveNextRace();
      if (!nr) {
        el.innerHTML = `
          <span class="tag gray">次のレース</span>
          <p class="big">本日の開催は終了しました</p>
          <p class="muted">次回開催の出馬表が公開され次第、自動更新されます。</p>
          <a class="cta" href="races.html">レース一覧を見る</a>
        `;
        return;
      }
      const cd = formatCountdown(nr.postTime, nr.mins);
      el.innerHTML = `
        <span class="tag red">次のレース</span>
        <p class="big">${esc(nr.venue || "—")}${esc(nr.no || "")} ${esc(nr.name || "—")}</p>
        <p><b style="color:#d92323">${esc(cd)}</b>　<span style="color:#d92323">${esc(nr.pick || "判定待ち")}</span></p>
        <a class="cta" href="races.html">レース一覧・馬柱を見る</a>
      `;
    });
  }
  renderNextRace();
  setInterval(renderNextRace, 30000);

  // 2.5 トップのキャラ一言（注目レース連動・透明背景キャラをランダム1人表示）
  const guideExperts = Array.isArray(D.experts) && D.experts.length ? D.experts : [];
  const chosenGuide = guideExperts.length ? guideExperts[Math.floor(Math.random() * guideExperts.length)] : null;
  document.querySelectorAll("[data-guide-face]").forEach(el => {
    if (chosenGuide && chosenGuide.avatar) {
      el.innerHTML = `<img src="${esc(chosenGuide.avatar)}" alt="${esc(chosenGuide.name)}" loading="lazy">`;
    } else {
      el.innerHTML = `<img src="assets/experts/expert_core.webp" alt="CORE" loading="lazy">`;
    }
  });
  document.querySelectorAll("[data-guide-bubble]").forEach(el => {
    const feat = Array.isArray(D.featured) && D.featured.length ? D.featured[0] : null;
    const who = chosenGuide ? `${chosenGuide.name}：` : "";
    if (feat) {
      el.textContent = `${who}今日の注目は${feat.venue || ""}${feat.no || ""}（${feat.name || ""}）だよ。印は無料、理由はメンバーで読めるよ。`;
    } else {
      el.textContent = `${who}朝の印 → 発走15分前の判定 → 夜の答え合わせ。不的中も見送りも全部公開しているよ。`;
    }
  });

  // 3. トップ＆成績 stats
  const st = D.stats && typeof D.stats === "object" ? D.stats : {};
  document.querySelectorAll("[data-stat-week]").forEach(el => { el.textContent = st.week || "—%"; });
  document.querySelectorAll("[data-stat-total]").forEach(el => { el.textContent = st.total || "—%"; });
  document.querySelectorAll("[data-stat-season2027]").forEach(el => { el.textContent = st.season2027 || "—%"; });
  document.querySelectorAll("[data-stat-skip]").forEach(el => { el.textContent = st.skip || "—R"; });

  // 4. 注目3R
  document.querySelectorAll("[data-featured]").forEach(el => {
    const list = Array.isArray(D.featured) ? D.featured : [];
    if (!list.length) {
      el.innerHTML = `<p class="muted">本日の注目3Rは準備中です。</p>`;
      return;
    }
    el.innerHTML = list.map(r => {
      const href = r.raceId ? `umabashira.html?race_id=${encodeURIComponent(r.raceId)}` : "races.html";
      return `
      <a class="race" href="${href}" style="display:block;color:inherit">
        <b>${esc(r.venue || "—")}${esc(r.no || "")}</b>
        <span class="tag ${r.status === "参戦" || r.status === "的中" ? "red" : "gray"}">${esc(r.status || "確認中")}</span>
        <div class="muted">${esc(r.name || "—")}・発走 ${esc(r.time || "—")}　<span style="color:#d92323">${esc(r.pick || "—")}</span></div>
      </a>
    `;
    }).join("");
  });

  // 5. 専門家一覧
  document.querySelectorAll("[data-experts]").forEach(el => {
    const list = Array.isArray(D.experts) ? D.experts : [];
    if (!list.length) {
      el.innerHTML = `<p class="muted">専門家情報を準備中です。</p>`;
      return;
    }
    el.innerHTML = list.map(e => `
      <div class="expert">
        <div class="face">${e.avatar ? `<img src="${esc(e.avatar)}" alt="${esc(e.name || "")}" loading="lazy">` : `<span style="background:${esc(e.color || "#334155")};width:100%;height:100%;display:flex;align-items:center;justify-content:center;border-radius:50%">${esc(e.name || "—")}</span>`}</div>
        <div><b>${esc(e.name || "—")}</b> ${e.isNew ? '<span class="tag red">NEW</span>' : ""}${e.roleType === "commentary_only" ? ' <span class="tag gray">解説担当</span>' : ""}
        <div class="muted">${esc(e.role || "")}</div></div>
      </div>
    `).join("");
  });

  // 6. 開催カレンダー（実際の今日JSTを含む月を初期表示・今日ハイライト・月送り＆今日に戻る対応）
  document.querySelectorAll("[data-calendar]").forEach(el => {
    const cal = D.calendar && typeof D.calendar === "object" ? D.calendar : null;
    if (!cal) {
      el.innerHTML = `<p class="muted">開催カレンダーデータを準備中です。</p>`;
      return;
    }
    const nowJst = new Date(Date.now() + (9 * 60 + new Date().getTimezoneOffset()) * 60000);
    const todayY = nowJst.getFullYear();
    const todayM = nowJst.getMonth() + 1;
    const todayD = nowJst.getDate();

    const monthsMap = {};
    if (cal.year && cal.month) {
      monthsMap[`${cal.year}-${String(cal.month).padStart(2, "0")}`] = cal.days || {};
    }
    if (cal.months && typeof cal.months === "object") {
      Object.entries(cal.months).forEach(([k, v]) => {
        if (v && typeof v === "object") monthsMap[k] = v.days || {};
      });
    }

    let viewY = todayY;
    let viewM = todayM;
    const detail = document.querySelector("[data-calendar-detail]");

    function renderCalDetail(y, m, d, daysObj) {
      if (!detail) return;
      const info = daysObj[d] || daysObj[String(d)] || {};
      const parts = [];
      if ((info.central || []).length) parts.push(`<b>中央</b> ${esc(info.central.join("・"))}`);
      if ((info.local || []).length) parts.push(`<b>地方</b> ${esc(info.local.join("・"))}`);
      if ((info.graded || []).length) parts.push(`<span class="star">★</span> <b>重賞</b> ${esc(info.graded.join("／"))}`);
      const isT = (y === todayY && m === todayM && d === todayD);
      detail.innerHTML = `<b>${m}月${d}日${isT ? "（今日）" : ""}</b>　` + (parts.length ? parts.join("<br>") : "開催データなし");
    }

    function renderCal() {
      const ymKey = `${viewY}-${String(viewM).padStart(2, "0")}`;
      const days = monthsMap[ymKey] || {};
      const first = new Date(viewY, viewM - 1, 1);
      const lastDay = new Date(viewY, viewM, 0).getDate();
      const isCurrentMonth = (viewY === todayY && viewM === todayM);

      let h = `
        <div class="cal-bar">
          <button type="button" class="cal-nav-btn" data-cal-shift="-1" aria-label="前月">◀</button>
          <div class="cal-month">${viewY}年${viewM}月</div>
          <button type="button" class="cal-nav-btn" data-cal-shift="1" aria-label="翌月">▶</button>
          <button type="button" class="cal-today-btn ${isCurrentMonth ? "is-here" : "is-away"}" data-cal-today>今日に戻る</button>
        </div>
        <div class="cal-grid">
      `;
      ["日", "月", "火", "水", "木", "金", "土"].forEach((w, i) => {
        h += `<div class="cal-head ${i === 0 ? "sun" : i === 6 ? "sat" : ""}">${w}</div>`;
      });
      for (let i = 0; i < first.getDay(); i++) h += '<div class="cal-day empty"></div>';
      for (let d = 1; d <= lastDay; d++) {
        const info = days[d] || days[String(d)] || {};
        const dow = new Date(viewY, viewM - 1, d).getDay();
        const isToday = isCurrentMonth && todayD === d;
        let marks = "";
        if ((info.central || []).length) marks += '<i class="dot central"></i>';
        if ((info.local || []).length) marks += '<i class="dot local"></i>';
        if ((info.graded || []).length) marks += '<i class="star">★</i>';
        h += `<button type="button" class="cal-day ${dow === 0 ? "sun" : dow === 6 ? "sat" : ""} ${isToday ? "today sel" : ""}" data-cal-day="${d}"><span class="dnum">${d}</span><span class="cal-marks">${marks}</span></button>`;
      }
      h += "</div>";
      el.innerHTML = h;

      el.querySelectorAll("[data-cal-shift]").forEach(btn => btn.addEventListener("click", () => {
        const delta = Number(btn.dataset.calShift || 0);
        const tot = (viewY * 12 + (viewM - 1)) + delta;
        viewY = Math.floor(tot / 12);
        viewM = (tot % 12) + 1;
        renderCal();
      }));
      el.querySelector("[data-cal-today]")?.addEventListener("click", () => {
        viewY = todayY;
        viewM = todayM;
        renderCal();
      });
      el.querySelectorAll("[data-cal-day]").forEach(btn => btn.addEventListener("click", () => {
        el.querySelectorAll(".cal-day").forEach(x => x.classList.remove("sel"));
        btn.classList.add("sel");
        renderCalDetail(viewY, viewM, +btn.dataset.calDay, days);
      }));

      if (isCurrentMonth) {
        renderCalDetail(viewY, viewM, todayD, days);
      } else if (detail) {
        detail.innerHTML = `<b>${viewY}年${viewM}月</b>　日付をタップすると開催場が表示されます。`;
      }
    }

    renderCal();
  });

  // 7. レース一覧ページ (races.html)
  const racesRoot = document.querySelector("[data-races-list]");
  if (racesRoot) {
    const rp = D.racesPage && typeof D.racesPage === "object" ? D.racesPage : {};
    const venues = Array.isArray(rp.venues) ? rp.venues : [];
    const dateEl = document.querySelector("[data-races-date]");
    if (dateEl) dateEl.textContent = `${rp.dateLabel || "開催日確認中"}　競馬場ごとに表示`;

    let filterMode = "all";
    let filterVenue = "all";

    function renderRacesList() {
      if (!venues.length) {
        racesRoot.innerHTML = `<section class="card"><p class="muted">本日の対象レースデータを準備中です。</p></section>`;
        return;
      }
      const sections = [];
      for (const v of venues) {
        if (filterVenue !== "all" && v.name !== filterVenue) continue;
        if (filterMode === "central" && v.category !== "central") continue;
        if (filterMode === "local" && v.category !== "local") continue;
        const rows = (v.races || []).filter(r => {
          if (filterMode === "ev") return !!r.isEvTarget;
          if (filterMode === "featured") return !!r.isFeatured;
          return true;
        });
        if (!rows.length) continue;
        sections.push(`
          <section class="venue">
            <h3>${esc(v.name)}<span>${esc(v.category === "central" ? "中央" : "地方")}・${rows.length}R</span></h3>
            ${rows.map(r => `
              <a class="rrow" href="umabashira.html?race_id=${encodeURIComponent(r.raceId || "")}">
                <time>${esc(r.time || "—")}</time>
                <span class="no">${esc(r.no || "")}</span>
                <span><b>${esc(r.name || "—")}</b> <span class="tag ${esc(r.tagCls || "gray")}">${esc(r.tag || "判定待ち")}</span>
                <div class="muted">${esc(r.pick || "判定待ち")}</div></span>
                <span class="arr">›</span>
              </a>
            `).join("")}
          </section>
        `);
      }
      racesRoot.innerHTML = sections.length
        ? sections.join("")
        : `<section class="card"><p class="muted">該当するレースはありません。</p></section>`;
    }

    const venueChips = document.querySelector("[data-venue-chips]");
    if (venueChips && venues.length) {
      venueChips.innerHTML = [`<button class="chip on" data-vfilter="all">全会場</button>`]
        .concat(venues.map(v => `<button class="chip" data-vfilter="${esc(v.name)}">${esc(v.name)}</button>`))
        .join("");
      venueChips.querySelectorAll("[data-vfilter]").forEach(btn => btn.addEventListener("click", () => {
        venueChips.querySelectorAll(".chip").forEach(x => x.classList.remove("on"));
        btn.classList.add("on");
        filterVenue = btn.dataset.vfilter;
        renderRacesList();
      }));
    }

    document.querySelectorAll("[data-rfilter]").forEach(btn => btn.addEventListener("click", () => {
      btn.parentElement.querySelectorAll(".chip").forEach(x => x.classList.remove("on", "red"));
      btn.classList.add("on");
      filterMode = btn.dataset.rfilter;
      renderRacesList();
    }));

    renderRacesList();
  }

  // 8. 成績ページ (seiseki.html)
  const seisekiRoot = document.querySelector("[data-seiseki-root]");
  if (seisekiRoot) {
    const sp = D.seisekiPage && typeof D.seisekiPage === "object" ? D.seisekiPage : {};
    const s27 = sp.season2027 || {};
    const s26 = sp.season2026 || {};
    document.querySelectorAll("[data-stat-season2026]").forEach(el => { el.textContent = s26.roi || "—%"; });

    const tblSeason = document.querySelector("[data-season-table]");
    if (tblSeason) {
      tblSeason.innerHTML = `
        <tr><th>シーズン</th><th>参戦</th><th>的中</th><th>見送り</th><th>回収率</th></tr>
        <tr><td><b>2027年度</b></td><td>${esc(s27.races || "—R")}</td><td>${esc(s27.hits || "—R")}</td><td>${esc(s27.skip || "—R")}</td><td><b>${esc(s27.roi || "—%")}</b></td></tr>
        <tr><td>2026年度</td><td>${esc(s26.races || "—R")}</td><td>${esc(s26.hits || "—R")}</td><td>${esc(s26.skip || "—R")}</td><td><b>${esc(s26.roi || "—%")}</b></td></tr>
      `;
    }

    const tblDaily = document.querySelector("[data-daily-roi]");
    if (tblDaily) {
      const days = Array.isArray(sp.dailyRoi) ? sp.dailyRoi : [];
      tblDaily.innerHTML = days.length ? days.map(d => {
        const roi = Number(d.roi || 0);
        const w = Math.min(100, Math.max(0, roi));
        const low = roi < 70 ? "low" : "";
        const txtCls = roi >= 100 ? "plus" : (roi < 70 ? "minus" : "");
        return `<tr><td>${esc(d.label || "—")}</td><td><div class="bar"><i class="${low}" style="width:${w}%"></i></div></td><td><b class="${txtCls}">${roi.toFixed(1)}%</b></td></tr>`;
      }).join("") : `<tr><td colspan="3" class="muted">日次データを準備中です。</td></tr>`;
    }

    const tblTracks = document.querySelector("[data-track-stats]");
    if (tblTracks) {
      const ts = Array.isArray(sp.trackStats) ? sp.trackStats : [];
      tblTracks.innerHTML = ts.length
        ? `<tr><th>競馬場</th><th>参戦</th><th>的中</th><th>回収率</th></tr>` + ts.map(t =>
            `<tr><td><b>${esc(t.name)}</b></td><td>${t.races}R</td><td>${t.hits}R</td><td><b class="${t.roi >= 100 ? "plus" : ""}">${Number(t.roi).toFixed(1)}%</b></td></tr>`
          ).join("")
        : `<tr><td class="muted">競馬場別データを準備中です。</td></tr>`;
    }

    const tblSettled = document.querySelector("[data-settled-results]");
    const latestDateEl = document.querySelector("[data-seiseki-latest-date]");
    if (latestDateEl && sp.latestDateLabel) latestDateEl.textContent = `(${sp.latestDateLabel}確定分)`;

    // A5現行表示1: 人気・平均配当（荒れ度）
    const tblPop = document.querySelector("[data-pop-dist]");
    if (tblPop) {
      const pd = sp.popularityDist || {};
      const tot = Number(pd.total || 0);
      if (tot > 0) {
        const p1 = Math.round((pd.top3 || 0) / tot * 100);
        const p2 = Math.round((pd.mid || 0) / tot * 100);
        const p3 = Math.round((pd.long || 0) / tot * 100);
        tblPop.innerHTML = `
          <tr><td>1〜3人気</td><td><div class="bar"><i style="width:${p1}%"></i></div></td><td>${pd.top3}頭（${p1}%）</td></tr>
          <tr><td>4〜6人気</td><td><div class="bar"><i style="width:${p2}%;background:#e07b24"></i></div></td><td>${pd.mid}頭（${p2}%）</td></tr>
          <tr><td>7人気以下（穴）</td><td><div class="bar"><i class="low" style="width:${p3}%"></i></div></td><td>${pd.long}頭（${p3}%）</td></tr>
        `;
      } else {
        tblPop.innerHTML = `<tr><td class="muted">人気分布データを準備中です。</td></tr>`;
      }
    }
    const avgEl = document.querySelector("[data-avg-payouts]");
    if (avgEl) {
      const ap = sp.avgPayouts || {};
      const f = v => v != null ? `¥${Number(v).toLocaleString()}` : "—";
      avgEl.textContent = `平均配当（${ap.raceCount || 0}R集計）：単勝 ${f(ap.tansho)} ／ 馬連 ${f(ap.umaren)} ／ 3連複 ${f(ap.sanrenpuku)}`;
    }

    // A5現行表示2: 本日の好調騎手 TOP5
    const tblHot = document.querySelector("[data-hot-jockeys]");
    if (tblHot) {
      const hj = Array.isArray(sp.hotJockeys) ? sp.hotJockeys : [];
      tblHot.innerHTML = hj.length
        ? `<tr><th>騎手</th><th>1着-2着-3着（3着内計）</th></tr>` + hj.map(j =>
            `<tr><td><b>${esc(j.name)}</b></td><td>${j.first}-${j.second}-${j.third}（計${j.totalTop3}回）</td></tr>`
          ).join("")
        : `<tr><td class="muted">好調騎手データを準備中です。</td></tr>`;
    }

    // A5: トラックバイアス
    const biasEl = document.querySelector("[data-track-biases]");
    if (biasEl) {
      const tb = Array.isArray(sp.trackBiases) ? sp.trackBiases : [];
      biasEl.innerHTML = tb.length
        ? tb.map(b => `<p style="margin:6px 0"><b>${esc(b.track)}</b>：${esc(b.summary)}</p>`).join("")
        : `<p class="muted">トラックバイアスデータを準備中です。</p>`;
    }

    // A5現行表示3: 全開催場 確定レース結果一覧（全件・会場フィルタ対応）
    if (tblSettled) {
      const sr = Array.isArray(sp.settledResults) ? sp.settledResults : [];
      let sVenue = "all";
      const renderSettled = () => {
        const filtered = sVenue === "all" ? sr : sr.filter(r => r.venue === sVenue);
        tblSettled.innerHTML = filtered.length
          ? `<tr><th>レース</th><th>上位3頭</th><th>判定</th><th>収支</th></tr>` + filtered.map(r => {
              const p = Number(r.profit || 0);
              const pStr = p > 0 ? `+¥${p.toLocaleString()}` : (p < 0 ? `-¥${Math.abs(p).toLocaleString()}` : "¥0");
              const pCls = p > 0 ? "plus" : (p < 0 ? "minus" : "");
              return `<tr><td><b>${esc(r.venue)}${esc(r.no)}</b></td><td>${esc(r.top3 || "—")}</td><td><span class="tag ${esc(r.judgeCls || "")}">${esc(r.judge || "—")}</span></td><td class="${pCls}">${pStr}</td></tr>`;
            }).join("")
          : `<tr><td class="muted">確定レース結果を準備中です。</td></tr>`;
      };
      const vChips = document.querySelector("[data-settled-venue-chips]");
      if (vChips && sr.length) {
        const vs = Array.from(new Set(sr.map(r => r.venue)));
        vChips.innerHTML = [`<button class="chip on" data-sv="all">全会場 (${sr.length}R)</button>`]
          .concat(vs.map(v => `<button class="chip" data-sv="${esc(v)}">${esc(v)}</button>`))
          .join("");
        vChips.querySelectorAll("[data-sv]").forEach(btn => btn.addEventListener("click", () => {
          vChips.querySelectorAll(".chip").forEach(x => x.classList.remove("on"));
          btn.classList.add("on");
          sVenue = btn.dataset.sv;
          renderSettled();
        }));
      }
      renderSettled();
    }
  }

  // 9. 5重勝ページ (gojushou.html: A6 点数切替4点/8点/AI自動＋自信度＋専門家顔＆一言＋馬柱リンク)
  const gojuRoot = document.querySelector("[data-gojushou-root]");
  if (gojuRoot) {
    const gp = D.gojushouPage && typeof D.gojushouPage === "object" ? D.gojushouPage : {};
    let mode = "loto5";
    let ptsMode = "ai";

    function renderGojushou() {
      const list = Array.isArray(gp[mode]) ? gp[mode] : [];
      const sum = mode === "loto5" ? (gp.loto5Summary || {}) : (gp.win5Summary || {});
      const legsEl = document.querySelector("[data-gojushou-legs]");
      const expEl = document.querySelector("[data-gojushou-experts]");
      const targetEl = document.querySelector("[data-gojushou-games]");
      const sumEl = document.querySelector("[data-gojushou-summary]");
      const activeGame = list.length ? list[0] : null;

      if (legsEl) {
        if (activeGame && Array.isArray(activeGame.legs) && activeGame.legs.length) {
          const comboStr = (activeGame.combos && activeGame.combos[ptsMode]) || "—";
          const ptsLabel = ptsMode === "4" ? "4点（絞込）" : (ptsMode === "8" ? "8点（バランス）" : `AI自動（${activeGame.points || "—"}点）`);
          legsEl.innerHTML = `
            <p style="margin:0 0 8px"><b>${esc(activeGame.label)}</b> <span class="tag red">${esc(ptsLabel)}</span></p>
            <p style="margin:0 0 10px;font-size:13px;background:#eef4fc;padding:8px 10px;border-radius:8px"><b>買い目：</b><span style="color:#0b3b7a;font-weight:800">${esc(comboStr)}</span></p>
            <table>
              <tr><th>レース</th><th>発走</th><th>軸・買い目</th><th>自信度</th></tr>
              ${activeGame.legs.map(lg => {
                const href = lg.raceId ? `umabashira.html?race_id=${encodeURIComponent(lg.raceId)}` : "races.html";
                const conf = Number(lg.confidence || 50);
                return `<tr><td><a href="${href}"><b>${esc(lg.track || "")}${esc(lg.raceNum)}</b></a></td><td>${esc(lg.postTime)}</td><td>${esc(lg.pick)}</td><td><div class="bar" style="min-width:60px"><i class="${conf < 50 ? "low" : ""}" style="width:${conf}%"></i></div></td></tr>`;
              }).join("")}
            </table>
          `;
        } else {
          legsEl.innerHTML = `<p class="muted" style="font-weight:700;color:#40506b">今日は開催がありません（${mode === "win5" ? "WIN5" : "LOTO5"}の対象レースなし）。</p>`;
        }
      }

      if (expEl) {
        const ecs = Array.isArray(gp.expertComments) ? gp.expertComments : [];
        const comboStr = (activeGame && activeGame.combos && activeGame.combos[ptsMode]) || "本日は開催なし";
        expEl.innerHTML = ecs.length ? ecs.map(ec => `
          <div class="guide" style="margin:10px 0">
            <div class="face"><img src="${esc(ec.avatar)}" alt="${esc(ec.name)}" loading="lazy"></div>
            <div class="bubble"><b>${esc(ec.name)}</b>：${esc(ec.comment)}<div style="margin-top:4px;font-size:12.5px"><b style="color:#0b3b7a">推奨：${esc(comboStr)}</b></div></div>
          </div>
        `).join("") : `<p class="muted">専門家コメントを準備中です。</p>`;
      }

      if (sumEl) {
        if (sum.total_games) {
          sumEl.innerHTML = `
            <tr><th>累計回数</th><th>完全的中</th><th>投資</th><th>払戻</th><th>回収率</th></tr>
            <tr><td>${sum.total_games}回</td><td>${sum.perfect_hits || 0}回</td><td>¥${Number(sum.total_cost || 0).toLocaleString()}</td><td>¥${Number(sum.total_return || 0).toLocaleString()}</td><td><b>${Number(sum.roi_pct || 0).toFixed(1)}%</b></td></tr>
          `;
        } else {
          sumEl.innerHTML = `<tr><td class="muted">集計データを準備中です。</td></tr>`;
        }
      }

      if (targetEl) {
        if (!list.length) {
          targetEl.innerHTML = `<p class="muted">対象データはありません。</p>`;
          return;
        }
        targetEl.innerHTML = list.map(g => `
          <div class="race">
            <b>${esc(g.label)}</b> <span class="tag ${g.status === "hit" ? "red" : "gray"}">${esc(g.statusLabel)}</span>
            <div class="muted">${g.points}点（¥${Number(g.cost || 0).toLocaleString()}）${g.actualReturn > 0 ? `／ 払戻 ¥${Number(g.actualReturn).toLocaleString()}` : ""}</div>
            ${(g.legs || []).length ? `<div class="muted" style="margin-top:4px">${g.legs.map(l => `${esc(l.raceNum)}:${esc(l.pick)}`).join(" / ")}</div>` : ""}
          </div>
        `).join("");
      }
    }

    document.querySelectorAll("[data-gmode]").forEach(btn => btn.addEventListener("click", () => {
      btn.parentElement.querySelectorAll(".chip").forEach(x => x.classList.remove("on", "red"));
      btn.classList.add("on");
      mode = btn.dataset.gmode;
      renderGojushou();
    }));

    document.querySelectorAll("[data-gpoints]").forEach(btn => btn.addEventListener("click", () => {
      btn.parentElement.querySelectorAll(".chip").forEach(x => x.classList.remove("on", "red"));
      btn.classList.add(btn.dataset.gpoints === "ai" ? "red" : "on");
      ptsMode = btn.dataset.gpoints;
      renderGojushou();
    }));

    renderGojushou();
  }

  // 11. A7: AI更新履歴 ＆ 予想理由要約カード（無料＝結論／メンバー＝理由ロックの視覚分離）
  document.querySelectorAll("[data-ai-updates]").forEach(el => {
    const list = Array.isArray(D.aiUpdates) ? D.aiUpdates : [];
    el.innerHTML = list.length
      ? list.map(u => `<div><time>${esc(u.date || "—")}</time><span class="tag">${esc(u.tag || "更新")}</span><span>${esc(u.text || "")}</span></div>`).join("")
      : `<div class="muted">更新履歴を準備中です。</div>`;
  });

  document.querySelectorAll("[data-reason-cards]").forEach(el => {
    const list = Array.isArray(D.reasonCards) ? D.reasonCards : [];
    if (!list.length) {
      el.innerHTML = `<p class="muted">本日の予想理由要約カードを準備中です。</p>`;
      return;
    }
    el.innerHTML = list.map(c => `
      <div class="reason-card">
        <div class="reason-free">
          <span class="tag">無料公開（結論）</span>
          <b>${esc(c.title)}</b> <span class="muted">(${esc(c.time)}発走)</span>
          <div style="margin-top:4px;font-weight:800;color:#0a2a57">${esc(c.freeConclusion)}</div>
        </div>
        <div class="reason-member">
          <span class="tag red">🔒 メンバー限定（理由・EV内訳）</span>
          <p class="muted" style="margin:6px 0 0">${esc(c.memberLockNote)}</p>
        </div>
      </div>
    `).join("");
  });

  // 10. 特別企画ページ (tokubetsu.html)
  const tokuRoot = document.querySelector("[data-tokubetsu-root]");
  if (tokuRoot) {
    const tp = D.tokubetsuPage && typeof D.tokubetsuPage === "object" ? D.tokubetsuPage : {};
    const sbEl = document.querySelector("[data-season-battle]");
    if (sbEl) {
      const sb = tp.seasonBattle || {};
      sbEl.innerHTML = `<p class="muted">${esc(sb.note || "2027年1月1日開始予定（準備中）")}</p>`;
    }
    const mtEl = document.querySelector("[data-monthly-theme]");
    if (mtEl) {
      const mt = tp.monthlyTheme || {};
      mtEl.innerHTML = `
        <p class="big">${esc(mt.title || "3連単 2・4・6番人気 3頭ボックス（6点）")}</p>
        <p class="muted">${esc(mt.note || "2027年1月1日開始予定（準備中）")}</p>
      `;
    }
    const acEl = document.querySelector("[data-active-challenge]");
    if (acEl) {
      const ac = tp.activeChallenge || {};
      const ws = ac.weekSummary || {};
      acEl.innerHTML = `
        <p><b>${esc(ac.title || "プラスチャレンジ")}</b>（担当: ${esc(ac.expert || "SHIELD")}）</p>
        <p class="muted">本日ステータス: ${esc(ac.status || "待機中")}${ws.roi != null ? ` ／ 今週回収率 ${Number(ws.roi).toFixed(1)}%` : ""}</p>
      `;
    }
  }
})();
