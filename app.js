(function () {
  const MY_MARKS = ['', '◎', '○', '▲', '△', '☆', '消'];

  function loadMyMarks() {
    try {
      return JSON.parse(localStorage.getItem('k18_my_marks') || '{}');
    } catch {
      return {};
    }
  }

  function saveMyMark(raceId, num, val) {
    const all = loadMyMarks();
    if (!all[raceId]) all[raceId] = {};
    if (val) {
      all[raceId][num] = val;
    } else {
      delete all[raceId][num];
    }
    try {
      localStorage.setItem('k18_my_marks', JSON.stringify(all));
    } catch {}
  }

  function getAiGrade(h) {
    const idx = Number(h.ai_index) || 0;
    if (h.ai_rank === 1 || idx >= 85) return 'S';
    if (h.ai_rank <= 3 || idx >= 75) return 'A';
    if (h.ai_rank <= 6 || idx >= 64) return 'B';
    return 'C';
  }

  const state = {
    data: null,
    category: 'all',
    ymd: '',
    track: '',
    raceId: '',
    viewTab: 'umabashira',
    boardLayout: 'horizontal', // 'horizontal' (見やすい横一覧馬柱) | 'vertical' (新聞馬柱・縦)
    boardPreset: 'all',      // 'all' (標準) | 'ai' (AI重視) | 'past' (過去走重視)
    runnerSort: 'num',
    chartMode: 'race',
    ledgerPage: 1,
    ledgerPageSize: 20,
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtYen(n) {
    return '¥' + Number(n || 0).toLocaleString('ja-JP');
  }

  function fmtSignedYen(n) {
    const v = Number(n || 0);
    return (v >= 0 ? '+¥' : '-¥') + Math.abs(v).toLocaleString('ja-JP');
  }

  function fmtProfit(n) {
    const v = Number(n || 0);
    return (v >= 0 ? '+¥' : '-¥') + Math.abs(v).toLocaleString('ja-JP');
  }

  async function loadData() {
    // 2026-12-25修正: data.js（キャッシュされた旧データ）で先に描画すると
    // 前日の注目3R等が一瞬見えるため、最新data.jsonを優先取得する。
    // 取得できない場合のみ data.js の window.K18_DATA にフォールバック。
    try {
      const res = await fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const fresh = await res.json();
        if (fresh && Array.isArray(fresh.races)) {
          window.K18_DATA = fresh;
          return fresh;
        }
      }
    } catch (e) {
      console.warn('data.json fetch failed, falling back to data.js:', e);
    }
    if (window.K18_DATA) return window.K18_DATA;
    throw new Error('data.json の読み込みに失敗しました');
  }

  function renderKpis(summary, todaySummary) {
    const roiBadge = document.getElementById('roiOverBadge');
    if (roiBadge) {
      roiBadge.style.display = summary.roi >= 100 ? 'inline-flex' : 'none';
    }
    const el = document.getElementById('kpiGrid');
    const roiCls = summary.roi >= 100 ? 'pos' : 'gold';
    const profCls = summary.profit >= 0 ? 'pos' : 'neg';
    const tanCls = (summary.tansho_roi || 0) >= 100 ? 'pos' : 'gold';
    const betRaces = summary.bet_races ?? summary.settled_races;
    const skipped = summary.skipped_races ?? 0;

    const ts = todaySummary || { label: '-', is_today: true, races: 0, hits: 0, invest: 0, return: 0, profit: 0, roi: 0 };
    const tsTitle = ts.is_today ? `本日の回収率（${ts.label}）` : `最新開催日の回収率（${ts.label}）`;
    const tsCls = ts.roi >= 100 ? 'pos' : 'gold';
    const tsSub =
      ts.races > 0
        ? `${ts.hits}/${ts.races}R的中（${fmtYen(ts.invest)}→${fmtYen(ts.return)}）`
        : '本日の確定レース待ち';

    el.innerHTML = `
      <div class="kpi-box accent">
        <div class="kpi-label">通算回収率（全確定レース）</div>
        <div class="kpi-val ${roiCls}">${summary.roi.toFixed(1)}%</div>
        <div class="kpi-sub">投資 ${fmtYen(summary.invest)} → 払戻 ${fmtYen(summary.return)}</div>
      </div>
      <div class="kpi-box accent">
        <div class="kpi-label">${esc(tsTitle)}</div>
        <div class="kpi-val ${tsCls}">${ts.races > 0 ? ts.roi.toFixed(1) + '%' : '—'}</div>
        <div class="kpi-sub">${tsSub}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">通算的中率（参戦レース）</div>
        <div class="kpi-val">${summary.hit_rate.toFixed(1)}%</div>
        <div class="kpi-sub">${summary.hits} / ${betRaces}R的中（プラス ${summary.plus_races}R・見送り ${skipped}R）</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">本命（◎）単勝回収率</div>
        <div class="kpi-val ${tanCls}">${(summary.tansho_roi || 0).toFixed(1)}%</div>
        <div class="kpi-sub">単勝的中 ${summary.tansho_hits}件</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">通算収支</div>
        <div class="kpi-val ${profCls}">${fmtProfit(summary.profit)}</div>
        <div class="kpi-sub">公開総レース ${summary.total_races}R（確定 ${summary.settled_races}R）</div>
      </div>
    `;
  }

  function renderHighlights(topHits) {
    const grid = document.getElementById('highlightsGrid');
    if (!grid) return;
    if (!topHits || topHits.length === 0) {
      grid.innerHTML = '<div class="card empty-box" style="grid-column:1/-1;">的中データがまだありません。</div>';
      return;
    }
    grid.innerHTML = topHits
      .map((h, idx) => {
        const rk = idx + 1;
        const rkCls = rk <= 3 ? `r${rk}` : '';
        const catTxt = h.category === 'JRA' ? 'JRA' : '地方';
        const hitStr = (h.hits || []).slice(0, 2).join(' / ');
        return `
          <article class="hl-card ${rk === 1 ? 'rank-1' : ''}" data-rid="${esc(h.race_id)}">
            <div>
              <div class="hl-top">
                <span class="hl-rank ${rkCls}">#${rk}</span>
                <span class="hl-roi">回収率 ${Number(h.roi).toFixed(0)}%</span>
              </div>
              <div class="hl-payout">${fmtYen(h.return)}</div>
              <div class="hl-race">${esc(h.track)} ${esc(h.race_num)} ${esc(h.race_name)}</div>
              <div class="hl-meta">${esc(h.date)}（${catTxt}）｜投資 ${fmtYen(h.invest)}</div>
            </div>
            ${hitStr ? `<div class="hl-hits">🎯 ${esc(hitStr)}</div>` : ''}
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('.hl-card[data-rid]').forEach((card) => {
      card.addEventListener('click', () => {
        jumpToRace(card.dataset.rid);
      });
    });
  }

  function renderCategoryCompare(catStats) {
    const el = document.getElementById('catCompareGrid');
    if (!el || !catStats) return;
    const defs = [
      { key: 'JRA', title: '中央競馬（JRA 全10場）', cls: 'jra' },
      { key: 'NAR', title: '地方競馬（地方平地全14場）', cls: 'nar' },
    ];
    el.innerHTML = defs
      .map((d) => {
        const s = catStats[d.key] || { races: 0, skipped: 0, hits: 0, hit_rate: 0, invest: 0, return: 0, profit: 0, roi: 0 };
        const roiCls = s.roi >= 100 ? 'pos' : 'neg';
        const profCls = s.profit >= 0 ? 'pos-txt' : 'neg-txt';
        return `
          <div class="compare-card ${d.cls}">
            <div class="compare-head">
              <div class="compare-title">${d.title}</div>
              <div class="compare-roi ${roiCls}">${Number(s.roi).toFixed(1)}%</div>
            </div>
            <div class="compare-metrics">
              <div><span>参戦 / 見送り</span><strong>${s.races}R / ${s.skipped || 0}R</strong></div>
              <div><span>的中（的中率）</span><strong>${s.hits}R（${Number(s.hit_rate || 0).toFixed(1)}%）</strong></div>
              <div><span>収支</span><strong class="${profCls}">${fmtProfit(s.profit)}</strong></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function jumpToRace(rid) {
    const target = (state.data.races || []).find((x) => x.race_id === rid);
    if (!target) return;
    state.category = 'all';
    state.ymd = target.ymd;
    state.track = target.track;
    state.raceId = target.race_id;
    renderSelector();
    renderRaceDetail();
    renderLedgerTable();
    document.getElementById('race-viewer').scrollIntoView({ behavior: 'smooth' });
  }

  function getFilteredRacesByCat() {
    const races = state.data.races || [];
    if (state.category === 'all') return races;
    return races.filter((r) => r.category === state.category);
  }

  function syncSelection() {
    const catRaces = getFilteredRacesByCat();
    const dates = [...new Set(catRaces.map((r) => r.ymd))].sort().reverse();
    if (!dates.includes(state.ymd)) state.ymd = dates[0] || '';

    const dayRaces = catRaces.filter((r) => r.ymd === state.ymd);
    const tracks = [...new Set(dayRaces.map((r) => r.track))];
    if (!tracks.includes(state.track)) state.track = tracks[0] || '';

    const trackRaces = dayRaces
      .filter((r) => r.track === state.track)
      .sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0));

    if (!trackRaces.some((r) => r.race_id === state.raceId)) {
      // デフォルトは公開済み未確定 → 公開済み最新 → 最初の予定レース
      const livePending = trackRaces.find((r) => !r.settled && !r.upcoming);
      const published = trackRaces.filter((r) => !r.upcoming);
      state.raceId = livePending
        ? livePending.race_id
        : published.length > 0
        ? published[published.length - 1].race_id
        : trackRaces[0]?.race_id || '';
    }
    return { dates, tracks, trackRaces };
  }

  function renderSelector() {
    const { dates, tracks, trackRaces } = syncSelection();

    document.querySelectorAll('.cat-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === state.category);
    });

    const dateSel = document.getElementById('dateSelect');
    if (dates.length === 0) {
      dateSel.innerHTML = '<option value="">開催データなし</option>';
      document.getElementById('trackTabs').innerHTML =
        '<div class="empty-box" style="padding:12px 0;">該当カテゴリの開催データはまだありません（JRAは土日開催時に自動追加されます）。</div>';
      document.getElementById('raceNumBar').innerHTML = '';
      document.getElementById('raceDetailCard').innerHTML =
        '<div class="empty-box">表示できるレースがありません。別のカテゴリまたは開催日を選択してください。</div>';
      return;
    }

    dateSel.innerHTML = dates
      .map((d) => {
        const sample = state.data.races.find((r) => r.ymd === d);
        const label = sample?.date || `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}`;
        return `<option value="${d}" ${d === state.ymd ? 'selected' : ''}>${esc(label)}</option>`;
      })
      .join('');

    const trackTabs = document.getElementById('trackTabs');
    trackTabs.innerHTML = tracks
      .map((t) => {
        const sample = state.data.races.find((r) => r.ymd === state.ymd && r.track === t);
        const catTag = sample?.category === 'JRA' ? 'JRA' : '地方';
        return `
          <button type="button" class="track-pill ${t === state.track ? 'active' : ''}" data-track="${esc(t)}">
            <span>${esc(t)}</span>
            <span class="cat-mini">${catTag}</span>
          </button>`;
      })
      .join('');

    trackTabs.querySelectorAll('.track-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.track = btn.dataset.track;
        state.raceId = '';
        renderSelector();
        renderRaceDetail();
        renderLedgerTable();
      });
    });

    // 5,000円チャレンジの的中マップ（race_id -> { hit, return, stake }）
    const chHitMap = new Map();
    const tcDays = ((state.data.track_challenge || {}).days) || [];
    tcDays.forEach((day) => {
      (day.tracks || []).forEach((tr) => {
        (tr.history || []).forEach((h) => {
          if (h && h.race_id) chHitMap.set(h.race_id, h);
        });
      });
    });

    const raceBar = document.getElementById('raceNumBar');
    raceBar.innerHTML = trackRaces
      .map((r) => {
        const chInfo = chHitMap.get(r.race_id);
        const isNormalHit = Boolean(r.settled && !r.cancelled && r.invest > 0 && r.hit);
        const isNormalPlus = Boolean(isNormalHit && r.return > r.invest);
        const isChallengeHit = Boolean(r.settled && !r.cancelled && chInfo && chInfo.hit);
        const cls = [
          'rnum-btn',
          r.race_id === state.raceId ? 'active' : '',
          isNormalPlus ? 'is-plus' : isNormalHit ? 'is-hit' : isChallengeHit ? 'is-ch-hit' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const cpMode = (r.challenge_pick || {}).mode || '';
        const sub = r.settled
          ? r.cancelled
            ? '中止'
            : isNormalPlus
            ? `🎯 +¥${(r.return - r.invest).toLocaleString()}`
            : isNormalHit
            ? `🎯 的中 ¥${Number(r.return || 0).toLocaleString()}`
            : isChallengeHit
            ? `🎯 挑的中 ¥${Number(chInfo.return || 0).toLocaleString()}`
            : r.invest === 0
            ? cpMode === 'challenge_only'
              ? '🔥挑AI'
              : '見送り'
            : '確定'
          : cpMode === 'challenge_only'
          ? '🔥挑AI'
          : r.post_time || '予想中';
        const cr = r.confidence_rank || { rank: '見', cls: 'skip' };
        return `
          <button type="button" class="${cls}" data-rid="${esc(r.race_id)}">
            <span class="rn-top"><span class="rank-pill r-${esc(cr.cls)}">${esc(cr.rank)}</span> ${esc(r.race_num)}${r.is_main ? '★' : ''}</span>
            <span class="rn-sub">${esc(sub)}</span>
          </button>`;
      })
      .join('');

    raceBar.querySelectorAll('.rnum-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.raceId = btn.dataset.rid;
        renderSelector();
        renderRaceDetail();
        renderLedgerTable();
      });
    });
  }

  function renderPastCell(p) {
    if (!p || (!p.rank && !p.date && !p.track)) {
      return '<td class="past-cell"><div class="past-empty">—</div></td>';
    }
    const rk = String(p.rank || '-');
    const rkCls = rk === '1' ? 'r1' : rk === '2' ? 'r2' : rk === '3' ? 'r3' : '';
    const diffStr =
      p.diff !== null && p.diff !== undefined ? `(${p.diff >= 0 ? '+' : ''}${Number(p.diff).toFixed(1)})` : '';
    const metaTop = [p.date, p.track, p.dist].filter(Boolean).join(' ');
    const metaBot = [p.passing ? `通過 ${p.passing}` : '', diffStr].filter(Boolean).join(' ');

    return `
      <td class="past-cell">
        <div class="past-card">
          <div class="past-top">
            <span class="past-rank ${rkCls}">${esc(rk)}着</span>
            <span class="past-meta">${esc(metaTop || (p.jra ? 'JRA' : '過去走'))}</span>
          </div>
          ${metaBot ? `<div class="past-detail">${esc(metaBot)}</div>` : ''}
        </div>
      </td>`;
  }

  function renderSpaiaPastCell(p) {
    if (!p || (!p.rank && !p.date && !p.track)) {
      return '<td class="sp-past-cell"><div class="sp-past-empty">—</div></td>';
    }
    const rk = String(p.rank || '-');
    const rkBg = rk === '1' ? 'rank-bg-1' : rk === '2' ? 'rank-bg-2' : rk === '3' ? 'rank-bg-3' : '';
    const rkCls = rk === '1' ? 'r1' : rk === '2' ? 'r2' : rk === '3' ? 'r3' : '';
    const diffStr =
      p.diff !== null && p.diff !== undefined ? `着差 ${p.diff >= 0 ? '+' : ''}${Number(p.diff).toFixed(1)}` : '';
    const topLeft = [p.date, p.track].filter(Boolean).join(' ') || (p.jra ? 'JRA' : '過去走');
    const subParts = [p.passing ? `通過 ${p.passing}` : '', diffStr].filter(Boolean);

    return `
      <td class="sp-past-cell ${rkBg}">
        <div class="sp-past-head">
          <span>${esc(topLeft)}</span>
          ${p.jra ? '<span style="color:#6d28d9;font-weight:900;">JRA</span>' : ''}
        </div>
        <div class="sp-past-main">
          <span class="sp-past-rk ${rkCls}">${esc(rk)}<small style="font-size:10px;font-weight:700;">着</small></span>
          <span class="sp-past-dist">${esc(p.dist || '')}</span>
        </div>
        ${subParts.length ? `<div class="sp-past-sub">${esc(subParts.join(' / '))}</div>` : ''}
      </td>`;
  }

  function renderSpaiaVerticalBoard(r, runners, top3Map) {
    if (r.upcoming) {
      return `<div class="empty-box" style="padding:44px 20px;">
        <div style="font-size:16px;font-weight:900;color:#0b1220;margin-bottom:6px;">${esc(r.track)} ${esc(r.race_num)}（${esc(r.post_time || '')}発走予定）</div>
        <div>発走15分前に最新オッズを取得し、<strong>LightGBM AI指数・新聞型フル馬柱・EV買い目</strong>を自動で公開します。</div>
      </div>`;
    }
    if (!runners || runners.length === 0) {
      return '<div class="empty-box">このレースの出馬表データはまだ記録されていません。</div>';
    }
    const myMarksMap = loadMyMarks()[r.race_id] || {};
    const showAiRow = state.boardPreset === 'all' || state.boardPreset === 'ai';
    const showPastRows = state.boardPreset === 'all' || state.boardPreset === 'past';
    const pastCount = state.boardPreset === 'ai' ? 2 : 4;

    const colClass = (h) => {
      const fin = top3Map[h.num];
      return ['spaia-col', h.mark === '◎' ? 'is-honmei' : '', fin === 1 ? 'is-winner' : ''].filter(Boolean).join(' ');
    };

    // 1) 枠番・馬番ヘッダー行
    const wakuRow = runners
      .map((h) => {
        const w = Math.min(8, Math.max(1, Number(h.waku) || 1));
        return `<th class="${colClass(h)}"><div class="sp-waku-head sp-waku-${w}"><span class="sp-waku-num">${w}枠</span><span class="sp-umaban">${esc(h.num)}</span></div></th>`;
      })
      .join('');

    // 2) AI印＋MY印（タップ編集）行
    const marksRow = runners
      .map((h) => {
        const my = myMarksMap[h.num] || '';
        return `
          <td class="${colClass(h)} sp-marks-cell">
            <div class="sp-marks-row">
              <div class="sp-ai-mark-box">
                <span class="sp-mini-lbl">AI印</span>
                <span class="sp-ai-mark mark-${esc(h.mark)}">${esc(h.mark || '—')}</span>
              </div>
              <button type="button" class="sp-my-btn ${my ? 'has-mark' : ''}" data-my-num="${esc(h.num)}" title="クリックで自分の予想印を切替">
                <span class="sp-mini-lbl">MY印</span>
                <span class="sp-my-val">${esc(my || '＋')}</span>
              </button>
            </div>
          </td>`;
      })
      .join('');

    // 3) 馬名・騎手・オッズ行
    const horseRow = runners
      .map((h) => {
        const hasOdds = h.odds !== null && h.odds !== undefined && Number(h.odds) > 0 && Number(h.odds) !== 99.9 && Number(h.odds) < 9999;
        const oddsDisp = hasOdds ? `${Number(h.odds).toFixed(1)}倍` : '—';
        const popDisp = hasOdds && h.pop_rank && h.pop_rank < 90 ? `${h.pop_rank}人気` : '';
        const tags = [];
        if (h.is_ana_pick) tags.push(`<span class="htag htag-ana" title="${esc((h.ana_reasons || []).join(' / '))}">穴AI</span>`);
        if (h.is_jra_drop) tags.push('<span class="htag htag-jra">JRA転入</span>');
        if (h.has_pace) tags.push('<span class="htag htag-pace">先行力◎</span>');
        if (h.has_close) tags.push('<span class="htag htag-close">前走接戦</span>');
        return `
          <td class="${colClass(h)} sp-horse-cell">
            <div class="sp-horse-name">${esc(h.name)}</div>
            <div class="sp-jockey-line">
              <span>${esc(h.jockey || '—')}</span>
              <span>${h.kinryo ? `${esc(h.kinryo)}kg` : ''}</span>
            </div>
            ${h.sex_age || h.horse_weight ? `<div class="sp-meta-line">${esc([h.sex_age, h.horse_weight].filter(Boolean).join(' / '))}</div>` : ''}
            ${tags.length ? `<div class="horse-tags">${tags.join('')}</div>` : ''}
            <div class="sp-odds-row">
              <span class="sp-odds-num">${oddsDisp}</span>
              ${popDisp ? `<span class="sp-pop-badge ${h.pop_rank === 1 ? 'p1' : ''}">${esc(popDisp)}</span>` : ''}
            </div>
          </td>`;
      })
      .join('');

    // 4) AI評価（S/A/B/C）・AI指数・勝率/複勝率・期待値(EV)行
    const aiRow = runners
      .map((h) => {
        const grade = getAiGrade(h);
        const aiIdx = h.ai_index ? Number(h.ai_index).toFixed(1) : '—';
        const aiPct = h.ai_index ? Math.min(100, Math.max(10, Number(h.ai_index))) : 0;
        const wp = h.pred_win_prob != null ? `勝率 ${(Number(h.pred_win_prob) * 100).toFixed(1)}%` : '';
        const tp = h.pred_top3_prob != null ? `複勝 ${(Number(h.pred_top3_prob) * 100).toFixed(1)}%` : '';
        const ev = h.ev_win != null ? Number(h.ev_win) : null;
        return `
          <td class="${colClass(h)} sp-ai-cell">
            <div class="sp-ai-top">
              <span class="sp-grade grade-${grade}">${grade}</span>
              <span class="sp-ai-score ${h.ai_rank === 1 ? 'top1' : ''}">${aiIdx}</span>
            </div>
            <div class="ai-bar"><i style="width:${aiPct}%;"></i></div>
            ${
              wp || tp || ev != null
                ? `<div class="sp-ai-metrics">
                     ${wp || tp ? `<span>${esc([wp, tp].filter(Boolean).join(' / '))}</span>` : ''}
                     ${ev != null ? `<span class="sp-ev-pill ${ev >= 1.0 ? 'ev-good' : ''}">期待値EV ${ev.toFixed(2)}</span>` : ''}
                   </div>`
                : `<div class="sp-ai-metrics"><span>AI順位 ${h.ai_rank || '-'}位</span></div>`
            }
          </td>`;
      })
      .join('');

    // 5) 過去走 1〜4走前（行ごとに全頭横並び）
    const pastLabels = ['前走', '2走前', '3走前', '4走前'];
    let pastRowsHtml = '';
    if (showPastRows || pastCount > 0) {
      for (let i = 0; i < pastCount; i++) {
        const cells = runners.map((h) => renderSpaiaPastCell((h.pasts || [])[i])).join('');
        pastRowsHtml += `<tr><th class="spaia-row-label">${pastLabels[i]}</th>${cells}</tr>`;
      }
    }

    // 6) 確定結果行（全頭の確定順位を表示）
    const fposMap = r.finish_positions || {};
    const resRow = runners
      .map((h) => {
        const finStr = h.finish_pos || fposMap[h.num] || (top3Map[h.num] ? String(top3Map[h.num]) : '');
        const finNum = /^\d+$/.test(String(finStr)) ? parseInt(finStr, 10) : null;
        let inner = '<span style="color:#cbd5e1;">—</span>';
        if (r.cancelled) {
          inner = '<span style="color:#64748b;font-size:11px;font-weight:700;">中止</span>';
        } else if (finNum && finNum <= 3) {
          inner = `<span class="res-badge res-${finNum}">${finNum}着</span>`;
        } else if (finNum) {
          inner = `<span style="color:#334155;font-weight:800;font-size:12px;">${finNum}着</span>`;
        } else if (finStr) {
          inner = `<span style="color:#94a3b8;font-weight:700;font-size:11px;">${esc(finStr)}</span>`;
        } else if (r.settled) {
          inner = '<span style="color:#94a3b8;font-weight:700;">着外</span>';
        }
        return `<td class="${colClass(h)} sp-res-cell">${inner}</td>`;
      })
      .join('');

    return `
      <div class="spaia-board-wrap">
        <table class="spaia-table">
          <thead>
            <tr><th class="spaia-row-label">枠 / 馬番</th>${wakuRow}</tr>
          </thead>
          <tbody>
            <tr><th class="spaia-row-label">AI印<br>MY印</th>${marksRow}</tr>
            <tr><th class="spaia-row-label">馬名<br>騎手<br>オッズ</th>${horseRow}</tr>
            ${showAiRow ? `<tr><th class="spaia-row-label">AI評価<br>指数/EV</th>${aiRow}</tr>` : ''}
            ${pastRowsHtml}
            <tr><th class="spaia-row-label">確定結果</th>${resRow}</tr>
          </tbody>
        </table>
      </div>
    `;
  }

  function renderRaceDetail() {
    const card = document.getElementById('raceDetailCard');
    const r = (state.data.races || []).find((x) => x.race_id === state.raceId);
    if (!r) {
      card.innerHTML = '<div class="empty-box">レースを選択してください。</div>';
      return;
    }

    const catLabel = r.category === 'JRA' ? '中央競馬 JRA' : '地方競馬（全14場）';
    let chipHtml = r.upcoming
      ? `<span class="status-chip chip-skip">発走前（${esc(r.post_time || '')}発走・15分前に自動公開）</span>`
      : '<span class="status-chip chip-pending">発走待ち（予想公開中）</span>';
    if (r.settled) {
      if (r.cancelled) {
        chipHtml = '<span class="status-chip chip-skip">🌧 開催中止（全額返還）</span>';
      } else if (r.invest === 0) {
        chipHtml = '<span class="status-chip chip-skip">⏸ 見送り（ケン）</span>';
      } else if (r.return > r.invest) {
        chipHtml = `<span class="status-chip chip-plus">🎯 プラス収支 ${fmtProfit(r.return - r.invest)}</span>`;
      } else if (r.hit) {
        chipHtml = `<span class="status-chip chip-torigami">✅ 的中（トリガミ ${fmtProfit(r.return - r.invest)}）</span>`;
      } else {
        chipHtml = `<span class="status-chip chip-miss">📝 不的中（-¥${r.invest}）</span>`;
      }
    }

    const top3Map = {};
    (r.top3 || []).forEach((num, i) => {
      top3Map[num] = i + 1;
    });

    const runners = [...(r.runners || [])];
    if (state.runnerSort === 'ai') {
      runners.sort((a, b) => (Number(b.ai_index) || 0) - (Number(a.ai_index) || 0));
    } else if (state.runnerSort === 'odds') {
      runners.sort((a, b) => (Number(a.odds) || 999) - (Number(b.odds) || 999));
    } else {
      runners.sort((a, b) => (parseInt(a.num, 10) || 99) - (parseInt(b.num, 10) || 99));
    }
    const umabashiraBody =
      runners.length > 0
        ? runners
            .map((h) => {
              const finishPos = top3Map[h.num];
              const trCls = [
                h.mark === '◎' ? 'row-honmei' : '',
                finishPos === 1 ? 'row-winner' : '',
              ]
                .filter(Boolean)
                .join(' ');
              const waku = Math.min(8, Math.max(1, Number(h.waku) || 1));
              const hasOdds = h.odds !== null && h.odds !== undefined && Number(h.odds) > 0 && Number(h.odds) !== 99.9 && Number(h.odds) < 9999;
              const oddsDisp = hasOdds ? `${Number(h.odds).toFixed(1)}倍` : '—';
              const popDisp = hasOdds && h.pop_rank && h.pop_rank < 90 ? `${h.pop_rank}人気` : '';
              const aiIdx = h.ai_index ? Number(h.ai_index).toFixed(1) : '—';
              const aiPct = h.ai_index ? Math.min(100, Math.max(10, Number(h.ai_index))) : 0;

              const tags = [];
              if (h.is_ana_pick) {
                const anaSub = (h.ana_reasons && h.ana_reasons[0]) ? ` ${esc(h.ana_reasons[0])}` : '';
                tags.push(`<span class="htag htag-ana" title="${esc((h.ana_reasons || []).join(' / '))}">穴AI${anaSub}</span>`);
              }
              if (h.is_jra_drop) tags.push('<span class="htag htag-jra">JRA転入</span>');
              if (h.has_pace) tags.push('<span class="htag htag-pace">先行力◎</span>');
              if (h.has_close) tags.push('<span class="htag htag-close">前走接戦</span>');

              const pasts = h.pasts || [];
              const pastCells = [0, 1, 2, 3].map((i) => renderPastCell(pasts[i])).join('');
              const finStr = h.finish_pos || (r.finish_positions || {})[h.num] || (finishPos ? String(finishPos) : '');
              const finNum = /^\d+$/.test(String(finStr)) ? parseInt(finStr, 10) : null;
              let resCell = '<span style="color:#cbd5e1;">—</span>';
              if (r.cancelled) {
                resCell = '<span style="color:#64748b;font-size:11px;font-weight:700;">中止</span>';
              } else if (finNum && finNum <= 3) {
                resCell = `<span class="res-badge res-${finNum}">${finNum}着</span>`;
              } else if (finNum) {
                resCell = `<span style="color:#334155;font-weight:800;">${finNum}着</span>`;
              } else if (finStr) {
                resCell = `<span style="color:#94a3b8;font-size:11px;">${esc(finStr)}</span>`;
              } else if (r.settled) {
                resCell = '<span style="color:#94a3b8;">着外</span>';
              }

              return `
                <tr class="${trCls}">
                  <td style="text-align:center;"><span class="waku-badge waku-${waku}">${waku}</span></td>
                  <td class="umaban-cell">${esc(h.num)}</td>
                  <td class="mark-cell mark-${esc(h.mark)}">${esc(h.mark || '')}</td>
                  <td class="ai-cell">
                    <div class="ai-num ${h.ai_rank === 1 ? 'top1' : ''}">${aiIdx}</div>
                    <div class="ai-bar"><i style="width:${aiPct}%;"></i></div>
                  </td>
                  <td class="horse-cell">
                    <span class="horse-name">${esc(h.name)}</span>
                    <div class="horse-sub">
                      ${h.sex_age ? `<span>${esc(h.sex_age)}</span>` : ''}
                      ${h.kinryo ? `<span>${esc(h.kinryo)}kg</span>` : ''}
                      ${h.jockey ? `<span>${esc(h.jockey)}</span>` : ''}
                      ${h.horse_weight ? `<span>${esc(h.horse_weight)}</span>` : ''}
                    </div>
                    ${tags.length ? `<div class="horse-tags">${tags.join('')}</div>` : ''}
                  </td>
                  <td class="odds-cell">
                    <span class="odds-val">${oddsDisp}</span>
                    ${popDisp ? `<span class="pop-val">${esc(popDisp)}</span>` : ''}
                  </td>
                  ${pastCells}
                  <td style="text-align:center;">${resCell}</td>
                </tr>`;
            })
            .join('')
        : '<tr><td colspan="11" class="empty-box">このレースの出馬表データはまだ記録されていません。</td></tr>';

    const partialBanner =
      !r.has_full_runners && runners.length > 0
        ? '<div class="partial-note">※ この過去レースはシステム拡張前の記録のため、AI注目4頭（◎○▲△）の抜粋馬柱を表示しています。以降の自動取得レースは全出走馬のフル馬柱が表示されます。</div>'
        : '';

    const picksHtml =
      (r.picks || []).length > 0
        ? `<div class="picks-grid">
            ${r.picks
              .map(
                (p) => `
              <div class="pick-card ${p.mark === '◎' ? 'honmei' : ''}">
                <div class="pick-card-top">
                  <span class="pick-card-mark mark-${esc(p.mark)}">${esc(p.mark)}</span>
                  <span class="pick-card-num">${esc(p.num)}</span>
                  <span class="pick-card-name">${esc(p.horse)}</span>
                </div>
                <div class="pick-card-note">${esc(p.note)}</div>
              </div>`
              )
              .join('')}
           </div>`
        : '<div class="partial-note">印の個別コメントは未記録の初期レースです。</div>';

    function checkTicketHit(btype, numsStr, top3) {
      if (!r.settled || !Array.isArray(top3) || top3.length < 2) return false;
      const pad = (x) => String(x || '').replace(/[^\d]/g, '').padStart(2, '0');
      const w1 = pad(top3[0]);
      const w2 = pad(top3[1]);
      const w3 = top3.length >= 3 ? pad(top3[2]) : '';
      const top2Set = new Set([w1, w2]);
      const top3Set = new Set([w1, w2, w3].filter((x) => x && x !== '00'));

      // 流し表記（例: 10-01,08 / 10-01-08,05 / ◎10）を個別組み合わせへ展開
      const clean = String(numsStr || '').replace(/[◎○▲△☆]/g, '').trim();
      const segs = clean.split('-').map((sg) => sg.split(',').map(pad).filter((x) => x && x !== '00'));

      if (btype === '単勝') {
        return (segs[0] || []).includes(w1);
      }
      if (btype === '馬連' && segs.length === 2) {
        for (const a of segs[0]) {
          for (const b of segs[1]) {
            if (a !== b && top2Set.has(a) && top2Set.has(b)) return true;
          }
        }
        return false;
      }
      if (btype === '馬単' && segs.length === 2) {
        for (const a of segs[0]) {
          for (const b of segs[1]) {
            if (a === w1 && b === w2) return true;
          }
        }
        return false;
      }
      if (btype === 'ワイド' && segs.length === 2) {
        for (const a of segs[0]) {
          for (const b of segs[1]) {
            if (a !== b && top3Set.has(a) && top3Set.has(b)) return true;
          }
        }
        return false;
      }
      if (btype === '3連複' && segs.length === 3 && top3Set.size === 3) {
        for (const a of segs[0]) {
          for (const b of segs[1]) {
            for (const c of segs[2]) {
              const s3 = new Set([a, b, c]);
              if (s3.size === 3 && top3Set.has(a) && top3Set.has(b) && top3Set.has(c)) return true;
            }
          }
        }
        return false;
      }
      if (btype === '3連単' && segs.length === 3) {
        return (segs[0] || []).includes(w1) && (segs[1] || []).includes(w2) && (segs[2] || []).includes(w3);
      }
      return false;
    }

    // 馬番→馬名マップ（カードや払戻表に馬名を添えるため）
    const nameByNum = {};
    (r.runners || []).forEach((h) => {
      const k = String(h.num || '').padStart(2, '0');
      if (k && h.name) nameByNum[k] = h.name;
    });
    (r.picks || []).forEach((p) => {
      const k = String(p.num || '').padStart(2, '0');
      if (k && p.name && !nameByNum[k]) nameByNum[k] = p.name;
    });

    function resolveHorseNamesForTicket(btype, numsStr) {
      if (btype === '枠連' || btype === '枠単') return '';
      const clean = String(numsStr || '').replace(/[◎○▲△☆]/g, '').trim();
      const segs = clean.split('-').map((sg) =>
        sg
          .split(',')
          .map((x) => String(x || '').replace(/[^\d]/g, '').padStart(2, '0'))
          .filter((x) => x && x !== '00')
      );
      const shortName = (num) => {
        const nm = nameByNum[num];
        return nm || '';
      };
      if (btype === '単勝') {
        return shortName((segs[0] || [])[0]);
      }
      if (segs.length === 2) {
        const left = (segs[0] || []).map((n) => shortName(n)).filter(Boolean).join(',');
        const right = (segs[1] || []).map((n) => shortName(n)).filter(Boolean).join('・');
        if (left && right) return `${left} × ${right}`;
      }
      if (segs.length === 3) {
        const flat = [...new Set(segs.flat())].map((n) => shortName(n)).filter(Boolean);
        if (flat.length) return flat.join('・');
      }
      return '';
    }

    function renderOfficialPayoutTable(payouts) {
      if (!payouts || typeof payouts !== 'object') return '';
      const defs = [
        { key: 'tansho', label: '単勝', cls: 'tan', ordered: false, isSingle: true },
        { key: 'fukusho', label: '複勝', cls: 'fuku', ordered: false, isSingle: true },
        { key: 'wakuren', label: '枠連', cls: 'waku', ordered: false, isWaku: true },
        { key: 'wakutan', label: '枠単', cls: 'waku', ordered: true, isWaku: true },
        { key: 'umaren', label: '馬連', cls: 'uma', ordered: false },
        { key: 'umatan', label: '馬単', cls: 'uma', ordered: true },
        { key: 'wide', label: 'ワイド', cls: 'wide', ordered: false },
        { key: 'sanrenpuku', label: '3連複', cls: 'san', ordered: false },
        { key: 'sanrentan', label: '3連単', cls: 'san', ordered: true },
      ];
      const rows = [];
      for (const d of defs) {
        const mp = payouts[d.key];
        if (!mp || typeof mp !== 'object') continue;
        const entries = Object.entries(mp).filter(([, v]) => Number(v) > 0);
        if (!entries.length) continue;
        entries.forEach(([combo, yen], idx) => {
          const dispCombo = d.ordered ? combo.replace(/-/g, '→') : combo;
          let nmHint = '';
          if (d.isSingle) {
            const nm = nameByNum[String(combo).padStart(2, '0')];
            if (nm) nmHint = `<span class="po-hname">${esc(nm)}</span>`;
          }
          rows.push(`
            <tr>
              ${idx === 0 ? `<th rowspan="${entries.length}" class="po-th ${d.cls}">${esc(d.label)}</th>` : ''}
              <td class="po-combo"><strong>${esc(dispCombo)}</strong>${nmHint}</td>
              <td class="po-yen">${Number(yen).toLocaleString('ja-JP')}円</td>
            </tr>
          `);
        });
      }
      if (!rows.length) return '';
      return `
        <div class="payout-table-box">
          <div class="payout-table-head">💰 公式払戻金一覧（100円あたり）</div>
          <table class="payout-table">
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>`;
    }

    function renderTicketCardsFromText(rawText, hitsArr, isRef) {
      const s = String(rawText || '').trim();
      if (!s || s === '未記録') return `<div class="bet-text">${esc(s || '未記録')}</div>`;
      if (!/(単勝|馬連|馬単|ワイド|3連複|3連単|枠連)/.test(s)) {
        return `<div class="bet-text">${esc(s)}</div>`;
      }
      let headerNote = '';
      let body = s;
      const pipeIdx = body.indexOf('｜');
      if (pipeIdx >= 0 && /(合計|【)/.test(body.slice(0, pipeIdx))) {
        headerNote = body.slice(0, pipeIdx).trim();
        body = body.slice(pipeIdx + 1).trim();
      } else {
        const mHead = body.match(/^(【[^】]+】)\s*(.*)$/);
        if (mHead) {
          headerNote = mHead[1];
          body = mHead[2];
        }
      }
      const parts = body.split(/\s*[／/]\s*/).filter(Boolean);
      const hitJoined = (hitsArr || []).join(' ');
      const cards = [];
      for (const part of parts) {
        const m = part.match(/^(単勝|馬連|馬単|ワイド|3連複|3連単|枠連)\s*([^\s（(：:]+)(?:[：:]\s*(¥[\d,]+)|[（(](¥[\d,]+)[）)])?/);
        if (!m) continue;
        const btype = m[1];
        const nums = m[2];
        const yen = m[3] || m[4] || (isRef ? '参考' : '');
        const clsMap = { 単勝: 'tan', 馬連: 'uma', 馬単: 'uma', ワイド: 'wide', '3連複': 'san', '3連単': 'san', 枠連: 'waku' };
        const tCls = clsMap[btype] || 'tan';
        const isHit =
          checkTicketHit(btype, nums, r.top3) ||
          (!isRef && hitJoined && hitJoined.includes(btype) && hitJoined.includes(nums.replace(/^◎/, '')));
        const hNames = resolveHorseNamesForTicket(btype, nums);
        cards.push(`
          <div class="bt-card ${tCls} ${isHit ? 'is-hit' : ''} ${isRef ? 'is-ref' : ''}">
            <div class="bt-card-top">
              <span class="bt-type ${tCls}">${esc(btype)}</span>
              ${isHit ? `<span class="bt-hit-badge">🎯 的中${yen && yen !== '参考' ? ' ' + esc(yen) : ''}</span>` : yen ? `<span class="bt-yen">${esc(yen)}</span>` : ''}
            </div>
            <div class="bt-nums">${esc(nums)}</div>
            ${hNames ? `<div class="bt-hnames">${esc(hNames)}</div>` : ''}
          </div>
        `);
      }
      if (!cards.length) {
        return `<div class="bet-text">${esc(s)}</div>`;
      }
      return `
        ${headerNote ? `<div class="bt-head-note">${esc(headerNote)}</div>` : ''}
        <div class="bt-cards-grid">${cards.join('')}</div>
      `;
    }

    const profit = (r.return || 0) - (r.invest || 0);
    const isSkipRace = (r.settled && !r.cancelled && r.invest === 0) || (r.bet_plan && (r.bet_plan.includes('見送り') || r.bet_plan.includes('先行公開')));
    const betText = r.bet_plan || r.bet_plan_fallback || '未記録';
    const betCardsHtml = isSkipRace
      ? `<div class="bt-skip-msg">${esc(betText)}</div>`
      : renderTicketCardsFromText(betText, r.hits || [], false);
    let refFormationHtml = '';
    if (isSkipRace && (r.picks || []).length >= 3) {
      const nums = r.picks.map((p) => p.num);
      const [n1, n2, n3, n4] = nums;
      const refStr = n4
        ? `単勝 ◎${n1} ／ 馬連 ${n1}-${n2},${n3} ／ ワイド ${n1}-${n4} ／ 3連複 ${n1}-${n2}-${n3},${n4}`
        : `単勝 ◎${n1} ／ 馬連 ${n1}-${n2},${n3} ／ 3連複 ${n1}-${n2}-${n3}`;
      refFormationHtml = `
        <div class="ref-formation-box">
          <div class="ref-formation-head">観戦用・参考フォーメーション<span>（投資¥0・収支集計外）</span></div>
          ${renderTicketCardsFromText(refStr, [], true)}
          <div class="ref-formation-note">※期待値(EV)基準未達または先行公開中のため公式馬券購入は見送り（¥0）です。AI印の参考としてご覧ください。</div>
        </div>`;
    }
    const payoutTableHtml = r.settled && !r.cancelled ? renderOfficialPayoutTable(r.payouts) : '';
    const resultBlock = r.settled
      ? r.cancelled
        ? '<div style="font-size:13px;color:#64748b;">悪天候等により開催中止（全額返還）となりました。</div>'
        : r.invest === 0
        ? `
          <div class="result-summary-line">
            <span>確定着順：${(r.top3 || []).map((n) => `<strong>${esc(n)}</strong>${nameByNum[String(n).padStart(2, '0')] ? `<small class="res-hname"> ${esc(nameByNum[String(n).padStart(2, '0')].slice(0, 6))}</small>` : ''}`).join(' → ')}</span>
            <span style="color:#64748b;">見送り（投資 ¥0）</span>
          </div>
          <div style="margin-top:6px;font-size:12px;color:#64748b;">期待値基準未達のため参戦見送り（収支±¥0）</div>
          ${payoutTableHtml}
        `
        : `
          <div class="result-summary-line">
            <span>確定着順：${(r.top3 || []).map((n) => `<strong>${esc(n)}</strong>${nameByNum[String(n).padStart(2, '0')] ? `<small class="res-hname"> ${esc(nameByNum[String(n).padStart(2, '0')].slice(0, 6))}</small>` : ''}`).join(' → ')}</span>
            <span>払戻 ${fmtYen(r.return)} <span class="${profit >= 0 ? 'pos-txt' : 'neg-txt'}">(${fmtProfit(profit)})</span></span>
          </div>
          ${r.hits && r.hits.length ? `<div class="hit-list">✅ ${esc(r.hits.join(' ／ '))}</div>` : '<div style="margin-top:6px;font-size:12px;color:#64748b;">不的中（払戻 ¥0）</div>'}
          ${payoutTableHtml}
        `
      : '<div style="font-size:13px;color:#64748b;">確定待ち（発走後に公式払戻金から自動精算されます）</div>';

    const spaiaVerticalHtml = renderSpaiaVerticalBoard(r, runners, top3Map);

    const cp = r.challenge_pick || {};
    let challengeBannerHtml = '';
    const chResTxt =
      r.settled && cp.stake
        ? ` → ${cp.return > 0 ? `🎯 払戻 ${fmtYen(cp.return)}` : '不的中（払戻 ¥0）'}（残高 ${fmtYen(cp.balance_after)}）`
        : '';
    if (cp.mode === 'challenge_only') {
      challengeBannerHtml = `
        <div class="race-ch-banner is-challenge-only is-card-layout">
          <div class="race-ch-top">
            <span class="race-ch-tag">🔥 5,000円チャレンジ 買い目</span>
            ${chResTxt ? `<strong class="race-ch-res">${esc(chResTxt.replace(/^\s*→\s*/, ''))}</strong>` : ''}
            <span class="race-ch-note">（通常予想は見送り ¥0 ／ チャレンジ専用で参戦）</span>
          </div>
          ${renderTicketCardsFromText(cp.label || '', [], false)}
        </div>`;
    } else if (cp.mode === 'normal') {
      challengeBannerHtml = `
        <div class="race-ch-banner is-normal">
          <span class="race-ch-tag">🔥 5,000円チャレンジ対象</span>
          <strong>${esc(cp.label)}${esc(chResTxt)}</strong>
        </div>`;
    } else if (cp.mode === 'pending' && r.preliminary) {
      challengeBannerHtml = `
        <div class="race-ch-banner is-skip">
          <span class="race-ch-tag">出馬表 先行公開中</span>
          <span>${esc(cp.label)}</span>
        </div>`;
    } else if (cp.mode === 'skip' && !r.upcoming) {
      challengeBannerHtml = `
        <div class="race-ch-banner is-skip">
          <span class="race-ch-tag">🛡️ 完全見送り（ケン）</span>
          <span>${esc(cp.label)}</span>
        </div>`;
    }

    const crHead = r.confidence_rank || { rank: '見', label: '見送り', cls: 'skip' };

    // === SPAIA風 レース概要ヘッダー（荒れ/ペース予想・SVGコース図・本日の傾向・タグ/メモ） ===
    const _parseCourse = (rc) => {
      const raw = String(rc.course || '');
      const mSurf = raw.match(/(芝|ダート|ダ)\s*(\d{3,4})m?/);
      const surface = mSurf ? (mSurf[1] === '芝' ? '芝' : 'ダ') : (String(rc.category || '').toUpperCase() === 'NAR' ? 'ダ' : '芝');
      const distance = mSurf ? Number(mSurf[2]) : (Number(rc.distance) || 1400);
      let turn = '右';
      if (raw.includes('左')) turn = '左';
      else if (raw.includes('直')) turn = '直';
      else if (['東京', '中京', '新潟', '盛岡', '浦和', '船橋', '川崎', '水沢'].includes(rc.track)) turn = '左';
      const isOuter = raw.includes('外');
      const mGoing = raw.match(/(良|稍重|稍|重|不良)/);
      const going = mGoing ? mGoing[1] : (rc.going || '—');
      return { surface, distance, turn, isOuter, going };
    };
    const ci = _parseCourse(r);
    const probsSorted = runners.map((h) => Number(h.pred_win_prob || 0)).filter((p) => p > 0).sort((a, b) => b - a);
    const pTop1 = probsSorted[0] || 0;
    const pTop2 = probsSorted[1] || 0;
    const pTop3Sum = (probsSorted[0] || 0) + (probsSorted[1] || 0) + (probsSorted[2] || 0);
    let chaosPred = { label: '標準', sub: '中穴警戒', cls: 'is-mid' };
    if (probsSorted.length >= 3) {
      if (pTop1 >= 0.36 || (pTop1 >= 0.28 && pTop1 - pTop2 >= 0.14)) chaosPred = { label: '堅実', sub: '上位信頼', cls: 'is-calm' };
      else if (pTop1 <= 0.19 || pTop3Sum <= 0.48) chaosPred = { label: '波乱含み', sub: '穴馬注意', cls: 'is-wild' };
      else chaosPred = { label: '中波乱', sub: 'ヒモ荒れ', cls: 'is-mid' };
    }
    const paceCnt = runners.filter((h) => h.has_pace).length;
    const paceRatio = runners.length ? paceCnt / runners.length : 0;
    let pacePred = { label: 'ミドル', sub: '平均流れ', cls: 'is-mid' };
    if (runners.length >= 4) {
      if (paceCnt >= 4 || paceRatio >= 0.34) pacePred = { label: 'ハイ', sub: '差し警戒', cls: 'is-wild' };
      else if (paceCnt <= 1 || paceRatio <= 0.14) pacePred = { label: 'スロー', sub: '前残り注意', cls: 'is-calm' };
    }
    const isTurf = ci.surface === '芝';
    const isLeftTurn = ci.turn === '左';
    const svgTrackCol = isTurf ? '#16a34a' : '#b45309';
    const svgTrackLight = isTurf ? '#bbf7d0' : '#fde68a';
    const svgDirTxt = isLeftTurn ? '↺ 左回り' : (ci.turn === '直' ? '→ 直線' : '↻ 右回り');
    const sPos = isLeftTurn ? { x: 162, y: 86 } : { x: 46, y: 86 };
    const gPos = isLeftTurn ? { x: 96, y: 86 } : { x: 112, y: 86 };
    const hiPath = isLeftTurn ? 'M 158 86 L 96 86' : 'M 50 86 L 112 86';
    const courseSvgHtml = `
      <div class="rp-course-diagram" aria-label="コース図">
        <svg viewBox="0 0 208 112" width="182" height="98" role="img">
          <rect x="2" y="2" width="204" height="108" rx="10" fill="#f8fafc" stroke="#e2e8f0" />
          <rect x="24" y="18" width="160" height="68" rx="34" fill="none" stroke="${svgTrackLight}" stroke-width="11" />
          <rect x="24" y="18" width="160" height="68" rx="34" fill="none" stroke="${svgTrackCol}" stroke-width="5.5" />
          <rect x="40" y="30" width="128" height="44" rx="22" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4 3" />
          <path d="${hiPath}" stroke="#7c3aed" stroke-width="6.5" stroke-linecap="round" />
          <circle cx="${sPos.x}" cy="${sPos.y}" r="8.5" fill="#111827" />
          <text x="${sPos.x}" y="${sPos.y + 3.5}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="800">S</text>
          <circle cx="${gPos.x}" cy="${gPos.y}" r="8.5" fill="#dc2626" />
          <text x="${gPos.x}" y="${gPos.y + 3.5}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="800">G</text>
          <text x="104" y="49" text-anchor="middle" fill="#0f172a" font-size="12" font-weight="800">${esc(ci.surface)}${esc(ci.distance)}m</text>
          <text x="104" y="64" text-anchor="middle" fill="#475569" font-size="10" font-weight="700">${esc(svgDirTxt)}${ci.isOuter ? '・外' : ''}</text>
        </svg>
      </div>`;

    const sameTrackSettled = (state.data.races || [])
      .filter((x) => x.ymd === r.ymd && x.track === r.track && x.settled && !x.cancelled)
      .sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0));
    let todayTrendInnerHtml = `<div class="rp-trend-empty">本日（${esc(r.track)}）の確定レースはまだありません。1R確定後から当日の枠・人気傾向を自動集計します。</div>`;
    if (sameTrackSettled.length) {
      let inW = 0;
      let outW = 0;
      const chips = sameTrackSettled.map((sr) => {
        const w1 = Array.isArray(sr.top3) && sr.top3.length ? String(sr.top3[0]).padStart(2, '0') : '—';
        const wn = Number(w1) || 0;
        const fs = (sr.runners || []).length || 12;
        if (wn > 0) { if (wn <= Math.ceil(fs / 2)) inW += 1; else outW += 1; }
        return `<span class="rp-trend-chip"><b>${esc(sr.race_num)}</b> 1着 ${esc(w1)}番</span>`;
      }).join('');
      const bTxt = inW > outW ? `内〜中枠優勢（内${inW}勝 vs 外${outW}勝）` : (outW > inW ? `外枠優勢（外${outW}勝 vs 内${inW}勝）` : `内外フラット（内${inW}勝 / 外${outW}勝）`);
      todayTrendInnerHtml = `<div><strong>本日の${esc(r.track)}傾向（確定${sameTrackSettled.length}R）：</strong>${esc(bTxt)}</div><div class="rp-trend-chips">${chips}</div>`;
    }

    const sameCondRaces = (state.data.races || []).filter((x) => {
      if (!x.settled || x.cancelled || x.track !== r.track) return false;
      const xci = _parseCourse(x);
      return xci.surface === ci.surface && xci.distance === ci.distance;
    });
    const distNote = ci.distance <= 1300
      ? '短距離戦：スタートのダッシュ力と先行ポジションが重要。'
      : ci.distance >= 1800
        ? '中長距離戦：折り合いと終いの持続力・コーナーワークが鍵。'
        : 'マイル〜中距離戦：ペース配分と直線の伸び脚のバランスが問われる条件。';
    let courseTrendInnerHtml = `<div><strong>${esc(r.track)} ${esc(ci.surface)}${esc(ci.distance)}m 傾向：</strong>${esc(distNote)}</div>`;
    if (sameCondRaces.length) {
      let favW = 0;
      let aiT3 = 0;
      sameCondRaces.forEach((sr) => {
        const t3 = (sr.top3 || []).map((x) => String(x).padStart(2, '0'));
        const hm = sr.picks && sr.picks[0] ? String(sr.picks[0].num || '').padStart(2, '0') : '';
        if (hm && t3.includes(hm)) aiT3 += 1;
        const fv = (sr.runners || []).find((h) => Number(h.pop || h.pop_rank) === 1);
        if (fv && t3[0] === String(fv.num || '').padStart(2, '0')) favW += 1;
      });
      courseTrendInnerHtml = `
        <div><strong>${esc(r.track)} ${esc(ci.surface)}${esc(ci.distance)}m（当ラボ集計 ${sameCondRaces.length}R）：</strong>${esc(distNote)}</div>
        <div class="rp-trend-chips">
          <span class="rp-trend-chip">AI◎ 3着内率 <b>${Math.round((aiT3 / sameCondRaces.length) * 100)}%</b> (${aiT3}/${sameCondRaces.length}R)</span>
          <span class="rp-trend-chip">1番人気 勝率 <b>${Math.round((favW / sameCondRaces.length) * 100)}%</b> (${favW}/${sameCondRaces.length}R)</span>
        </div>`;
    }

    let modalSavedMemo = {};
    try {
      modalSavedMemo = (JSON.parse(localStorage.getItem('k18_race_memo_v1') || '{}') || {})[r.race_id] || {};
    } catch {}

    card.innerHTML = `
      <div class="rp-spaia-hero" style="margin-bottom:12px;">
        <div class="rp-spaia-grid">
          <div class="rp-spaia-left">
            <div class="rp-race-head-row">
              <div class="rp-rnum-badge ${r.category === 'NAR' ? 'is-nar' : 'is-jra'}">${esc(r.race_num)}</div>
              <div class="rp-race-title-wrap">
                <div class="rp-title-line">
                  <h2 class="rp-title">${esc(r.race_name)}</h2>
                  <span class="tag-cat ${r.category === 'NAR' ? 'nar' : ''}">${catLabel}</span>
                  <span class="rank-badge-lg r-${esc(crHead.cls)}">予想度 ${esc(String(crHead.label || '').replace('S（激アツ勝負）', 'S（期待値上位）').replace('A（勝負レース）', 'A（EV基準クリア）').replace('A（チャレンジ強）', 'A（EV基準クリア）').replace('B（チャレンジ枠）', 'B（条件付き）'))}</span>
                </div>
                <div class="rp-cond-line">
                  <span class="rp-post-time">${esc(r.post_time ? r.post_time + '発走' : '')}</span>
                  <span class="rp-surf-pill ${isTurf ? 'is-turf' : 'is-dirt'}">${esc(ci.surface)}</span>
                  <strong>${esc(ci.distance)}m</strong>
                  <span class="rp-cond-sub">(${esc(ci.turn)}${ci.isOuter ? '・外' : ''})</span>
                  <span class="rp-cond-sep">｜</span>
                  <span>${runners.length}頭立て</span>
                  <span class="rp-cond-sep">｜</span>
                  <span>馬場：${esc(ci.going)}</span>
                  <span class="rp-cond-sep">｜</span>
                  <span>${esc(r.date || '')}</span>
                </div>
              </div>
            </div>
            <div class="rp-memo-bar">
              <div class="rp-tag-group">
                <span class="rp-memo-lbl">レースタグ</span>
                ${['自信あり', '自信なし', '見送り'].map((tg) => `
                  <button type="button" class="rp-tag-btn ${modalSavedMemo.tag === tg ? 'active' : ''}" data-modal-tag="${esc(tg)}">${esc(tg)}</button>
                `).join('')}
              </div>
              <div class="rp-memo-input-wrap">
                <span class="rp-memo-lbl">レースメモ</span>
                <input type="text" class="rp-memo-input" id="modalMemoInput" placeholder="自分用メモを入力（自動保存）" value="${esc(modalSavedMemo.memo || '')}" />
              </div>
            </div>
          </div>
          <div class="rp-spaia-right">
            <div class="rp-right-top">
              <div class="rp-trend-btns">
                <button type="button" class="rp-dark-btn" data-modal-trend="today">本日の傾向 &gt;</button>
                <button type="button" class="rp-dark-btn" data-modal-trend="course">コース傾向 &gt;</button>
              </div>
              <div class="rp-mini-preds">
                <div class="rp-mini-pred-card ${chaosPred.cls}">
                  <span class="rp-mini-pred-lbl">荒れ予想</span>
                  <strong>${esc(chaosPred.label)}</strong>
                  <small>${esc(chaosPred.sub)}</small>
                </div>
                <div class="rp-mini-pred-card ${pacePred.cls}">
                  <span class="rp-mini-pred-lbl">ペース予想</span>
                  <strong>${esc(pacePred.label)}</strong>
                  <small>${esc(pacePred.sub)}</small>
                </div>
              </div>
            </div>
            ${courseSvgHtml}
          </div>
        </div>
        <div class="rp-trend-panel" id="modalTrendToday" hidden>${todayTrendInnerHtml}</div>
        <div class="rp-trend-panel" id="modalTrendCourse" hidden>${courseTrendInnerHtml}</div>
        <div class="rp-hero-foot" style="margin-top:10px;padding-top:10px;">
          ${chipHtml}
        </div>
      </div>
      ${challengeBannerHtml}

      <div class="view-tabs" role="tablist">
        <button type="button" class="view-tab ${state.viewTab === 'umabashira' ? 'active' : ''}" data-vtab="umabashira">出馬表・AI馬柱</button>
        <button type="button" class="view-tab ${state.viewTab === 'matrix' ? 'active' : ''}" data-vtab="matrix">AI予想マトリクス</button>
        <button type="button" class="view-tab ${state.viewTab === 'prediction' ? 'active' : ''}" data-vtab="prediction">AI予想・買い目・結果検証</button>
      </div>

      <div class="tab-pane">
        ${
          state.viewTab === 'matrix'
            ? '<div id="modalAiMatrixWrap"></div>'
            : state.viewTab === 'umabashira'
            ? `${partialBanner}
               <div class="spaia-toolbar">
                 <div class="spaia-tool-left">
                   <div class="sort-group" role="group" aria-label="表示形式">
                     <span class="sort-label">形式:</span>
                     <button type="button" class="sort-btn ${state.boardLayout === 'vertical' ? 'active' : ''}" data-layout="vertical">新聞馬柱（縦）</button>
                     <button type="button" class="sort-btn ${state.boardLayout === 'horizontal' ? 'active' : ''}" data-layout="horizontal">一覧表（横）</button>
                   </div>
                   ${
                     state.boardLayout === 'vertical'
                       ? `<div class="sort-group" role="group" aria-label="カスタム表示">
                            <span class="sort-label">カスタム:</span>
                            <button type="button" class="sort-btn ${state.boardPreset === 'all' ? 'active' : ''}" data-preset="all">標準</button>
                            <button type="button" class="sort-btn ${state.boardPreset === 'ai' ? 'active' : ''}" data-preset="ai">AI重視</button>
                            <button type="button" class="sort-btn ${state.boardPreset === 'past' ? 'active' : ''}" data-preset="past">過去走重視</button>
                          </div>`
                       : ''
                   }
                 </div>
                 <div class="spaia-tool-right">
                   <div class="sort-group" role="group" aria-label="馬柱の並び替え">
                     <span class="sort-label">並び:</span>
                     <button type="button" class="sort-btn ${state.runnerSort === 'num' ? 'active' : ''}" data-sort="num">馬番順</button>
                     <button type="button" class="sort-btn ${state.runnerSort === 'ai' ? 'active' : ''}" data-sort="ai">AI指数順</button>
                     <button type="button" class="sort-btn ${state.runnerSort === 'odds' ? 'active' : ''}" data-sort="odds">人気順</button>
                   </div>
                   <span style="font-size:12px;color:#5b6b82;font-weight:700;">出走 ${runners.length}頭</span>
                 </div>
               </div>
               ${
                 state.boardLayout === 'vertical'
                   ? spaiaVerticalHtml
                   : `<div class="umabashira-wrap">
                        <table class="umabashira">
                          <thead>
                            <tr>
                              <th>枠</th>
                              <th>番</th>
                              <th>印</th>
                              <th>AI指数</th>
                              <th style="text-align:left;padding-left:10px;">馬名 / 騎手 / 特徴</th>
                              <th>オッズ</th>
                              <th>前走</th>
                              <th>2走前</th>
                              <th>3走前</th>
                              <th>4走前</th>
                              <th>結果</th>
                            </tr>
                          </thead>
                          <tbody>${umabashiraBody}</tbody>
                        </table>
                      </div>`
               }`
            : `${picksHtml}
               <div class="bet-result-split">
                 <div class="info-panel">
                   <h4>AI推奨買い目（公式集計対象）</h4>
                   ${betCardsHtml}
                   ${refFormationHtml}
                 </div>
                 <div class="info-panel">
                   <h4>確定結果・収支</h4>
                   ${resultBlock}
                 </div>
               </div>`
        }
      </div>
    `;

    card.querySelectorAll('.view-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewTab = btn.dataset.vtab;
        renderRaceDetail();
      });
    });

    card.querySelectorAll('[data-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.boardLayout = btn.dataset.layout;
        renderRaceDetail();
      });
    });

    card.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.boardPreset = btn.dataset.preset;
        renderRaceDetail();
      });
    });

    card.querySelectorAll('[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.runnerSort = btn.dataset.sort;
        renderRaceDetail();
      });
    });

    card.querySelectorAll('.sp-my-btn[data-my-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const num = btn.dataset.myNum;
        const cur = (loadMyMarks()[r.race_id] || {})[num] || '';
        const nextIdx = (MY_MARKS.indexOf(cur) + 1) % MY_MARKS.length;
        saveMyMark(r.race_id, num, MY_MARKS[nextIdx]);
        renderRaceDetail();
      });
    });

    // SPAIA風モーダルヘッダー：本日の傾向 / コース傾向 トグル
    card.querySelectorAll('[data-modal-trend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.modalTrend;
        const pToday = card.querySelector('#modalTrendToday');
        const pCourse = card.querySelector('#modalTrendCourse');
        const targetEl = kind === 'today' ? pToday : pCourse;
        const otherEl = kind === 'today' ? pCourse : pToday;
        if (otherEl) otherEl.hidden = true;
        if (targetEl) targetEl.hidden = !targetEl.hidden;
        card.querySelectorAll('[data-modal-trend]').forEach((b) => {
          b.classList.toggle('active', Boolean(b === btn && targetEl && !targetEl.hidden));
        });
      });
    });

    // SPAIA風モーダルヘッダー：レースタグ＆メモ（専用ページと共通localStorage保存）
    const _saveModalMemo = (patch) => {
      try {
        const st = JSON.parse(localStorage.getItem('k18_race_memo_v1') || '{}') || {};
        st[r.race_id] = { ...(st[r.race_id] || {}), ...patch };
        localStorage.setItem('k18_race_memo_v1', JSON.stringify(st));
      } catch {}
    };
    card.querySelectorAll('[data-modal-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tg = btn.dataset.modalTag;
        const isAct = btn.classList.contains('active');
        card.querySelectorAll('[data-modal-tag]').forEach((b) => b.classList.remove('active'));
        if (!isAct) {
          btn.classList.add('active');
          _saveModalMemo({ tag: tg });
        } else {
          _saveModalMemo({ tag: '' });
        }
      });
    });
    card.querySelector('#modalMemoInput')?.addEventListener('input', (e) => {
      _saveModalMemo({ memo: e.target.value });
    });

    if (state.viewTab === 'matrix' && window.K18_AI_MATRIX) {
      const mWrap = card.querySelector('#modalAiMatrixWrap');
      if (mWrap) window.K18_AI_MATRIX.mount(mWrap, r);
    }
  }

  function renderChart() {
    const wrap = document.getElementById('roiChartWrap');
    const titleEl = document.getElementById('chartTitle');
    const points = state.chartMode === 'daily' ? state.data.daily_series : state.data.race_series;

    titleEl.textContent =
      state.chartMode === 'daily' ? '日別 累積回収率の推移（%）' : 'レース別 累積回収率の推移（%）';

    if (!points || points.length === 0) {
      wrap.innerHTML = '<div class="empty-box">確定データがありません。</div>';
      return;
    }

    const W = 780;
    const H = 220;
    const padL = 46;
    const padR = 20;
    const padT = 20;
    const padB = 32;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(130, ...points.map((p) => p.cum_roi + 15));

    const xOf = (i) =>
      points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
    const yOf = (v) => padT + plotH - (v / maxVal) * plotH;

    const polyPts = points.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.cum_roi).toFixed(1)}`).join(' ');
    const areaPts =
      points.length > 1
        ? `${xOf(0).toFixed(1)},${yOf(0).toFixed(1)} ${polyPts} ${xOf(points.length - 1).toFixed(1)},${yOf(0).toFixed(1)}`
        : '';

    const ticks = [...new Set([0, 50, 100, Math.round(maxVal / 50) * 50])].filter((v) => v <= maxVal);
    const gridLines = ticks
      .map(
        (t) => `
        <line x1="${padL}" y1="${yOf(t).toFixed(1)}" x2="${W - padR}" y2="${yOf(t).toFixed(1)}" stroke="#e2e8f0" stroke-width="1" />
        <text x="${padL - 8}" y="${(yOf(t) + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11">${t}%</text>`
      )
      .join('');

    const step = Math.max(1, Math.ceil(points.length / 8));
    const xLabels = points
      .map((p, i) =>
        i === points.length - 1 || (i % step === 0 && points.length - 1 - i >= Math.ceil(step * 0.7))
          ? `<text x="${xOf(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#64748b" font-size="11">${esc(p.label)}</text>`
          : ''
      )
      .join('');

    const dots = points
      .map((p, i) => {
        const fill = p.cum_roi >= 100 ? '#0f9d58' : '#d92d4a';
        return `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(p.cum_roi).toFixed(1)}" r="4" fill="${fill}" stroke="#fff" stroke-width="1.8"><title>${esc(p.tooltip)}</title></circle>`;
      })
      .join('');

    wrap.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}">
        <defs>
          <linearGradient id="areaRed" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#d92d4a" stop-opacity="0.22" />
            <stop offset="100%" stop-color="#d92d4a" stop-opacity="0.01" />
          </linearGradient>
        </defs>
        ${gridLines}
        <line x1="${padL}" y1="${yOf(100).toFixed(1)}" x2="${W - padR}" y2="${yOf(100).toFixed(1)}" stroke="#0f9d58" stroke-width="1.5" stroke-dasharray="5 4" />
        ${areaPts ? `<polygon points="${areaPts}" fill="url(#areaRed)" />` : ''}
        ${points.length > 1 ? `<polyline points="${polyPts}" fill="none" stroke="#d92d4a" stroke-width="2.5" stroke-linejoin="round" />` : ''}
        ${dots}
        ${xLabels}
      </svg>`;
  }

  function renderBars(containerId, items, isTrack) {
    const el = document.getElementById(containerId);
    if (!items || items.length === 0) {
      el.innerHTML = '<div class="empty-box">データなし</div>';
      return;
    }
    const maxRoi = Math.max(120, ...items.map((x) => x.roi));
    el.innerHTML = items
      .map((item) => {
        const pct = Math.min(100, (item.roi / maxRoi) * 100);
        const col = item.roi >= 100 ? '#0f9d58' : isTrack ? '#1a66d1' : '#d92d4a';
        const sub = isTrack
          ? `${item.hits}/${item.races}R的中（${fmtYen(item.invest)}→${fmtYen(item.return)}）`
          : `的中${item.hits}件（${fmtYen(item.invest)}→${fmtYen(item.return)}）`;
        return `
          <div>
            <div class="bar-row-top">
              <strong>${esc(item.name)}</strong>
              <span>${sub} <strong class="${item.roi >= 100 ? 'pos' : ''}">${item.roi.toFixed(1)}%</strong></span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pct.toFixed(1)}%;background:${col};"></div>
            </div>
          </div>`;
      })
      .join('');
  }

  function renderLedgerTable() {
    const catVal = document.getElementById('ledgerCatFilter')?.value || 'all';
    const statusVal = document.getElementById('ledgerStatusFilter').value;
    const q = document.getElementById('ledgerSearch').value.trim().toLowerCase();
    const tbody = document.getElementById('ledgerTbody');
    const pagBar = document.getElementById('ledgerPagination');

    const rows = [...(state.data.races || [])]
      .filter((r) => !r.upcoming)
      .sort((a, b) => (b.ymd + (b.post_time || '')).localeCompare(a.ymd + (a.post_time || '')))
      .filter((r) => {
        if (catVal !== 'all' && r.category !== catVal) return false;
        if (statusVal === 'plus' && !(r.settled && r.invest > 0 && r.return > r.invest)) return false;
        if (statusVal === 'hit' && !(r.settled && r.invest > 0 && r.hit)) return false;
        if (statusVal === 'miss' && !(r.settled && r.invest > 0 && !r.hit)) return false;
        if (statusVal === 'skip' && !(r.settled && r.invest === 0)) return false;
        if (statusVal === 'pending' && r.settled) return false;
        if (q) {
          const hay = [r.track, r.race_num, r.race_name, ...(r.picks || []).map((p) => p.horse)]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-box">条件に一致するレースがありません。</td></tr>';
      if (pagBar) pagBar.innerHTML = '<span>0件</span>';
      return;
    }

    const totalPages = Math.max(1, Math.ceil(rows.length / state.ledgerPageSize));
    if (state.ledgerPage > totalPages) state.ledgerPage = totalPages;
    const startIdx = (state.ledgerPage - 1) * state.ledgerPageSize;
    const pageRows = rows.slice(startIdx, startIdx + state.ledgerPageSize);

    tbody.innerHTML = pageRows
      .map((r) => {
        const honmei = (r.picks || []).find((p) => p.mark === '◎');
        const honmeiTxt = honmei ? `${honmei.num} ${honmei.horse}` : '—';
        const top3Txt = r.settled && r.top3?.length ? r.top3.join('-') : '—';
        const profit = (r.return || 0) - (r.invest || 0);
        let st = '<span class="status-chip chip-pending">発走待ち</span>';
        if (r.settled) {
          st =
            r.cancelled
              ? '<span class="status-chip chip-skip">中止（返還）</span>'
              : r.invest === 0
              ? '<span class="status-chip chip-skip">見送り</span>'
              : r.return > r.invest
              ? '<span class="status-chip chip-plus">プラス収支</span>'
              : r.hit
              ? '<span class="status-chip chip-torigami">的中</span>'
              : '<span class="status-chip chip-miss">不的中</span>';
        }
        return `
          <tr data-rid="${esc(r.race_id)}" class="${r.race_id === state.raceId ? 'selected-row' : ''}">
            <td>${esc(r.date)}</td>
            <td><strong>${esc(r.track)} ${esc(r.race_num)}</strong></td>
            <td>${esc(r.race_name)}</td>
            <td>${esc(honmeiTxt)}</td>
            <td>${esc(top3Txt)}</td>
            <td>${st}</td>
            <td class="num">${r.settled ? fmtYen(r.invest) : '—'}</td>
            <td class="num">${r.settled ? fmtYen(r.return) : '—'}</td>
            <td class="num ${r.settled && r.invest > 0 ? (profit >= 0 ? 'pos-txt' : 'neg-txt') : ''}">${r.settled ? fmtProfit(profit) : '—'}</td>
          </tr>`;
      })
      .join('');

    tbody.querySelectorAll('tr[data-rid]').forEach((tr) => {
      tr.addEventListener('click', () => {
        jumpToRace(tr.dataset.rid);
      });
    });

    if (pagBar) {
      const endNum = Math.min(rows.length, startIdx + state.ledgerPageSize);
      pagBar.innerHTML = `
        <span>全 ${rows.length}件中 ${startIdx + 1}〜${endNum}件を表示（${state.ledgerPage} / ${totalPages}ページ）</span>
        <div class="page-btns">
          <button type="button" class="page-btn" id="pgPrev" ${state.ledgerPage <= 1 ? 'disabled' : ''}>← 前へ</button>
          <button type="button" class="page-btn" id="pgNext" ${state.ledgerPage >= totalPages ? 'disabled' : ''}>次へ →</button>
        </div>
      `;
      document.getElementById('pgPrev')?.addEventListener('click', () => {
        if (state.ledgerPage > 1) {
          state.ledgerPage--;
          renderLedgerTable();
        }
      });
      document.getElementById('pgNext')?.addEventListener('click', () => {
        if (state.ledgerPage < totalPages) {
          state.ledgerPage++;
          renderLedgerTable();
        }
      });
    }
  }

  function renderTrackChallenge(ch, selectedYmd) {
    const sumEl = document.getElementById('challengeSummary');
    const gridEl = document.getElementById('challengeGrid');
    const ruleEl = document.getElementById('challengeRuleNote');
    const selEl = document.getElementById('challengeDateSelect');
    const revGrid = document.getElementById('dailyReviewsGrid');
    const revBadge = document.getElementById('reviewDateBadge');
    if (!sumEl || !gridEl) return;

    const days = (ch && Array.isArray(ch.days)) ? ch.days : [];
    if (!days.length) {
      sumEl.innerHTML = '';
      gridEl.innerHTML = '<div class="empty-box">チャレンジ集計対象の確定レースを待機中です。</div>';
      if (revGrid) revGrid.innerHTML = '<div class="empty-box">振り返り記事を準備中です。</div>';
      return;
    }
    if (ruleEl && ch.rule) ruleEl.textContent = ch.rule;

    // 日付セレクター初期化（初回のみ）
    if (selEl && selEl.options.length === 0) {
      selEl.innerHTML = days
        .map((d) => `<option value="${esc(d.ymd)}">${esc(d.date_disp)}（${d.summary.total_tracks}場）</option>`)
        .join('');
      selEl.addEventListener('change', () => {
        renderTrackChallenge(state.data.track_challenge, selEl.value);
      });
    }

    const activeDay = days.find((d) => d.ymd === selectedYmd) || days[0];
    if (selEl) selEl.value = activeDay.ymd;
    if (revBadge) revBadge.textContent = `${activeDay.date_disp} 開催・各競馬場の自動振り返り記事`;

    const s = activeDay.summary || {};
    const profCls = (s.total_profit || 0) >= 0 ? 'pos' : 'neg';
    sumEl.innerHTML = `
      <div class="ch-sum-item">
        <span class="ch-sum-lbl">${esc(activeDay.date_disp)} 全場合計残高</span>
        <strong class="ch-sum-val ${profCls}">${fmtYen(s.total_balance)}</strong>
        <span class="ch-sum-sub">当日初期 ${fmtYen(s.total_init)}（${fmtProfit(s.total_profit)} / ${Number(s.total_multiplier || 1).toFixed(2)}倍）</span>
      </div>
      <div class="ch-sum-item">
        <span class="ch-sum-lbl">🏆 当日 ¥5,000達成</span>
        <strong class="ch-sum-val gold">${s.cleared_tracks || 0}場</strong>
        <span class="ch-sum-sub">通算達成：${ch.total_cleared_count || 0}回</span>
      </div>
      <div class="ch-sum-item">
        <span class="ch-sum-lbl">🔥 挑戦中 / 残高あり</span>
        <strong class="ch-sum-val">${s.active_tracks || 0}場</strong>
        <span class="ch-sum-sub">全 ${s.total_tracks || 0}場開催</span>
      </div>
      <div class="ch-sum-item">
        <span class="ch-sum-lbl">💀 資金尽き</span>
        <strong class="ch-sum-val muted">${s.bust_tracks || 0}場</strong>
        <span class="ch-sum-sub">翌日¥1,000リセット</span>
      </div>
    `;

    gridEl.innerHTML = (activeDay.tracks || [])
      .map((t) => {
        const isCleared = t.status === 'cleared';
        const isBust = t.status === 'bust';
        const stCls = isCleared ? 'cleared' : isBust ? 'bust' : 'active';
        const stLabel = isCleared ? '🏆 ¥5,000達成！' : isBust ? '💀 資金尽き' : '🔥 挑戦中';
        const catLabel = t.category === 'JRA' ? '中央 JRA' : '地方 OP';
        const catCls = t.category === 'JRA' ? 'jra' : 'nar';
        const pct = Math.max(0, Math.min(100, Number(t.progress_pct || 0)));
        const balCls = isCleared ? 'gold' : t.balance >= t.init_balance ? 'pos' : 'neg';
        const dots = (t.recent || [])
          .map((h) => `<span class="ch-dot ${h.hit ? 'hit' : 'miss'}" title="${esc(h.label)} 賭¥${h.stake}→戻¥${h.return} (残¥${h.balance})"></span>`)
          .join('');

        return `
          <div class="ch-card card ${stCls}" data-jump-race="${esc(t.latest_race_id || '')}">
            <div class="ch-head">
              <div class="ch-title-wrap">
                <span class="ch-cat ${catCls}">${catLabel}</span>
                <strong class="ch-track">${esc(t.track)}</strong>
              </div>
              <span class="ch-status ${stCls}">${stLabel}</span>
            </div>
            <div class="ch-balance-row">
              <div class="ch-balance ${balCls}">${fmtYen(t.balance)}</div>
              <div class="ch-mult">
                <span class="${balCls}">${Number(t.multiplier || 0).toFixed(2)}倍</span>
                <small>目標 ¥5,000 (${pct.toFixed(1)}%)</small>
              </div>
            </div>
            <div class="ch-progress-track">
              <div class="ch-progress-fill ${stCls}" style="width:${pct}%"></div>
            </div>
            <div class="ch-meta-row">
              <span>参戦 ${t.races_bet}R（的中 ${t.hits}R / 見送 ${t.races_skipped}R）</span>
              <span>最高 ${fmtYen(t.peak_balance)}</span>
            </div>
            <div class="ch-footer-row">
              <span class="ch-recent-lbl">当日戦績</span>
              <div class="ch-dots">${dots || (t.races_bet === 0 && t.races_skipped === 0 ? '<small class="muted">発走前・待機中</small>' : '<small class="muted">全レース見送り</small>')}</div>
            </div>
          </div>
        `;
      })
      .join('');

    gridEl.querySelectorAll('.ch-card[data-jump-race]').forEach((card) => {
      card.addEventListener('click', () => {
        const rid = card.dataset.jumpRace;
        if (!rid || !state.data) return;
        const target = (state.data.races || []).find((r) => r.race_id === rid);
        if (!target) return;
        state.category = 'all';
        state.ymd = target.ymd;
        state.track = target.track;
        state.raceId = target.race_id;
        renderSelector();
        renderRaceDetail();
        document.getElementById('race-viewer')?.scrollIntoView({ behavior: 'smooth' });
      });
    });

    // 競馬場別 デイリー振り返り記事（＋LOTO5 / WIN5 振り返り）を描画
    if (revGrid) {
      const reviews = activeDay.reviews || [];
      const fgData = (state.data && state.data.five_race_games) || {};
      const dayFive = []
        .concat(fgData.win5 || [], fgData.loto5 || [])
        .filter((g) => g.ymd === activeDay.ymd);

      const fiveReviewCard = dayFive.length
        ? `<article class="review-card card" style="grid-column:1 / -1;border-top:4px solid #1d4ed8;">
            <div class="rv-head">
              <div>
                <span class="cat-badge nar">WIN5 / LOTO5</span>
                <h3>${esc(activeDay.date_disp)} LOTO5 / WIN5 振り返り</h3>
              </div>
              <span class="rv-badge neutral">全${dayFive.length}開催</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-top:10px;">
              ${dayFive.map((g) => {
                const legs = g.legs || [];
                const hitCnt = legs.filter((lg) => lg.hit).length;
                const missLegs = legs.filter((lg) => lg.settled && !lg.hit);
                const noteTxt = g.status === 'perfect'
                  ? `完全的中！払戻 ${fmtYen(g.payout || 0)}`
                  : hitCnt === 4 && missLegs.length === 1
                    ? `あと1Rで完全的中！（落としたのは ${esc(missLegs[0].leg_no)}R目 ${esc(missLegs[0].track)}${esc(missLegs[0].race_num)} のみ）`
                    : `${hitCnt}/5R的中（${g.points || 0}点 / ${fmtYen(g.cost || 0)}）`;
                const legLines = legs.map((lg) => {
                  const pks = (lg.picks || []).map((p) => p.num).join(',');
                  const st = lg.settled ? (lg.hit ? '○的中' : '✕外れ') : '発走前';
                  const cls = lg.settled ? (lg.hit ? 'hit' : 'miss') : '';
                  return `<li class="rv-tl-item ${cls}">
                    <span class="rv-tl-race">${lg.leg_no}R目 ${esc(lg.track)}${esc(lg.race_num)}［買:${esc(pks)}］</span>
                    <span class="rv-tl-bal">1着:${esc(lg.winner || '-')} ${st}</span>
                  </li>`;
                }).join('');
                return `<div style="background:#f8fafc;border:1px solid #d5dce2;border-radius:8px;padding:12px;">
                  <div style="font-weight:900;color:#072b27;margin-bottom:4px;">${esc(g.label)}（${g.points || 0}点）</div>
                  <div style="font-size:0.8125rem;font-weight:800;color:${g.status === 'perfect' ? '#15803d' : hitCnt === 4 ? '#b91c1c' : '#374151'};margin-bottom:8px;">${noteTxt}</div>
                  <ul class="rv-timeline">${legLines}</ul>
                </div>`;
              }).join('')}
            </div>
          </article>`
        : '';

      revGrid.innerHTML = fiveReviewCard + reviews
        .map((rv) => {
          const catLabel = rv.category === 'JRA' ? '中央 JRA' : '地方 OP';
          const catCls = rv.category === 'JRA' ? 'jra' : 'nar';
          const badgeCls =
            rv.status === 'cleared' ? 'cleared' : rv.balance > 1000 ? 'pos' : rv.status === 'bust' ? 'bust' : 'neutral';
          const tlRows = (rv.timeline || [])
            .map(
              (h) => `
                <li class="rv-tl-item ${h.hit ? 'hit' : 'miss'}">
                  <span class="rv-tl-race">${esc(h.race_num)} ${esc(h.race_name)}</span>
                  <span class="rv-tl-money">賭${fmtYen(h.stake)} → 戻<strong>${fmtYen(h.return)}</strong></span>
                  <span class="rv-tl-bal">残 ${fmtYen(h.balance)}</span>
                </li>
              `
            )
            .join('');

          return `
            <article class="rv-card card ${badgeCls}">
              <div class="rv-top">
                <div class="rv-badges">
                  <span class="ch-cat ${catCls}">${catLabel}</span>
                  <span class="rv-date">${esc(rv.date_disp)}</span>
                  <span class="rv-tone ${badgeCls}">${esc(rv.tone_badge)}</span>
                </div>
                <strong class="rv-bal ${badgeCls}">${fmtYen(rv.balance)} <small>(${Number(rv.multiplier || 0).toFixed(2)}倍)</small></strong>
              </div>
              <h3 class="rv-headline">${esc(rv.headline)}</h3>
              <p class="rv-lead">${esc(rv.lead)}</p>
              <div class="rv-box">
                <div class="rv-box-lbl">検証のハイライト</div>
                <p>${esc(rv.highlight)}</p>
              </div>
              <div class="rv-takeaway">
                <strong>AI総評：</strong>${esc(rv.takeaway)}
              </div>
              ${
                tlRows
                  ? `<details class="rv-details">
                      <summary>レース別 残高推移を見る（参戦 ${rv.races_bet}R / 見送り ${rv.races_skipped}R）</summary>
                      <ul class="rv-tl-list">${tlRows}</ul>
                    </details>`
                  : `<div class="rv-skip-note">本日は全${rv.races_skipped}R見送り（軍資金¥1,000温存）</div>`
              }
            </article>
          `;
        })
        .join('');
    }
  }

  let activeFiveTab = 'WIN5';
  let activeFiveDate = 'all';
  let activeFiveBudget = (() => {
    try {
      const saved = localStorage.getItem('k18_five_budget');
      if (!saved || saved === 'auto') return 'auto';
      const n = parseInt(saved, 10);
      return Number.isFinite(n) && n >= 1 && n <= 500 ? n : 'auto';
    } catch {
      return 'auto';
    }
  })();

  let activeFiveExpert = 'overall';

  function getRaceByIdForFive(rid) {
    if (!state.data || !Array.isArray(state.data.races)) return null;
    return state.data.races.find((r) => r.race_id === rid) || null;
  }

  function recomputeFiveTicket(g, budget) {
    if (!g || !Array.isArray(g.legs) || g.legs.length !== 5) return g;
    if (budget === 'auto' && activeFiveExpert === 'overall') {
      return g;
    }
    const maxPts = budget === 'auto'
      ? Math.max(1, Math.min(500, parseInt(g.points || (g.cost ? g.cost / 100 : 16), 10) || 16))
      : Math.max(1, Math.min(500, parseInt(budget, 10) || 36));
    const legs = g.legs;
    const candsList = legs.map((lg) => {
      const baseCands = Array.isArray(lg.candidates) && lg.candidates.length ? lg.candidates : lg.picks || [];
      if (activeFiveExpert === 'overall') return baseCands.slice(0, 5);
      const raceObj = getRaceByIdForFive(lg.race_id);
      const expObj = raceObj && raceObj.experts && raceObj.experts[activeFiveExpert];
      const expPicks = (expObj && expObj.picks) || [];
      if (!expPicks.length) return baseCands.slice(0, 5);
      const byNum = new Map(baseCands.map((c) => [String(c.num).padStart(2, '0'), c]));
      const ordered = [];
      const seen = new Set();
      expPicks.forEach((ep, idx) => {
        const nm = String(ep.num || '').padStart(2, '0');
        if (!nm || seen.has(nm)) return;
        seen.add(nm);
        const orig = byNum.get(nm);
        ordered.push({
          num: nm,
          name: ep.horse || (orig && orig.name) || '',
          prob: orig && orig.prob ? orig.prob : Math.max(0.05, 0.38 - idx * 0.08),
        });
      });
      baseCands.forEach((c) => {
        const nm = String(c.num || '').padStart(2, '0');
        if (nm && !seen.has(nm)) {
          seen.add(nm);
          ordered.push(c);
        }
      });
      return ordered.slice(0, 5);
    });
    const counts = candsList.map((c) => (c.length > 0 ? 1 : 0));

    const prod = (arr) => arr.reduce((a, b) => a * Math.max(1, b), 1);
    const sumProb = (cands, k) => {
      let s = 0;
      for (let i = 0; i < Math.min(k, cands.length); i++) {
        s += Math.max(0.01, Number(cands[i].prob || 0.08));
      }
      return Math.min(0.96, Math.max(0.02, s));
    };

    // 対数確率効率（1点あたり的中率の伸び）が最大のレースへ1頭ずつ貪欲配分
    while (true) {
      const curPts = prod(counts);
      let bestIdx = -1;
      let bestScore = -1;
      for (let i = 0; i < 5; i++) {
        const c = counts[i];
        const maxC = candsList[i].length;
        if (c >= maxC || c >= 5) continue;
        const nextPts = (curPts / Math.max(1, c)) * (c + 1);
        if (nextPts > maxPts) continue;
        const pCur = sumProb(candsList[i], c);
        const pNext = sumProb(candsList[i], c + 1);
        const gain = Math.log(pNext / pCur) / Math.log((c + 1) / Math.max(1, c));
        if (gain > bestScore) {
          bestScore = gain;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) break;
      counts[bestIdx] += 1;
    }

    let combProb = 1.0;
    let settledLegs = 0;
    let settledFlagCount = 0;
    let hitLegs = 0;
    const newLegs = legs.map((lg, i) => {
      const chosen = candsList[i].slice(0, counts[i]);
      combProb *= sumProb(candsList[i], counts[i]);
      const chosenNums = chosen.map((h) => String(h.num).padStart(2, '0'));
      let isHit = false;
      if (lg.settled) settledFlagCount += 1;
      if (lg.settled && lg.winner) {
        settledLegs += 1;
        isHit = chosenNums.includes(String(lg.winner).padStart(2, '0'));
        if (isHit) hitLegs += 1;
      }
      return {
        ...lg,
        picks: chosen,
        pick_count: counts[i],
        hit: isHit,
      };
    });

    const pts = prod(counts);
    const cost = pts * 100;
    const allSettled = settledLegs === 5;
    let status = 'pending';
    let statusLabel = '発走待ち';
    if (allSettled && hitLegs === 5) {
      status = 'perfect';
      statusLabel = '🏆 5重勝 完全的中！';
    } else if (settledLegs > 0 && hitLegs < settledLegs) {
      status = 'missed';
      statusLabel = `終了（${hitLegs}/5R的中）`;
    } else if (settledLegs > 0) {
      status = 'alive';
      statusLabel = `🔥 ${hitLegs}/5R突破中！`;
    } else if (settledFlagCount === 5) {
      status = 'cancelled';
      statusLabel = '開催中止・返還';
    }

    const officialLaunched = g.official_launched;
    const officialPayout = Number(g.official_payout || 0);
    const actualReturn = officialLaunched === true && status === 'perfect' ? officialPayout : 0;
    const profit = officialLaunched === true && allSettled ? actualReturn - cost : null;
    const roiPct = officialLaunched === true && allSettled && cost > 0 ? Math.round((actualReturn / cost) * 1000) / 10 : null;

    return {
      ...g,
      points: pts,
      cost,
      est_hit_prob_pct: Math.round(combProb * 10000) / 100,
      settled_legs: settledLegs,
      hit_legs: hitLegs,
      status,
      status_label: statusLabel,
      actual_return: actualReturn,
      profit,
      roi_pct: roiPct,
      legs: newLegs,
    };
  }

  function summarizeFiveList(list) {
    const settledOff = list.filter((g) => g.settled_legs === 5 && g.official_launched === true);
    const totalCost = settledOff.reduce((s, g) => s + Number(g.cost || 0), 0);
    const totalReturn = settledOff.reduce((s, g) => s + Number(g.actual_return || 0), 0);
    const perfectHits = settledOff.filter((g) => g.status === 'perfect').length;
    return {
      total_games: settledOff.length,
      perfect_hits: perfectHits,
      total_cost: totalCost,
      total_return: totalReturn,
      profit: totalReturn - totalCost,
      roi_pct: totalCost > 0 ? Math.round((totalReturn / totalCost) * 1000) / 10 : 0.0,
    };
  }

  function syncFiveBudgetUI() {
    document.querySelectorAll('.five-budget-btn').forEach((btn) => {
      const val = btn.dataset.fiveBudget;
      btn.classList.toggle('active', String(activeFiveBudget) === String(val));
    });
    const inp = document.getElementById('fiveBudgetInput');
    if (inp) {
      inp.value = activeFiveBudget === 'auto' ? '' : String(activeFiveBudget);
    }
  }

  function renderFiveRaceGames(fg) {
    const el = document.getElementById('fiveGamesList');
    const sumEl = document.getElementById('fiveSummaryBar');
    const dateSel = document.getElementById('fiveDateSelect');
    if (!el) return;
    syncFiveBudgetUI();
    const isWin5 = activeFiveTab === 'WIN5';
    const rawList = fg ? (isWin5 ? fg.win5 : fg.loto5) || [] : [];

    // 開催日セレクトボックスを現在のタブ（WIN5/LOTO5）の日付一覧で更新
    if (dateSel) {
      const dates = Array.from(new Set(rawList.map((g) => g.ymd).filter(Boolean))).sort().reverse();
      if (activeFiveDate !== 'all' && !dates.includes(activeFiveDate)) {
        activeFiveDate = 'all';
      }
      const opts = ['<option value="all">すべての日付</option>'].concat(
        dates.map((ym) => {
          const disp = `${ym.slice(0, 4)}.${ym.slice(4, 6)}.${ym.slice(6, 8)}`;
          return `<option value="${esc(ym)}">${esc(disp)}</option>`;
        })
      );
      dateSel.innerHTML = opts.join('');
      dateSel.value = activeFiveDate;
    }

    const filteredRaw = activeFiveDate === 'all' ? rawList : rawList.filter((g) => g.ymd === activeFiveDate);
    const list = filteredRaw.map((g) => recomputeFiveTicket(g, activeFiveBudget));
    const sum = activeFiveBudget === 'auto' && activeFiveDate === 'all' && activeFiveExpert === 'overall'
      ? (fg ? (isWin5 ? fg.win5_summary : fg.loto5_summary) || null : null)
      : summarizeFiveList(list);

    if (sumEl) {
      if (sum && sum.total_games > 0) {
        const profCls = sum.profit > 0 ? 'pos' : sum.profit < 0 ? 'neg' : '';
        const roiCls = sum.roi_pct >= 100 ? 'pos' : '';
        sumEl.innerHTML = `
          <div class="fg-sum-item">
            <span class="fg-sum-lbl">${isWin5 ? '中央 WIN5' : '公式 LOTO5'} 集計</span>
            <strong class="fg-sum-val">${sum.total_games}開催（完全的中 ${sum.perfect_hits}回）</strong>
          </div>
          <div class="fg-sum-item">
            <span class="fg-sum-lbl">総投資額</span>
            <strong class="fg-sum-val">${fmtYen(sum.total_cost)}</strong>
          </div>
          <div class="fg-sum-item">
            <span class="fg-sum-lbl">総払戻金</span>
            <strong class="fg-sum-val ${sum.total_return > 0 ? 'gold' : ''}">${fmtYen(sum.total_return)}</strong>
          </div>
          <div class="fg-sum-item">
            <span class="fg-sum-lbl">累計収支</span>
            <strong class="fg-sum-val ${profCls}">${fmtSignedYen(sum.profit)}</strong>
          </div>
          <div class="fg-sum-item">
            <span class="fg-sum-lbl">回収率</span>
            <strong class="fg-sum-val ${roiCls}">${Number(sum.roi_pct || 0).toFixed(1)}%</strong>
          </div>
        `;
      } else {
        sumEl.innerHTML = `<div class="fg-sum-empty">${isWin5 ? '中央 WIN5' : '地方 LOTO5'} の確定・公式払戻データを集計中です。</div>`;
      }
    }

    if (!list.length) {
      el.innerHTML = `<div class="empty-box">${isWin5 ? '中央 WIN5（日曜メイン5R）' : '地方 オッズパーク LOTO5（最終5R）'}の対象レースデータを待機中です。</div>`;
      return;
    }

    el.innerHTML = list
      .map((g) => {
        const stCls = g.status; // perfect | alive | missed | pending
        const typeCls = g.game_type === 'WIN5' ? 'jra' : 'nar';
        const unitLabel = g.game_type === 'WIN5' ? '票' : '口';
        const legsHtml = (g.legs || [])
          .map((lg) => {
            const legCls = lg.settled ? (lg.hit ? 'hit' : 'miss') : 'pending';
            const pickHtml = (lg.picks || [])
              .map((p) => {
                const isWin = lg.settled && lg.winner === p.num;
                return `<span class="fg-pick ${isWin ? 'win' : ''}"><b>${esc(p.num)}</b> ${esc((p.name || '').slice(0, 7))}</span>`;
              })
              .join('');
            const resTxt = lg.settled
              ? lg.hit
                ? `<span class="fg-leg-res hit">1着 ${esc(lg.winner)}（的中）</span>`
                : `<span class="fg-leg-res miss">1着 ${esc(lg.winner || '-')}</span>`
              : `<span class="fg-leg-res pending">${esc(lg.post_time || '発走前')}</span>`;
            const raceObj = getRaceByIdForFive(lg.race_id);
            let expStrip = '';
            if (raceObj && raceObj.all_experts_agree) {
              expStrip = '<div class="fg-leg-exp is-agree">全専門家一致（1点突破候補）</div>';
            } else if (raceObj && raceObj.experts && raceObj.experts.steady && raceObj.experts.upset && raceObj.experts.bias) {
              expStrip = `<div class="fg-leg-exp">SH◎${esc(raceObj.experts.steady.honmei_num)} / SN◎${esc(raceObj.experts.upset.honmei_num)} / TR◎${esc(raceObj.experts.bias.honmei_num)}</div>`;
            }
            return `
              <div class="fg-leg ${legCls}" data-jump-race="${esc(lg.race_id)}">
                <div class="fg-leg-head">
                  <span class="fg-leg-no">${lg.leg_no}R目</span>
                  <span class="fg-leg-tr">${esc(lg.track)} ${esc(lg.race_num)}</span>
                </div>
                <div class="fg-leg-name">${esc(lg.race_name)}</div>
                <div class="fg-picks">${pickHtml}</div>
                ${expStrip}
                <div class="fg-leg-foot">${resTxt}</div>
              </div>
            `;
          })
          .join('');

        let payoutBarHtml = '';
        if (g.official_launched === true) {
          const tickStr =
            g.winning_tickets !== null && g.winning_tickets !== undefined
              ? `${Number(g.winning_tickets).toLocaleString()}${unitLabel}`
              : '-';
          const coStr =
            g.carryover_next && g.carryover_next > 0
              ? `<span class="fg-co-badge">次回CO ${fmtYen(g.carryover_next)}</span>`
              : '';
          if (g.status === 'perfect') {
            payoutBarHtml = `
              <div class="fg-payout-bar is-perfect">
                <div class="fg-pay-main">
                  <span class="fg-pay-tag">🏆 AI 5重勝的中 払戻金</span>
                  <strong class="fg-pay-yen">${fmtYen(g.actual_return)}</strong>
                  <span class="fg-pay-profit pos">${fmtSignedYen(g.profit)}（回収率 ${Number(g.roi_pct || 0).toFixed(1)}%）</span>
                </div>
                <div class="fg-pay-sub">
                  <span>公式1${unitLabel}払戻 ${fmtYen(g.official_payout)}（全国 <strong>${esc(tickStr)}的中</strong>）</span>
                  ${coStr}
                </div>
              </div>
            `;
          } else {
            const officialTxt =
              g.official_payout === 0 && g.winning_tickets === 0
                ? `公式払戻金：<strong>¥0（0${unitLabel}的中・キャリーオーバー）</strong>`
                : `公式払戻金：<strong>${fmtYen(g.official_payout)}</strong>（全国 <strong>${esc(tickStr)}的中</strong>）`;
            payoutBarHtml = `
              <div class="fg-payout-bar is-settled">
                <div class="fg-pay-main">
                  <span class="fg-pay-official">${officialTxt}</span>
                  ${coStr}
                </div>
                <div class="fg-pay-sub">
                  <span>AI結果：不的中（払戻 ¥0 / 投資 ${fmtYen(g.cost)} / <strong class="neg">${fmtSignedYen(g.profit !== null && g.profit !== undefined ? g.profit : -g.cost)}</strong>）</span>
                </div>
              </div>
            `;
          }
        } else if (g.official_launched === false) {
          payoutBarHtml = `
            <div class="fg-payout-bar is-unlaunched">
              <span>※ 当日はオッズパーク LOTO5 非発売開催（AI 5レース参考集計／公式収支対象外）</span>
            </div>
          `;
        } else {
          payoutBarHtml = `
            <div class="fg-payout-bar is-pending">
              <span>全5レース確定後に公式払戻金・的中${unitLabel}数を自動反映します</span>
            </div>
          `;
        }

        const ptsQuery = activeFiveBudget === 'auto' ? '' : `&pts=${encodeURIComponent(activeFiveBudget)}`;
        const detailHref = `five_detail.html?id=${encodeURIComponent(g.ticket_id || '')}${ptsQuery}`;

        return `
          <div class="fg-card card ${stCls}">
            <div class="fg-head">
              <div class="fg-title-wrap">
                <span class="ch-cat ${typeCls}">${esc(g.game_type)}</span>
                <span class="rv-date">${esc(g.date_disp)}</span>
                <strong class="fg-title">${esc(g.label)}</strong>
              </div>
              <div class="fg-meta-right">
                <span class="fg-cost">${g.points}点 / ${fmtYen(g.cost)}</span>
                <span class="fg-prob">理論的中 ${Number(g.est_hit_prob_pct || 0).toFixed(1)}%</span>
                <span class="fg-status ${stCls}">${esc(g.status_label)}</span>
                <a class="fg-detail-link" href="${detailHref}">詳細・払戻 →</a>
              </div>
            </div>
            ${payoutBarHtml}
            <div class="fg-legs-grid">${legsHtml}</div>
          </div>
        `;
      })
      .join('');

    el.querySelectorAll('.fg-leg[data-jump-race]').forEach((node) => {
      node.addEventListener('click', () => {
        const rid = node.dataset.jumpRace;
        if (rid) jumpToRace(rid);
      });
    });
  }

  // =========================================================
  // ポータル型タブ切替・トップ画面・その日のレース一覧
  // =========================================================
  let activePortalPanel = 'races';

  function switchPortalPanel(panelName, scrollTop = true) {
    const valid = ['top', 'races', 'radar', 'ai', 'challenge', 'win5', 'reviews'];
    const target = valid.includes(panelName) ? panelName : 'races';
    activePortalPanel = target;
    document.querySelectorAll('.portal-panel').forEach((sec) => {
      sec.classList.toggle('active', sec.dataset.panel === target);
    });
    document.querySelectorAll('.portal-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.panelTab === target);
    });
    if (target === 'ai' && state.data) {
      renderChart();
    }
    if (target === 'radar' && state.data) {
      renderOddsRadar();
    }
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function resolvePanelFromHash() {
    const h = (window.location.hash || '').replace('#', '').toLowerCase();
    if (!h) return 'races';
    if (h === 'top' || h === 'panel-top') return 'top';
    if (h === 'races' || h === 'race-viewer') return 'races';
    if (h === 'radar' || h === 'odds-radar') return 'radar';
    if (h === 'ai' || h === 'performance' || h === 'highlights' || h === 'history-table') return 'ai';
    if (h === 'challenge' || h === 'track-challenge') return 'challenge';
    if (h === 'win5' || h === 'win5-loto5') return 'win5';
    if (h === 'reviews' || h === 'daily-reviews') return 'reviews';
    return 'races';
  }

  function jumpToRace(rid) {
    if (!rid || !state.data) return;
    const target = (state.data.races || []).find((r) => r.race_id === rid);
    if (!target) return;
    state.category = 'all';
    state.ymd = target.ymd;
    state.track = target.track;
    state.raceId = target.race_id;
    switchPortalPanel('races', false);
    renderSelector();
    renderDayRaceOverview();
    renderRaceDetail();
    renderLedgerTable();
    setTimeout(() => {
      document.getElementById('raceDetailCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  function renderDayRaceOverview() {
    const wrap = document.getElementById('dayRaceOverview');
    if (!wrap || !state.data) return;
    const dayRaces = (state.data.races || []).filter(
      (r) => r.ymd === state.ymd && (state.category === 'all' || r.category === state.category)
    );
    if (!dayRaces.length) {
      wrap.innerHTML = '';
      return;
    }
    const byTrack = {};
    dayRaces.forEach((r) => {
      if (!byTrack[r.track]) byTrack[r.track] = [];
      byTrack[r.track].push(r);
    });
    const chHitMap = new Map();
    (((state.data.track_challenge || {}).days) || []).forEach((day) => {
      (day.tracks || []).forEach((tr) => {
        (tr.history || []).forEach((h) => {
          if (h && h.race_id) chHitMap.set(h.race_id, h);
        });
      });
    });

    const tracks = Object.keys(byTrack);
    wrap.innerHTML = `
      <div class="day-ov-head">
        <strong>📋 ${esc(dayRaces[0].date || state.ymd)} の開催レース一覧（全${dayRaces.length}R）</strong>
        <span>クリックすると下のAI馬柱が開きます</span>
      </div>
      <div class="day-ov-grid">
        ${tracks
          .map((tr) => {
            const list = byTrack[tr].sort((a, b) => (a.race_num_int || 0) - (b.race_num_int || 0));
            const cat = list[0]?.category === 'JRA' ? '中央 JRA' : '地方 OP';
            const catCls = list[0]?.category === 'JRA' ? 'jra' : 'nar';
            const rows = list
              .map((r) => {
                const isAct = r.race_id === state.raceId ? 'active' : '';
                const honmei = r.picks && r.picks[0] ? `◎${r.picks[0].num} ${(r.picks[0].name || '').slice(0, 6)}` : '';
                const cpMode = (r.challenge_pick || {}).mode || '';
                const chInfo = chHitMap.get(r.race_id);
                const isNormalHit = Boolean(r.settled && !r.cancelled && r.return > 0);
                const isChHit = Boolean(r.settled && !r.cancelled && !isNormalHit && chInfo && chInfo.hit);
                const rowHitCls = isNormalHit ? 'is-hit' : isChHit ? 'is-ch-hit' : '';
                let badge = `<span class="ov-st pending">${esc(r.post_time || '予定')}</span>`;
                if (r.settled) {
                  if (r.cancelled) badge = `<span class="ov-st skip">中止</span>`;
                  else if (isNormalHit) badge = `<span class="ov-st hit">🎯 的中 ${fmtYen(r.return)}</span>`;
                  else if (isChHit) badge = `<span class="ov-st ch-hit">🎯 挑的中 ${fmtYen(chInfo.return)}</span>`;
                  else if (r.invest > 0) badge = `<span class="ov-st miss">確定</span>`;
                  else if (chInfo && chInfo.stake > 0) badge = `<span class="ov-st miss">挑確定</span>`;
                  else if (cpMode === 'challenge_only') badge = `<span class="ov-st miss">挑確定</span>`;
                  else badge = `<span class="ov-st skip">見送り</span>`;
                } else if (cpMode === 'challenge_only') {
                  badge = `<span class="ov-st ch">🔥挑AI</span>`;
                } else if (!r.upcoming) {
                  badge = `<span class="ov-st live">予想公開</span>`;
                }
                const cr = r.confidence_rank || { rank: '見', cls: 'skip' };
                return `
                  <button type="button" class="ov-row ${isAct} ${rowHitCls}" data-ov-rid="${esc(r.race_id)}">
                    <span class="ov-rnum"><span class="rank-pill r-${esc(cr.cls)}">${esc(cr.rank)}</span> ${esc(r.race_num)}</span>
                    <span class="ov-time">${esc(r.post_time || '')}</span>
                    <span class="ov-name">${esc(r.race_name)}</span>
                    <span class="ov-pick">${esc(honmei)}</span>
                    ${badge}
                  </button>`;
              })
              .join('');
            return `
              <div class="day-ov-card">
                <div class="day-ov-card-head">
                  <span class="ch-cat ${catCls}">${cat}</span>
                  <strong>${esc(tr)}競馬（全${list.length}R）</strong>
                </div>
                <div class="day-ov-rows">${rows}</div>
              </div>`;
          })
          .join('')}
      </div>
    `;
    wrap.querySelectorAll('.ov-row[data-ov-rid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        jumpToRace(btn.dataset.ovRid);
      });
    });
  }

  function renderPortalTop(data) {
    const pf = data.portal_feed || {};
    const notes = pf.note_articles || [];
    const flash = pf.payout_flash || [];

    const noteEl = document.getElementById('portalNoteFeatured');
    if (noteEl) {
      if (!notes.length) {
        noteEl.innerHTML = '<div class="empty-box">最新note記事を準備中です。</div>';
      } else {
        const hero = notes[0];
        const rest = notes.slice(1);
        const cleanNoteTitle = (raw) => {
          const s = String(raw || '');
          const cleaned = s
            .replace(/\s*[｜|]\s*[^｜|]*(通算\d+R|通算回収率)[^｜|]*/g, '')
            .replace(/\s*(本日|通算)回収率\s*[\d.]+%(?:\s*[（(][^）)]*[）)])?/g, '')
            .replace(/\s*通算\d+R(?:[・･\s]*[^｜|]*)?/g, '')
            .replace(/[｜|]\s*$/g, '')
            .trim();
          return cleaned || s;
        };
        noteEl.innerHTML = `
          <a class="portal-lead-article" href="${esc(hero.url)}" target="_blank" rel="noopener noreferrer">
            <div class="portal-lead-body">
              <div class="portal-lead-meta">
                <span class="portal-badge note">${esc(hero.badge)}</span>
                <span class="portal-date">${esc(hero.date)}</span>
              </div>
              <h3 class="portal-lead-title">${esc(cleanNoteTitle(hero.title))}</h3>
              <p class="portal-lead-desc">${esc(hero.summary)}</p>
            </div>
            ${hero.image ? `<div class="portal-lead-thumb">
              <img src="${esc(hero.image)}" alt="${esc(cleanNoteTitle(hero.title))}" loading="lazy" />
            </div>` : ''}
          </a>
          <ul class="portal-news-list" style="margin-top:8px;">
            ${rest
              .map(
                (n) => `
              <li>
                <a class="portal-news-row" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">
                  <span class="portal-news-title">${esc(cleanNoteTitle(n.title))}</span>
                  <span class="portal-news-tag">${esc(n.badge)}</span>
                </a>
              </li>`
              )
              .join('')}
          </ul>
        `;
      }
    }

    const flashEl = document.getElementById('portalPayoutFlash');
    if (flashEl) {
      if (!flash.length) {
        flashEl.innerHTML = '<li class="empty-box">確定済みの払戻速報を待機中です。</li>';
      } else {
        flashEl.innerHTML = flash
          .map((item) => {
            const kindCls = item.kind === 'WIN5' || item.kind === 'JRA' ? 'jra' : 'nar';
            const hiCls = item.highlight ? 'is-hi' : '';
            if (item.href) {
              return `
                <li>
                  <a class="portal-flash-row ${hiCls}" href="${esc(item.href)}">
                    <span class="ch-cat ${kindCls}">${esc(item.kind)}</span>
                    <div class="portal-flash-main">
                      <strong>${esc(item.title)}</strong>
                      <span>${esc(item.sub)}</span>
                    </div>
                    <span class="portal-flash-date">${esc(item.date_disp)}</span>
                  </a>
                </li>`;
            }
            return `
              <li>
                <button type="button" class="portal-flash-row ${hiCls}" data-flash-rid="${esc(item.race_id)}">
                  <span class="ch-cat ${kindCls}">${esc(item.kind)}</span>
                  <div class="portal-flash-main">
                    <strong>${esc(item.title)}</strong>
                    <span>${esc(item.sub)}</span>
                  </div>
                  <span class="portal-flash-date">${esc(item.date_disp)}</span>
                </button>
              </li>`;
          })
          .join('');
        flashEl.querySelectorAll('button[data-flash-rid]').forEach((btn) => {
          btn.addEventListener('click', () => jumpToRace(btn.dataset.flashRid));
        });
      }
    }

    const anaEl = document.getElementById('portalAnaGrid');
    if (anaEl) {
      const allR = data.races || [];
      const latestYmd = allR.length ? allR.reduce((m, r) => (r.ymd > m ? r.ymd : m), '') : '';
      const anaCards = [];
      allR
        .filter((r) => r.ymd === latestYmd)
        .forEach((r) => {
          (r.runners || []).forEach((h) => {
            if (h.is_ana_pick) {
              const hn = String(h.num || '').padStart(2, '0');
              const finPos = r.finish_positions ? r.finish_positions[hn] : '';
              anaCards.push({ r, h, hn, finPos });
            }
          });
        });
      anaCards.sort((a, b) => Number(b.h.ev_abil || 0) - Number(a.h.ev_abil || 0));
      if (!anaCards.length) {
        anaEl.innerHTML =
          '<div class="portal-ana-empty">直近レースの穴馬レーダー待機中（発走前オッズ取得時に「実力1〜3位 × 5番人気以下 × 6〜40倍」の該当馬を自動ピックアップします）</div>';
      } else {
        anaEl.innerHTML = anaCards
          .slice(0, 8)
          .map(({ r, h, hn, finPos }) => {
            const isHit = finPos && Number(finPos) <= 3;
            const resBadge = finPos
              ? `<span class="ana-res-badge ${isHit ? 'hit' : ''}">${isHit ? '🎯 ' : ''}${esc(finPos)}着</span>`
              : `<span class="ana-time">${esc(r.post_time || '')}</span>`;
            const odStr = h.odds && Number(h.odds) < 999 ? `${Number(h.odds).toFixed(1)}倍` : '---';
            const popStr = h.pop_rank ? `${h.pop_rank}人気` : '';
            const rsn = (h.ana_reasons || []).slice(0, 2).join('・') || '実力×人気乖離';
            return `
              <button type="button" class="portal-ana-card ${isHit ? 'is-hit' : ''}" data-ana-rid="${esc(r.race_id)}">
                <div class="portal-ana-top">
                  <span class="ch-cat ${r.category === 'JRA' ? 'jra' : 'nar'}">${esc(r.track)} ${esc(r.race_num)}</span>
                  ${resBadge}
                </div>
                <div class="portal-ana-horse">
                  <span class="portal-ana-num">${esc(hn)}</span>
                  <strong>${esc(h.name || '')}</strong>
                  <span class="portal-ana-odds">${esc(odStr)} <small>${esc(popStr)}</small></span>
                </div>
                <div class="portal-ana-rsn">${esc(rsn)}</div>
              </button>`;
          })
          .join('');
        anaEl.querySelectorAll('[data-ana-rid]').forEach((btn) => {
          btn.addEventListener('click', () => jumpToRace(btn.dataset.anaRid));
        });
      }
    }

    const stripEl = document.getElementById('portalTodayRaces');
    if (stripEl) {
      const allR = data.races || [];
      const latestYmd = allR.length ? allR.reduce((m, r) => (r.ymd > m ? r.ymd : m), '') : '';
      const latestR = allR
        .filter((r) => r.ymd === latestYmd)
        .sort((a, b) => (b.is_main ? 1 : 0) - (a.is_main ? 1 : 0) || (b.race_num_int || 0) - (a.race_num_int || 0))
        .slice(0, 6);
      const chHitMap = new Map();
      (((data.track_challenge || {}).days) || []).forEach((day) => {
        (day.tracks || []).forEach((tr) => {
          (tr.history || []).forEach((h) => {
            if (h && h.race_id) chHitMap.set(h.race_id, h);
          });
        });
      });
      stripEl.innerHTML = latestR
        .map((r) => {
          const chInfo = chHitMap.get(r.race_id);
          const isNormalHit = Boolean(r.settled && !r.cancelled && r.invest > 0 && r.hit);
          const isChallengeHit = Boolean(r.settled && !r.cancelled && chInfo && chInfo.hit);
          const hitBadge = isNormalHit
            ? `<span class="mini-hit-badge">🎯 的中 ¥${Number(r.return || 0).toLocaleString()}</span>`
            : isChallengeHit
            ? `<span class="mini-hit-badge ch">🎯 挑的中 ¥${Number(chInfo.return || 0).toLocaleString()}</span>`
            : `<span>${esc(r.post_time || '')}</span>`;
          const honmei = r.picks && r.picks[0] ? `◎${r.picks[0].num} ${r.picks[0].horse || r.picks[0].name || ''}` : `${r.post_time || ''}発走予定`;
          return `
            <button type="button" class="portal-race-mini ${isNormalHit || isChallengeHit ? 'is-hit' : ''}" data-mini-rid="${esc(r.race_id)}">
              <div class="portal-race-mini-top">
                <span class="ch-cat ${r.category === 'JRA' ? 'jra' : 'nar'}">${esc(r.track)} ${esc(r.race_num)}</span>
                ${hitBadge}
              </div>
              <strong class="portal-race-mini-name">${esc(r.race_name)}</strong>
              <span class="portal-race-mini-pick">${esc(honmei)}</span>
            </button>`;
        })
        .join('');
      stripEl.querySelectorAll('[data-mini-rid]').forEach((btn) => {
        btn.addEventListener('click', () => jumpToRace(btn.dataset.miniRid));
      });
    }

    const skEl = document.getElementById('portalSideKpis');
    if (skEl) {
      // トップ画面の代表成績（今週・月曜リセットAI推奨回収率）と定義を統一
      const allR = (data.races || []).filter((r) => r.settled && !r.cancelled);
      const latestYmd = (data.dates && data.dates[0]) || (allR.length ? allR.map((r) => r.ymd).sort().slice(-1)[0] : '');
      let monYmd = '';
      if (latestYmd && /^\d{8}$/.test(latestYmd)) {
        const dt = new Date(Number(latestYmd.slice(0, 4)), Number(latestYmd.slice(4, 6)) - 1, Number(latestYmd.slice(6, 8)));
        const diff = (dt.getDay() + 6) % 7;
        dt.setDate(dt.getDate() - diff);
        monYmd = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(dt.getDate()).padStart(2, '0')}`;
      }
      const wkR = monYmd ? allR.filter((r) => r.ymd >= monYmd && r.invest > 0) : [];
      const wkInv = wkR.reduce((a, r) => a + (r.invest || 0), 0);
      const wkRet = wkR.reduce((a, r) => a + (r.return || 0), 0);
      const wkHits = wkR.filter((r) => (r.return || 0) > 0).length;
      const wkRoi = wkInv > 0 ? (wkRet / wkInv) * 100 : null;
      const monDisp = monYmd ? `${Number(monYmd.slice(4, 6))}/${Number(monYmd.slice(6, 8))}〜` : '今週';
      const s = data.summary || {};
      if (wkRoi !== null) {
        skEl.innerHTML = `
          <div class="ps-kpi"><span>今週のAI推奨回収率（${esc(monDisp)}・参戦${wkR.length}R）</span><strong class="${wkRoi >= 100 ? 'pos' : ''}">${wkRoi.toFixed(1)}%</strong></div>
          <div class="ps-kpi"><span>今週の払戻 / 投資</span><strong>${fmtYen(wkRet)} / ${fmtYen(wkInv)}</strong></div>
          <div class="ps-kpi"><span>今週の的中数</span><strong>${wkHits} / ${wkR.length}R 的中</strong></div>
          <div class="ps-kpi"><span>全期間実績</span><strong>確定 ${s.settled_races || 0}R（AI実績タブで詳細公開）</strong></div>
        `;
      } else {
        skEl.innerHTML = `
          <div class="ps-kpi"><span>通算AI推奨回収率（参戦${s.bet_races || 0}R）</span><strong class="${s.roi >= 100 ? 'pos' : ''}">${Number(s.roi || 0).toFixed(1)}%</strong></div>
          <div class="ps-kpi"><span>通算払戻 / 投資</span><strong>${fmtYen(s.return)} / ${fmtYen(s.invest)}</strong></div>
          <div class="ps-kpi"><span>通算確定 ${s.settled_races || 0}R</span><strong>的中 ${s.hits || 0} / 参戦 ${s.bet_races || 0}R（見送り ${s.skipped_races || 0}R）</strong></div>
        `;
      }
    }

    const scEl = document.getElementById('portalSideChallenge');
    if (scEl) {
      const tc = data.track_challenge || {};
      const trs = (tc.tracks || []).slice(0, 4);
      scEl.innerHTML = trs.length
        ? trs
            .map((t) => {
              const cls = t.status === 'cleared' ? 'gold' : t.balance > 1000 ? 'pos' : t.status === 'bust' ? 'neg' : '';
              return `
                <div class="ps-row">
                  <span><strong>${esc(t.track)}</strong> <small>(${t.races_bet}R参戦)</small></span>
                  <strong class="${cls}">${fmtYen(t.balance)}</strong>
                </div>`;
            })
            .join('')
        : '<div class="ps-empty">開催データ待機中</div>';
    }

    const sfEl = document.getElementById('portalSideFive');
    if (sfEl) {
      const fg = data.five_race_games || {};
      const l5s = fg.loto5_summary || {};
      const w5s = fg.win5_summary || {};
      sfEl.innerHTML = `
        <div class="ps-row">
          <span><strong>地方 LOTO5 累計</strong><br><small>公式${l5s.total_games || 0}開催 / 完全的中${l5s.perfect_hits || 0}回</small></span>
          <strong class="${(l5s.roi_pct || 0) >= 100 ? 'gold' : ''}">${Number(l5s.roi_pct || 0).toFixed(1)}%<br><small>${fmtSignedYen(l5s.profit || 0)}</small></strong>
        </div>
        <div class="ps-row">
          <span><strong>中央 WIN5 累計</strong><br><small>公式${w5s.total_games || 0}開催 / 完全的中${w5s.perfect_hits || 0}回</small></span>
          <strong>${Number(w5s.roi_pct || 0).toFixed(1)}%<br><small>${fmtSignedYen(w5s.profit || 0)}</small></strong>
        </div>
      `;
    }
  }

  // =========================================================
  // 📡 時系列オッズレーダー（総合ボード・時系列チャート・歪みヒートマップ・ガイド）
  // =========================================================
  const radarState = {
    ymd: '',
    raceId: '',
    subTab: 'board', // 'board' | 'chart' | 'heatmap' | 'guide'
    sortBy: 'pop',
    selectedHorseNum: '',
    hmMode: 'umaren',
  };

  const RADAR_COLORS = ['#e11d48', '#2563eb', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#4f46e5'];

  function analyzeRadarRace(r) {
    const runners = r.runners || [];
    const hist = Array.isArray(r.odds_history) ? r.odds_history : [];
    const rows = runners.map((h) => {
      const num = String(h.num || '').padStart(2, '0');
      const curOdds = h.odds !== null && h.odds !== undefined ? Number(h.odds) : null;
      const curPop = h.pop !== null && h.pop !== undefined ? Number(h.pop) : 99;
      const series = [];
      hist.forEach((snap) => {
        const ov = (snap.odds || {})[num];
        if (ov !== null && ov !== undefined && Number(ov) > 0) {
          series.push({
            ts: snap.ts,
            odds: Number(ov),
            fuku: (snap.fuku || {})[num] ? Number(snap.fuku[num]) : null,
          });
        }
      });
      if (!series.length && curOdds && curOdds > 0) {
        series.push({ ts: '最新', odds: curOdds, fuku: null });
      }
      const firstOdds = series.length ? series[0].odds : curOdds;
      const lastOdds = curOdds || (series.length ? series[series.length - 1].odds : null);
      const dropPct = firstOdds && lastOdds && firstOdds > 0 ? ((lastOdds - firstOdds) / firstOdds) * 100.0 : 0.0;
      const prevOdds = series.length >= 2 ? series[series.length - 2].odds : firstOdds;
      const stepPct = prevOdds && lastOdds && prevOdds > 0 ? ((lastOdds - prevOdds) / prevOdds) * 100.0 : 0.0;
      const supportPct = lastOdds && lastOdds > 0 ? Math.min(95, (80.0 / lastOdds)) : 0.0;
      const aiProbPct =
        h.pred_win_prob !== null && h.pred_win_prob !== undefined
          ? Number(h.pred_win_prob) * 100.0
          : Math.max(3, Math.min(55, ((Number(h.ai_index) || 50) - 35) / 1.1));
      const ev = lastOdds && lastOdds > 0 ? (aiProbPct / 100.0) * lastOdds : 0.0;
      const yugami = aiProbPct - supportPct; // プラス＝市場よりAIが高評価（過小評価・旨味）
      const flags = [];
      if (dropPct <= -12.0) flags.push({ lbl: '🔥大口急落', cls: 'drop' });
      else if (dropPct <= -5.0) flags.push({ lbl: '⚡支持増', cls: 'up' });
      if (ev >= 1.15 && lastOdds && lastOdds <= 25) flags.push({ lbl: '⭐高EV', cls: 'ev' });
      if (yugami >= 6.0) flags.push({ lbl: '💎過小評価', cls: 'yugami' });

      return {
        num,
        waku: Number(h.waku) || 1,
        name: h.name || '',
        jockey: h.jockey || '',
        mark: h.mark || '',
        aiRank: Number(h.ai_rank) || 99,
        aiIndex: Number(h.ai_index) || 50,
        aiProbPct,
        odds: lastOdds,
        firstOdds,
        pop: curPop,
        dropPct,
        stepPct,
        supportPct,
        ev,
        yugami,
        series,
        flags,
      };
    });
    return { rows, hist };
  }

  function renderMiniSparkline(series, dropPct) {
    if (!series || series.length < 2) {
      return '<span class="rd-spark-wait">蓄積中</span>';
    }
    const vals = series.map((s) => s.odds);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(0.1, maxV - minV);
    const W = 84;
    const H = 26;
    const pts = vals
      .map((v, i) => {
        const x = 4 + (i / (vals.length - 1)) * (W - 8);
        // オッズ低下（人気上昇）ほど上に描画
        const y = 4 + ((v - minV) / span) * (H - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    const stroke = dropPct <= -5 ? '#e11d48' : dropPct >= 5 ? '#2563eb' : '#64748b';
    return `<svg class="rd-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline fill="none" stroke="${stroke}" stroke-width="2" points="${pts}" /></svg>`;
  }

  function renderOddsRadar() {
    if (!state.data) return;
    const allRaces = (state.data.races || []).filter((r) => (r.runners || []).length >= 3);
    if (!allRaces.length) return;

    const dates = Array.from(new Set(allRaces.map((r) => r.ymd))).sort().reverse();
    if (!radarState.ymd || !dates.includes(radarState.ymd)) {
      radarState.ymd = dates[0];
    }

    const dSel = document.getElementById('radarDateSelect');
    if (dSel) {
      dSel.innerHTML = dates
        .map((ym) => `<option value="${esc(ym)}">${esc(`${ym.slice(0, 4)}.${ym.slice(4, 6)}.${ym.slice(6, 8)}`)}</option>`)
        .join('');
      dSel.value = radarState.ymd;
    }

    const dayRaces = allRaces
      .filter((r) => r.ymd === radarState.ymd)
      .sort((a, b) => (a.post_time || '99:99').localeCompare(b.post_time || '99:99') || (a.race_num_int || 0) - (b.race_num_int || 0));

    if (!radarState.raceId || !dayRaces.some((r) => r.race_id === radarState.raceId)) {
      // 未確定の一番近いレースを優先選択
      const upcomingOrLive = dayRaces.find((r) => !r.settled);
      radarState.raceId = (upcomingOrLive || dayRaces[0])?.race_id || '';
    }

    const cntEl = document.getElementById('radarSideCount');
    if (cntEl) cntEl.textContent = `${dayRaces.length}R`;

    // 左サイドバー描画
    const listEl = document.getElementById('radarRaceList');
    if (listEl) {
      listEl.innerHTML = dayRaces
        .map((r) => {
          const isAct = r.race_id === radarState.raceId ? 'active' : '';
          const cr = r.confidence_rank || { rank: '見', cls: 'skip' };
          const snaps = (r.odds_history || []).length;
          return `
            <button type="button" class="rd-race-item ${isAct}" data-rd-rid="${esc(r.race_id)}">
              <div class="rd-race-top">
                <span><span class="rank-pill r-${esc(cr.cls)}">${esc(cr.rank)}</span> <strong>${esc(r.track)} ${esc(r.race_num)}</strong></span>
                <span class="rd-time">${esc(r.post_time || '')}</span>
              </div>
              <div class="rd-race-name">${esc(r.race_name)}</div>
              <div class="rd-race-meta">
                <span>${r.settled ? '確定済' : '監視中'}</span>
                <span>推移 ${snaps}点</span>
              </div>
            </button>`;
        })
        .join('');
      listEl.querySelectorAll('[data-rd-rid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          radarState.raceId = btn.dataset.rdRid;
          radarState.selectedHorseNum = '';
          renderOddsRadar();
        });
      });
    }

    const r = dayRaces.find((x) => x.race_id === radarState.raceId);
    if (!r) return;
    const { rows, hist } = analyzeRadarRace(r);

    // レースヘッダー描画
    const headEl = document.getElementById('radarRaceHeader');
    if (headEl) {
      const cr = r.confidence_rank || { rank: '見', label: '見送り', cls: 'skip' };
      headEl.innerHTML = `
        <div class="rd-head-row">
          <div>
            <div class="race-head-tags">
              <span class="ch-cat ${r.category === 'JRA' ? 'jra' : 'nar'}">${r.category === 'JRA' ? '中央 JRA' : '地方 OP'}</span>
              <span class="tag-rnum">${esc(r.track)} ${esc(r.race_num)}</span>
              <span class="rank-badge-lg r-${esc(cr.cls)}">予想度 ${esc(String(cr.label || '').replace('S（激アツ勝負）', 'S（期待値上位）').replace('A（勝負レース）', 'A（EV基準クリア）').replace('A（チャレンジ強）', 'A（EV基準クリア）').replace('B（チャレンジ枠）', 'B（条件付き）'))}</span>
              <span class="tag-date">${esc(r.date)} ${esc(r.post_time || '')}発走</span>
            </div>
            <h3 class="rd-title">${esc(r.race_name)}</h3>
          </div>
          <div class="rd-head-stats">
            <div><span>出走頭数</span><strong>${rows.length}頭</strong></div>
            <div><span>時系列点数</span><strong>${hist.length}スナップショット</strong></div>
            <button type="button" class="five-budget-apply" data-rd-to-board="${esc(r.race_id)}">馬柱を見る →</button>
          </div>
        </div>
      `;
      headEl.querySelector('[data-rd-to-board]')?.addEventListener('click', () => jumpToRace(r.race_id));
    }

    // 上部アラートカード（急落 or 高EV 上位4頭）
    const alertEl = document.getElementById('radarAlertGrid');
    if (alertEl) {
      const scored = [...rows]
        .filter((x) => x.odds && x.odds > 0)
        .sort((a, b) => (a.dropPct <= -10 ? -1 : 0) - (b.dropPct <= -10 ? -1 : 0) || b.ev - a.ev || a.dropPct - b.dropPct)
        .slice(0, 4);
      alertEl.innerHTML = scored
        .map((h) => {
          const isDrop = h.dropPct <= -10;
          const isEv = h.ev >= 1.1;
          const cardCls = isDrop ? 'is-drop' : isEv ? 'is-ev' : '';
          const dropStr = h.dropPct !== 0 ? `${h.dropPct > 0 ? '+' : ''}${h.dropPct.toFixed(1)}%` : '変化なし';
          return `
            <div class="rd-alert-card ${cardCls}" data-rd-hnum="${esc(h.num)}">
              <div class="rd-alert-top">
                <span class="sp-waku-num sp-waku-${Math.min(8, Math.max(1, h.waku))}" style="padding:2px 6px;border-radius:5px;">${esc(h.num)}</span>
                <strong class="rd-alert-name">${esc(h.name)}</strong>
                <span class="rd-alert-ev">EV ${h.ev.toFixed(2)}</span>
              </div>
              <div class="rd-alert-mid">
                <span>単勝 <strong>${h.odds.toFixed(1)}倍</strong>（${h.pop < 99 ? h.pop + '人気' : '-'}）</span>
                <span class="${h.dropPct < 0 ? 'neg' : 'pos'}">推移 ${esc(dropStr)}</span>
              </div>
              <div class="rd-alert-foot">
                <span>AI勝率 ${h.aiProbPct.toFixed(1)}% vs 支持 ${h.supportPct.toFixed(1)}%</span>
                <span>${h.flags.map((f) => f.lbl).join(' ') || '監視中'}</span>
              </div>
            </div>`;
        })
        .join('');
      alertEl.querySelectorAll('[data-rd-hnum]').forEach((card) => {
        card.addEventListener('click', () => {
          radarState.subTab = 'board';
          radarState.selectedHorseNum = card.dataset.rdHnum;
          renderOddsRadar();
        });
      });
    }

    // サブタブ active 同期
    document.querySelectorAll('.radar-subtab').forEach((b) => {
      b.classList.toggle('active', b.dataset.radarTab === radarState.subTab);
    });

    const bodyEl = document.getElementById('radarViewBody');
    if (!bodyEl) return;

    // サブタブ①：総合ボード
    if (radarState.subTab === 'board') {
      const sorted = [...rows].sort((a, b) => {
        if (radarState.sortBy === 'drop') return a.dropPct - b.dropPct || a.pop - b.pop;
        if (radarState.sortBy === 'ev') return b.ev - a.ev;
        if (radarState.sortBy === 'num') return Number(a.num) - Number(b.num);
        return a.pop - b.pop || (a.odds || 999) - (b.odds || 999);
      });
      const selHorse = sorted.find((x) => x.num === radarState.selectedHorseNum) || null;
      const snapDetailHtml = selHorse
        ? `
          <div class="rd-snap-panel">
            <div class="rd-snap-head">
              <strong>📌 ${esc(selHorse.num)} ${esc(selHorse.name)} 過去スナップショット推移（${selHorse.series.length}点）</strong>
              <button type="button" class="portal-mini-link" id="rdCloseSnap">閉じる ✕</button>
            </div>
            <div class="table-scroll">
              <table class="rd-snap-table">
                <thead><tr><th>時刻</th>${selHorse.series.map((s) => `<th>${esc(s.ts)}</th>`).join('')}</tr></thead>
                <tbody>
                  <tr><td>単勝オッズ</td>${selHorse.series.map((s) => `<td><strong>${s.odds.toFixed(1)}</strong></td>`).join('')}</tr>
                  <tr><td>支持率(%)</td>${selHorse.series.map((s) => `<td>${Math.min(95, 80 / s.odds).toFixed(1)}%</td>`).join('')}</tr>
                  <tr><td>複勝下限</td>${selHorse.series.map((s) => `<td>${s.fuku ? s.fuku.toFixed(1) : '—'}</td>`).join('')}</tr>
                </tbody>
              </table>
            </div>
          </div>`
        : '<div class="rd-snap-hint">💡 馬の行をクリックすると、時刻ごとのオッズ推移スナップショット詳細が表示されます。</div>';

      bodyEl.innerHTML = `
        <div class="table-scroll">
          <table class="rd-board-table">
            <thead>
              <tr>
                <th>枠/番</th>
                <th style="text-align:left;">馬名・騎手</th>
                <th>AI印</th>
                <th>AI勝率</th>
                <th>AI期待値</th>
                <th>単勝</th>
                <th>推移ミニグラフ</th>
                <th>初回比</th>
                <th>単勝支持率</th>
                <th>AI歪み</th>
                <th>検知フラグ</th>
              </tr>
            </thead>
            <tbody>
              ${sorted
                .map((h) => {
                  const isSel = h.num === radarState.selectedHorseNum ? 'is-selected' : '';
                  const dropCls = h.dropPct <= -10 ? 'drop-strong' : h.dropPct < 0 ? 'drop' : h.dropPct > 5 ? 'rise' : '';
                  const yugCls = h.yugami >= 5 ? 'yug-plus' : h.yugami <= -8 ? 'yug-minus' : '';
                  return `
                    <tr class="rd-row ${isSel}" data-rd-row="${esc(h.num)}">
                      <td><span class="sp-waku-num sp-waku-${Math.min(8, Math.max(1, h.waku))}" style="padding:2px 7px;border-radius:5px;font-weight:900;">${esc(h.num)}</span></td>
                      <td style="text-align:left;"><strong>${esc(h.name)}</strong><div style="font-size:11px;color:#64748b;">${esc(h.jockey)} / ${h.pop < 99 ? h.pop + '人気' : '-'}</div></td>
                      <td><strong>${esc(h.mark || '—')}</strong></td>
                      <td><strong>${h.aiProbPct.toFixed(1)}%</strong></td>
                      <td><strong class="${h.ev >= 1.1 ? 'pos-txt' : ''}">${h.ev.toFixed(2)}</strong></td>
                      <td><strong>${h.odds ? h.odds.toFixed(1) : '—'}</strong></td>
                      <td>${renderMiniSparkline(h.series, h.dropPct)}</td>
                      <td class="${dropCls}">${h.dropPct !== 0 ? (h.dropPct > 0 ? '+' : '') + h.dropPct.toFixed(1) + '%' : '0.0%'}</td>
                      <td>${h.supportPct.toFixed(1)}%</td>
                      <td class="${yugCls}">${h.yugami >= 0 ? '+' : ''}${h.yugami.toFixed(1)}%</td>
                      <td>${h.flags.map((f) => `<span class="rd-flag ${f.cls}">${esc(f.lbl)}</span>`).join(' ') || '<span style="color:#94a3b8;">—</span>'}</td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
        ${snapDetailHtml}
      `;
      bodyEl.querySelectorAll('tr[data-rd-row]').forEach((tr) => {
        tr.addEventListener('click', () => {
          const n = tr.dataset.rdRow;
          radarState.selectedHorseNum = radarState.selectedHorseNum === n ? '' : n;
          renderOddsRadar();
        });
      });
      document.getElementById('rdCloseSnap')?.addEventListener('click', () => {
        radarState.selectedHorseNum = '';
        renderOddsRadar();
      });
      return;
    }

    // サブタブ②：時系列チャート（対数スケール・オッズ低下ほど上に描画）
    if (radarState.subTab === 'chart') {
      const top8 = [...rows]
        .filter((h) => h.odds && h.odds > 0)
        .sort((a, b) => a.pop - b.pop || a.odds - b.odds)
        .slice(0, 8);
      const timestamps = hist.length ? hist.map((x) => x.ts) : ['現在'];
      const W = 740;
      const H = 310;
      const padL = 52;
      const padR = 20;
      const padT = 22;
      const padB = 34;
      const allOdds = [];
      top8.forEach((h) => h.series.forEach((s) => allOdds.push(s.odds)));
      const minLog = Math.log(Math.max(1.1, Math.min(...(allOdds.length ? allOdds : [1.5])) * 0.85));
      const maxLog = Math.log(Math.max(10.0, Math.max(...(allOdds.length ? allOdds : [20.0])) * 1.15));
      const yFor = (od) => padT + ((Math.log(Math.max(1.0, od)) - minLog) / Math.max(0.1, maxLog - minLog)) * (H - padT - padB);
      const xFor = (idx, total) => (total <= 1 ? (padL + W - padR) / 2 : padL + (idx / (total - 1)) * (W - padL - padR));

      const yTicks = [1.5, 2, 3, 5, 10, 20, 50].filter((v) => Math.log(v) >= minLog && Math.log(v) <= maxLog);
      const gridSvg = yTicks
        .map((v) => {
          const y = yFor(v);
          return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3,3" />
                  <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#64748b">${v}倍</text>`;
        })
        .join('');

      const linesSvg = top8
        .map((h, hi) => {
          const col = RADAR_COLORS[hi % RADAR_COLORS.length];
          const pts = h.series
            .map((s, si) => `${xFor(si, h.series.length).toFixed(1)},${yFor(s.odds).toFixed(1)}`)
            .join(' ');
          const dots = h.series
            .map((s, si) => `<circle cx="${xFor(si, h.series.length).toFixed(1)}" cy="${yFor(s.odds).toFixed(1)}" r="3.5" fill="${col}"><title>${esc(h.num)} ${esc(h.name)} (${s.ts}): ${s.odds}倍</title></circle>`)
            .join('');
          return `${h.series.length >= 2 ? `<polyline fill="none" stroke="${col}" stroke-width="2.4" points="${pts}" />` : ''}${dots}`;
        })
        .join('');

      const xLabels = timestamps
        .filter((_, idx) => timestamps.length <= 8 || idx % Math.ceil(timestamps.length / 8) === 0 || idx === timestamps.length - 1)
        .map((ts, idx, arr) => `<text x="${xFor(idx, arr.length).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#64748b">${esc(ts)}</text>`)
        .join('');

      bodyEl.innerHTML = `
        <div class="rd-chart-note">▲ 上に行くほど単勝オッズが下がって（人気急上昇して）います（対数スケール／上位8頭）</div>
        <div class="rd-chart-layout">
          <div class="rd-chart-svg-wrap">
            <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;">
              ${gridSvg}
              ${linesSvg}
              ${xLabels}
            </svg>
          </div>
          <div class="rd-chart-legend">
            ${top8
              .map((h, hi) => {
                const col = RADAR_COLORS[hi % RADAR_COLORS.length];
                return `
                  <div class="rd-leg-row">
                    <i style="background:${col};"></i>
                    <span class="rd-leg-num">${esc(h.num)}</span>
                    <span class="rd-leg-name">${esc(h.name.slice(0, 8))}</span>
                    <strong>${h.odds.toFixed(1)}倍</strong>
                  </div>`;
              })
              .join('')}
          </div>
        </div>
      `;
      return;
    }

    // サブタブ③：歪みヒートマップ（馬連・ワイド AI理論期待値マトリクス＋異常集中TOP8）
    if (radarState.subTab === 'heatmap') {
      const topN = [...rows]
        .filter((h) => h.odds && h.odds > 0)
        .sort((a, b) => a.pop - b.pop || a.odds - b.odds)
        .slice(0, 12);
      const combos = [];
      const mat = {};
      for (let i = 0; i < topN.length; i++) {
        for (let j = i + 1; j < topN.length; j++) {
          const a = topN[i];
          const b = topN[j];
          // Harville近似のAI理論連対確率 vs 市場オッズ近似から「歪み倍率（AI優位度）」を算出
          const pA = a.aiProbPct / 100.0;
          const pB = b.aiProbPct / 100.0;
          const mA = a.supportPct / 100.0;
          const mB = b.supportPct / 100.0;
          const aiPair = pA * (pB / Math.max(0.15, 1 - pA)) + pB * (pA / Math.max(0.15, 1 - pB));
          const mktPair = mA * (mB / Math.max(0.15, 1 - mA)) + mB * (mA / Math.max(0.15, 1 - mB));
          const umarenRatio = mktPair > 0 ? Math.min(3.5, Math.max(0.3, aiPair / mktPair)) : 1.0;
          const estUmaOdds = Math.max(1.8, a.odds * b.odds * 0.42);
          const estWideOdds = Math.max(1.2, a.odds * b.odds * 0.16);
          const key = `${a.num}-${b.num}`;
          mat[key] = { ratio: umarenRatio, estUmaOdds, estWideOdds };
          combos.push({
            key,
            a,
            b,
            ratio: umarenRatio,
            estUmaOdds,
            estWideOdds,
          });
        }
      }
      combos.sort((x, y) => y.ratio - x.ratio);

      const cellStyle = (val) => {
        if (val >= 1.35) return 'background:#fecaca;color:#991b1b;font-weight:900;';
        if (val >= 1.15) return 'background:#fee2e2;color:#b91c1c;font-weight:800;';
        if (val <= 0.75) return 'background:#dbeafe;color:#1e40af;';
        if (val <= 0.90) return 'background:#eff6ff;color:#1d4ed8;';
        return 'background:#f8fafc;color:#475569;';
      };

      const hmHead = topN.map((h) => `<th><span class="sp-waku-num sp-waku-${Math.min(8, Math.max(1, h.waku))}" style="padding:1px 5px;border-radius:4px;">${esc(h.num)}</span></th>`).join('');
      const hmRows = topN
        .map((a, i) => {
          const cells = topN
            .map((b, j) => {
              if (i === j) return '<td class="hm-diag">—</td>';
              const lo = i < j ? a : b;
              const hi = i < j ? b : a;
              const info = mat[`${lo.num}-${hi.num}`];
              if (!info) return '<td>-</td>';
              return `<td style="${cellStyle(info.ratio)}" title="${lo.num}-${hi.num} AI優位度 ${info.ratio.toFixed(2)}倍 / 想定馬連 ${info.estUmaOdds.toFixed(1)}倍">${info.ratio.toFixed(2)}</td>`;
            })
            .join('');
          return `<tr><th>${esc(a.num)} ${esc(a.name.slice(0, 6))}</th>${cells}</tr>`;
        })
        .join('');

      bodyEl.innerHTML = `
        <div class="rd-hm-layout">
          <div class="rd-hm-left">
            <div class="rd-chart-note">🔥 赤いセルほど「市場オッズに対してAI評価が圧倒的に高い（過小評価・旨味大）」組み合わせ（数値＝AI優位倍率）</div>
            <div class="table-scroll">
              <table class="rd-hm-table">
                <thead><tr><th>馬番 / 相手</th>${hmHead}</tr></thead>
                <tbody>${hmRows}</tbody>
              </table>
            </div>
          </div>
          <div class="rd-hm-right">
            <div class="rd-side-head" style="margin-bottom:8px;"><strong>🔥 歪み高EVランキング TOP8</strong></div>
            <div class="rd-rank-list">
              ${combos
                .slice(0, 8)
                .map(
                  (c, idx) => `
                <div class="rd-rank-item">
                  <div class="rd-rank-top">
                    <span class="bt-type uma">馬連 ${esc(c.key)}</span>
                    <strong class="rd-rank-ratio">${c.ratio.toFixed(2)}x</strong>
                  </div>
                  <div class="rd-rank-names">${esc(c.a.name.slice(0, 7))} × ${esc(c.b.name.slice(0, 7))}</div>
                  <div class="rd-rank-sub">想定馬連 ${c.estUmaOdds.toFixed(1)}倍 ／ 想定ワイド ${c.estWideOdds.toFixed(1)}倍</div>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
      return;
    }

    // サブタブ④：見方ガイド＆過去検証データ
    const settledAll = (state.data.races || []).filter((x) => x.settled && !x.cancelled);
    const byRank = { S: { n: 0, hit: 0, inv: 0, ret: 0 }, A: { n: 0, hit: 0, inv: 0, ret: 0 }, B: { n: 0, hit: 0, inv: 0, ret: 0 }, 見: { n: 0, hit: 0, inv: 0, ret: 0 } };
    settledAll.forEach((x) => {
      const rk = (x.confidence_rank || {}).rank || '見';
      if (!byRank[rk]) return;
      byRank[rk].n += 1;
      if (x.hit) byRank[rk].hit += 1;
      byRank[rk].inv += Number(x.invest || 0);
      byRank[rk].ret += Number(x.return || 0);
    });

    bodyEl.innerHTML = `
      <div class="rd-guide-wrap">
        <h3>📘 オッズレーダーの見方ガイド</h3>
        <div class="rd-guide-grid">
          <div class="rd-guide-card"><strong>🔥 大口急落（初回比 -12%以上）</strong><p>発売開始〜発走前にかけて単勝オッズが急激に下がっている馬。大口投票や直前気配の良化を示唆します。</p></div>
          <div class="rd-guide-card"><strong>⭐ 高EV（AI期待値 1.10以上）</strong><p>Hybrid AI v3.8（8,211R学習・135特徴量・4系統13モデル）の予測勝率 × 単勝オッズが 1.10 を超える馬。期待値プラスを狙える注目候補です。</p></div>
          <div class="rd-guide-card"><strong>💎 AI歪み（AI勝率 − 単勝支持率）</strong><p>プラスが大きいほど「実力の割に人気がない（過小評価）」状態。歪みヒートマップの赤いセルが狙い目です。</p></div>
        </div>
        <h3 style="margin-top:18px;">📊 競馬AIラボ ランク別 実績検証テーブル（全${settledAll.length}確定レース）</h3>
        <div class="table-scroll">
          <table class="rd-board-table">
            <thead>
              <tr><th>予想度ランク</th><th>レース数</th><th>的中数</th><th>的中率</th><th>総投資</th><th>総払戻</th><th>回収率</th></tr>
            </thead>
            <tbody>
              ${['S', 'A', 'B', '見']
                .map((rk) => {
                  const st = byRank[rk];
                  const hr = st.n > 0 ? ((st.hit / st.n) * 100).toFixed(1) + '%' : '—';
                  const roi = st.inv > 0 ? ((st.ret / st.inv) * 100).toFixed(1) + '%' : '見送り';
                  return `<tr><td><strong>${rk}ランク</strong></td><td>${st.n}R</td><td>${st.hit}R</td><td>${hr}</td><td>${fmtYen(st.inv)}</td><td>${fmtYen(st.ret)}</td><td><strong>${roi}</strong></td></tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  async function init() {
    try {
      state.data = await loadData();
      document.getElementById('lastUpdatedBadge').textContent = `更新: ${state.data.generated_at}`;
      renderPortalTop(state.data);
      renderKpis(state.data.summary, state.data.today_summary);
      renderTrackChallenge(state.data.track_challenge);
      renderFiveRaceGames(state.data.five_race_games);
      renderHighlights(state.data.top_hits);

      document.querySelectorAll('.portal-tab[data-panel-tab]').forEach((btn) => {
        btn.addEventListener('click', () => switchPortalPanel(btn.dataset.panelTab));
      });
      document.querySelectorAll('[data-goto-panel]').forEach((el) => {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          switchPortalPanel(el.dataset.gotoPanel);
        });
      });
      window.addEventListener('hashchange', () => {
        switchPortalPanel(resolvePanelFromHash(), false);
      });

      document.querySelectorAll('.five-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.five-tab').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          activeFiveTab = btn.dataset.fiveTab;
          activeFiveDate = 'all';
          renderFiveRaceGames(state.data.five_race_games);
        });
      });

      document.getElementById('fiveDateSelect')?.addEventListener('change', (e) => {
        activeFiveDate = e.target.value || 'all';
        renderFiveRaceGames(state.data.five_race_games);
      });

      const applyFiveBudget = (val) => {
        if (val === 'auto') {
          activeFiveBudget = 'auto';
        } else {
          const n = parseInt(val, 10);
          if (!Number.isFinite(n) || n < 1) return;
          activeFiveBudget = Math.min(500, n);
        }
        try {
          localStorage.setItem('k18_five_budget', String(activeFiveBudget));
        } catch {}
        renderFiveRaceGames(state.data.five_race_games);
      };

      document.querySelectorAll('.five-expert-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeFiveExpert = btn.dataset.fiveExpert || 'overall';
          document.querySelectorAll('.five-expert-btn').forEach((b) => {
            b.classList.toggle('active', b === btn);
          });
          if (state.data) renderFiveRaceGames(state.data.five_race_games);
        });
      });

      document.querySelectorAll('.five-budget-btn').forEach((btn) => {
        btn.addEventListener('click', () => applyFiveBudget(btn.dataset.fiveBudget));
      });
      document.getElementById('fiveBudgetApply')?.addEventListener('click', () => {
        const v = document.getElementById('fiveBudgetInput')?.value;
        if (v) applyFiveBudget(v);
      });
      document.getElementById('fiveBudgetInput')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const v = e.target.value;
          if (v) applyFiveBudget(v);
        }
      });
      renderSelector();
      renderDayRaceOverview();
      renderRaceDetail();
      renderChart();
      renderCategoryCompare(state.data.category_stats);
      renderBars('trackStats', state.data.track_stats, true);
      renderBars('betTypeStats', state.data.bet_type_stats, false);
      renderLedgerTable();
      switchPortalPanel(resolvePanelFromHash(), false);

      document.querySelectorAll('.cat-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.category = btn.dataset.cat;
          state.raceId = '';
          renderSelector();
          renderDayRaceOverview();
          renderRaceDetail();
          renderLedgerTable();
        });
      });

      document.getElementById('dateSelect').addEventListener('change', (e) => {
        state.ymd = e.target.value;
        state.track = '';
        state.raceId = '';
        renderSelector();
        renderDayRaceOverview();
        renderRaceDetail();
        renderLedgerTable();
      });

      document.querySelectorAll('.mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.mode-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          state.chartMode = btn.dataset.chartMode;
          renderChart();
        });
      });

      document.getElementById('ledgerCatFilter')?.addEventListener('change', () => {
        state.ledgerPage = 1;
        renderLedgerTable();
      });
      document.getElementById('ledgerStatusFilter').addEventListener('change', () => {
        state.ledgerPage = 1;
        renderLedgerTable();
      });
      document.getElementById('ledgerSearch').addEventListener('input', () => {
        state.ledgerPage = 1;
        renderLedgerTable();
      });

      // オッズレーダー イベント登録
      document.getElementById('radarDateSelect')?.addEventListener('change', (e) => {
        radarState.ymd = e.target.value;
        radarState.raceId = '';
        radarState.selectedHorseNum = '';
        renderOddsRadar();
      });
      document.getElementById('radarSortSelect')?.addEventListener('change', (e) => {
        radarState.sortBy = e.target.value;
        renderOddsRadar();
      });
      document.querySelectorAll('.radar-subtab').forEach((btn) => {
        btn.addEventListener('click', () => {
          radarState.subTab = btn.dataset.radarTab;
          renderOddsRadar();
        });
      });

      // 30秒ごとの自動データリロード（タブ・選択レース・スクロール位置を維持したまま最新オッズ・結果を即時反映）
      let autoReloadEnabled = true;
      let reloadCountdown = 30;
      const arBtn = document.getElementById('autoReloadToggle');
      const updateArBtn = () => {
        if (!arBtn) return;
        arBtn.classList.toggle('active', autoReloadEnabled);
        arBtn.textContent = autoReloadEnabled ? `自動更新 ${reloadCountdown}秒` : '自動更新 OFF';
      };
      arBtn?.addEventListener('click', () => {
        autoReloadEnabled = !autoReloadEnabled;
        reloadCountdown = 30;
        updateArBtn();
      });

      async function silentRefreshData() {
        try {
          const res = await fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' });
          if (!res.ok) return;
          const fresh = await res.json();
          if (!fresh || !Array.isArray(fresh.races)) return;
          state.data = fresh;
          window.K18_DATA = fresh;
          const badge = document.getElementById('lastUpdatedBadge');
          if (badge) {
            badge.textContent = `更新: ${fresh.generated_at}`;
            badge.classList.add('is-flashed');
            setTimeout(() => badge.classList.remove('is-flashed'), 900);
          }
          renderPortalTop(fresh);
          renderKpis(fresh.summary, fresh.today_summary);
          renderTrackChallenge(fresh.track_challenge);
          renderFiveRaceGames(fresh.five_race_games);
          renderHighlights(fresh.top_hits);
          renderSelector();
          renderDayRaceOverview();
          renderRaceDetail();
          if (activePortalPanel === 'ai') renderChart();
          if (activePortalPanel === 'radar') renderOddsRadar();
          renderCategoryCompare(fresh.category_stats);
          renderBars('trackStats', fresh.track_stats, true);
          renderBars('betTypeStats', fresh.bet_type_stats, false);
          renderLedgerTable();
        } catch (e) {
          console.warn('Auto refresh skipped:', e);
        }
      }

      setInterval(() => {
        if (!autoReloadEnabled || document.hidden) return;
        reloadCountdown -= 1;
        if (reloadCountdown <= 0) {
          reloadCountdown = 30;
          updateArBtn();
          silentRefreshData();
        } else {
          updateArBtn();
        }
      }, 1000);
      updateArBtn();
    } catch (err) {
      console.error(err);
      document.getElementById('raceDetailCard').innerHTML =
        `<div class="empty-box">データの読み込みに失敗しました: ${esc(err.message)}</div>`;
    }
  }

  init();
})();
