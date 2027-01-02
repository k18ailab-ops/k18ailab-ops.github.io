(() => {
  'use strict';

  const MY_MARKS_KEY = 'k18_my_marks_v1';
  const MY_MARKS_SEQ = ['', '◎', '○', '▲', '△', '☆', '×'];
  const MARKS_5 = ['◎', '○', '▲', '△', '☆'];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadMyMarks() {
    try {
      return JSON.parse(localStorage.getItem(MY_MARKS_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function saveMyMark(raceId, num, mark) {
    try {
      const store = loadMyMarks();
      if (!store[raceId]) store[raceId] = {};
      if (mark) store[raceId][num] = mark;
      else delete store[raceId][num];
      localStorage.setItem(MY_MARKS_KEY, JSON.stringify(store));
    } catch {
      // ignore storage errors
    }
  }

  function parseAvgPassing(runner) {
    const pasts = Array.isArray(runner.pasts) ? runner.pasts : [];
    const vals = [];
    pasts.slice(0, 3).forEach((p) => {
      const ps = String((p && p.passing) || '').trim();
      if (!ps) return;
      const parts = ps.split('-').map((x) => Number(x)).filter((n) => n > 0);
      if (parts.length) vals.push(parts[0]);
    });
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }

  function estimateRunningStyle(runner, fieldSize) {
    const avgP = parseAvgPassing(runner);
    const fs = Math.max(6, Number(fieldSize) || 12);
    if (avgP == null) {
      if (runner.has_pace) return { idx: 1, label: '先行' };
      return { idx: 2, label: '差し' };
    }
    const r = avgP / fs;
    if (avgP <= 2.2 || r <= 0.18) return { idx: 0, label: '逃げ' };
    if (avgP <= 4.8 || r <= 0.42 || runner.has_pace) return { idx: 1, label: '先行' };
    if (r <= 0.72) return { idx: 2, label: '差し' };
    return { idx: 3, label: '追込' };
  }

  function renderStyleMeter(style) {
    // 4コマ脚質インジケーター（逃げ[0]・先行[1]・差し[2]・追込[3]）
    const cells = [0, 1, 2, 3].map((i) => (
      i === style.idx
        ? '<span class="aim-st-cell on">◀</span>'
        : '<span class="aim-st-cell">◁</span>'
    )).join('');
    return `<div class="aim-style-meter" title="脚質目安：${esc(style.label)}">${cells}</div>`;
  }

  function assignTop5Marks(scoredList) {
    const map = {};
    const valid = scoredList.filter((x) => x.score !== null && Number.isFinite(x.score));
    valid.sort((a, b) => b.score - a.score);
    valid.slice(0, 5).forEach((x, idx) => {
      map[x.num] = MARKS_5[idx];
    });
    return map;
  }

  function buildMatrixData(race) {
    const runners = Array.isArray(race.runners) ? race.runners : [];
    const fieldSize = runners.length || 12;
    const exps = race.experts || {};

    const expertMap = (key) => {
      const mp = {};
      const e = exps[key];
      if (e && Array.isArray(e.picks)) {
        e.picks.forEach((p, idx) => {
          const num = String(p.num || '').padStart(2, '0');
          if (num) mp[num] = p.mark || MARKS_5[idx] || '';
        });
      }
      return mp;
    };

    // 1〜4: 公式AI専門家4名
    const colCore = expertMap('overall');
    const colShield = expertMap('steady');
    const colSniper = expertMap('upset');
    const colTerra = expertMap('bias');

    // 5: 純粋実力（オッズ非使用 abil_rank）
    const colAbil = assignTop5Marks(
      runners.map((h) => ({
        num: String(h.num || '').padStart(2, '0'),
        score: h.abil_rank && Number(h.abil_rank) < 90 ? -Number(h.abil_rank) : null,
      }))
    );

    // 6: 複勝圏重視（pred_top3_prob）
    const colTop3 = assignTop5Marks(
      runners.map((h) => ({
        num: String(h.num || '').padStart(2, '0'),
        score: h.pred_top3_prob != null ? Number(h.pred_top3_prob) : null,
      }))
    );

    // 7: 近走重視（直近3走の着順・着差）
    const colRecent = assignTop5Marks(
      runners.map((h) => {
        const pasts = Array.isArray(h.pasts) ? h.pasts.slice(0, 3) : [];
        if (!pasts.length) return { num: String(h.num || '').padStart(2, '0'), score: null };
        let sum = 0;
        let cnt = 0;
        pasts.forEach((p, i) => {
          const w = i === 0 ? 1.5 : (i === 1 ? 1.0 : 0.7);
          const rk = Number(p.rank || p.pos);
          if (rk > 0) {
            const diffPen = p.diff != null ? Math.min(3.0, Math.max(0, Number(p.diff))) * 1.5 : 0;
            sum += (20 - Math.min(18, rk) - diffPen) * w;
            cnt += w;
          }
        });
        return { num: String(h.num || '').padStart(2, '0'), score: cnt > 0 ? sum / cnt : null };
      })
    );

    // 8: 先行展開（通過順＋先行力）
    const colPace = assignTop5Marks(
      runners.map((h) => {
        const avgP = parseAvgPassing(h);
        const base = avgP != null ? (20 - avgP) : (h.has_pace ? 15 : 8);
        const bonus = h.has_pace ? 3.5 : 0;
        const winBonus = Number(h.pred_win_prob || 0) * 8;
        return { num: String(h.num || '').padStart(2, '0'), score: base + bonus + winBonus };
      })
    );

    // 9: 期待値EV重視（ev_win / ev_abil）
    const colEv = assignTop5Marks(
      runners.map((h) => {
        const ev = h.ev_win != null ? Number(h.ev_win) : (h.ev_abil != null ? Number(h.ev_abil) : null);
        return { num: String(h.num || '').padStart(2, '0'), score: ev && ev > 0 ? ev : null };
      })
    );

    const columns = [
      { key: 'core', label: 'K18総合', bar: '#0f172a', map: colCore },
      { key: 'shield', label: 'SHIELD', bar: '#16a34a', map: colShield },
      { key: 'sniper', label: 'SNIPER', bar: '#dc2626', map: colSniper },
      { key: 'terra', label: 'TERRA', bar: '#0284c7', map: colTerra },
      { key: 'abil', label: '純粋実力', bar: '#7c3aed', map: colAbil },
      { key: 'top3', label: '複勝圏重視', bar: '#0d9488', map: colTop3 },
      { key: 'recent', label: '近走重視', bar: '#d97706', map: colRecent },
      { key: 'pace', label: '先行展開', bar: '#ea580c', map: colPace },
      { key: 'ev', label: '期待値EV', bar: '#be185d', map: colEv },
    ];

    const rows = runners.map((h) => {
      const num = String(h.num || '').padStart(2, '0');
      const waku = Math.min(8, Math.max(1, Number(h.waku) || Math.ceil((Number(num) || 1) / 2)));
      const hasOdds = h.odds != null && Number(h.odds) > 0 && Number(h.odds) < 999 && Number(h.odds) !== 99.9;
      const oddsVal = hasOdds ? Number(h.odds) : null;
      const popVal = hasOdds ? Number(h.pop_rank || h.pop || 0) : 0;
      const aiIdx = h.ai_index != null ? Number(h.ai_index) : (h.ai_score != null ? Number(h.ai_score) : null);
      const style = estimateRunningStyle(h, fieldSize);

      const marksByCol = {};
      const counts = { '◎': 0, '○': 0, '▲': 0, '△': 0, '☆': 0 };
      columns.forEach((col) => {
        const mk = col.map[num] || '';
        marksByCol[col.key] = mk;
        if (mk && counts[mk] != null) counts[mk] += 1;
      });

      const isAna = Boolean(
        h.is_ana_pick
        || (h.ev_win != null && Number(h.ev_win) >= 1.15 && oddsVal != null && oddsVal >= 6.0)
        || ((colSniper[num] === '◎' || colSniper[num] === '○') && popVal >= 4)
      );

      return {
        num,
        numInt: parseInt(num, 10) || 99,
        waku,
        name: h.name || '',
        jockey: h.jockey || '',
        kinryo: h.kinryo || '',
        sex_age: h.sex_age || '',
        oddsVal,
        popVal,
        aiIdx,
        isAna,
        anaReason: (h.ana_reasons || []).join(' / '),
        style,
        counts,
        marksByCol,
      };
    });

    return { columns, rows };
  }

  function renderMarkGlyph(mk) {
    if (!mk) return '';
    const clsMap = { '◎': 'm-hon', '○': 'm-tai', '▲': 'm-tan', '△': 'm-ren', '☆': 'm-hoshi' };
    return `<span class="aim-mk ${clsMap[mk] || ''}">${esc(mk)}</span>`;
  }

  function mount(containerEl, race) {
    if (!containerEl || !race) return;
    const runners = race.runners || [];
    if (!runners.length) {
      containerEl.innerHTML = '<div class="empty-box" style="padding:20px;">このレースの出走馬データはまだ記録されていません。</div>';
      return;
    }

    const { columns, rows } = buildMatrixData(race);
    let sortKey = 'num';
    let sortDir = 1; // 1: asc, -1: desc

    const markWeight = { '◎': 5, '○': 4, '▲': 3, '△': 2, '☆': 1, '': 0 };

    function draw() {
      const myMarks = loadMyMarks()[race.race_id] || {};
      const sorted = [...rows].sort((a, b) => {
        if (sortKey === 'num') return (a.numInt - b.numInt) * sortDir;
        if (sortKey === 'odds') return ((a.oddsVal ?? 9999) - (b.oddsVal ?? 9999)) * sortDir;
        if (sortKey === 'ai') return ((b.aiIdx ?? -1) - (a.aiIdx ?? -1)) * sortDir;
        if (sortKey === 'ana') return ((b.isAna ? 1 : 0) - (a.isAna ? 1 : 0)) * sortDir || (a.numInt - b.numInt);
        if (['◎', '○', '▲', '△', '☆'].includes(sortKey)) {
          return (b.counts[sortKey] - a.counts[sortKey]) * sortDir || ((b.aiIdx ?? -1) - (a.aiIdx ?? -1));
        }
        const wa = markWeight[a.marksByCol[sortKey] || ''] || 0;
        const wb = markWeight[b.marksByCol[sortKey] || ''] || 0;
        return (wb - wa) * sortDir || ((b.aiIdx ?? -1) - (a.aiIdx ?? -1));
      });

      const sortArrow = (k) => (sortKey === k ? (sortDir === 1 ? '▲' : '▼') : '⌄');

      containerEl.innerHTML = `
        <div class="aim-toolbar">
          <div class="aim-toolbar-info">
            <strong>AI予想マトリクス（全9モデル印一覧・無料公開）</strong>
            <span>列見出しクリックで並び替え ／ 印欄クリックでMY印を保存</span>
          </div>
          <div class="aim-quick-sorts">
            <button type="button" class="aim-qbtn ${sortKey === 'num' ? 'active' : ''}" data-aim-qsort="num">馬番順</button>
            <button type="button" class="aim-qbtn ${sortKey === 'ai' ? 'active' : ''}" data-aim-qsort="ai">期待度順</button>
            <button type="button" class="aim-qbtn ${sortKey === '◎' ? 'active' : ''}" data-aim-qsort="◎">◎合計順</button>
            <button type="button" class="aim-qbtn ${sortKey === 'odds' ? 'active' : ''}" data-aim-qsort="odds">人気順</button>
          </div>
        </div>
        <div class="aim-scroll">
          <table class="aim-table">
            <thead>
              <tr class="aim-group-row">
                <th colspan="6" class="aim-grp-blank"></th>
                <th colspan="5" class="aim-grp-title">予想印合計</th>
                <th colspan="${columns.length}" class="aim-grp-title is-ai">競馬AIラボ 専門家＆特化AI（全9評価）</th>
              </tr>
              <tr class="aim-head-row">
                <th class="aim-th-v aim-sort" data-aim-sort="num"><span>馬番</span><i class="aim-sarr">${sortArrow('num')}</i></th>
                <th class="aim-th-v"><span>MY印</span></th>
                <th class="aim-th-horse">馬名<br><small>騎手(斤量) / 脚質</small></th>
                <th class="aim-th-num aim-sort" data-aim-sort="odds">単勝<br>オッズ<br>人気 <i class="aim-sarr">${sortArrow('odds')}</i></th>
                <th class="aim-th-v aim-sort" data-aim-sort="ana"><span>AI穴馬</span><i class="aim-sarr">${sortArrow('ana')}</i></th>
                <th class="aim-th-v aim-sort" data-aim-sort="ai"><span>期待度</span><i class="aim-sarr">${sortArrow('ai')}</i></th>
                <th class="aim-th-cnt aim-sort" data-aim-sort="◎"><span>本命</span><b>◎</b><i class="aim-sarr">${sortArrow('◎')}</i></th>
                <th class="aim-th-cnt aim-sort" data-aim-sort="○"><span>対抗</span><b>○</b><i class="aim-sarr">${sortArrow('○')}</i></th>
                <th class="aim-th-cnt aim-sort" data-aim-sort="▲"><span>単穴</span><b>▲</b><i class="aim-sarr">${sortArrow('▲')}</i></th>
                <th class="aim-th-cnt aim-sort" data-aim-sort="△"><span>連下</span><b>△</b><i class="aim-sarr">${sortArrow('△')}</i></th>
                <th class="aim-th-cnt aim-sort" data-aim-sort="☆"><span>穴星</span><b>☆</b><i class="aim-sarr">${sortArrow('☆')}</i></th>
                ${columns.map((c) => `
                  <th class="aim-th-ai aim-sort" data-aim-sort="${esc(c.key)}" style="--ai-bar:${esc(c.bar)};">
                    <span class="aim-vtxt">${esc(c.label)}</span>
                    <i class="aim-sarr">${sortArrow(c.key)}</i>
                  </th>
                `).join('')}
              </tr>
            </thead>
            <tbody>
              ${sorted.map((r) => {
                const myMk = myMarks[r.num] || '';
                const popCls = r.popVal === 1 ? 'is-p1' : (r.popVal === 2 ? 'is-p2' : (r.popVal === 3 ? 'is-p3' : ''));
                const oddsTxt = r.oddsVal != null ? r.oddsVal.toFixed(1) : '—';
                const popTxt = r.popVal > 0 && r.popVal < 90 ? `${r.popVal}人気` : '';
                const aiTxt = r.aiIdx != null ? r.aiIdx.toFixed(1) : '—';
                const jkTxt = [r.jockey, r.kinryo ? `(${r.kinryo})` : ''].filter(Boolean).join(' ');
                return `
                  <tr class="${r.counts['◎'] >= 3 ? 'is-hot-row' : ''}">
                    <td class="aim-td-num waku-bg-${r.waku}">${esc(Number(r.num))}</td>
                    <td class="aim-td-my">
                      <button type="button" class="aim-my-btn ${myMk ? 'has-mk' : ''}" data-aim-my="${esc(r.num)}" title="クリックでMY印を切替">${esc(myMk || '--')}</button>
                    </td>
                    <td class="aim-td-horse">
                      <div class="aim-horse-top">
                        <strong class="aim-hname">${esc(r.name)}</strong>
                        ${r.sex_age ? `<span class="aim-sex">${esc(r.sex_age)}</span>` : ''}
                      </div>
                      <div class="aim-horse-sub">
                        <span class="aim-jk">${esc(jkTxt)}</span>
                        ${renderStyleMeter(r.style)}
                      </div>
                    </td>
                    <td class="aim-td-odds">
                      <div class="aim-odds-val ${r.oddsVal != null && r.oddsVal < 10 ? 'is-red' : ''}">${esc(oddsTxt)}</div>
                      ${popTxt ? `<span class="aim-pop-tag ${popCls}">${esc(popTxt)}</span>` : ''}
                    </td>
                    <td class="aim-td-ana">
                      ${r.isAna ? `<span class="aim-ana-badge" title="${esc(r.anaReason || 'AI穴馬候補')}">穴</span>` : ''}
                    </td>
                    <td class="aim-td-ai"><strong>${esc(aiTxt)}</strong></td>
                    <td class="aim-td-cnt ${r.counts['◎'] > 0 ? 'has-hon' : ''}">${r.counts['◎']}</td>
                    <td class="aim-td-cnt">${r.counts['○']}</td>
                    <td class="aim-td-cnt">${r.counts['▲']}</td>
                    <td class="aim-td-cnt">${r.counts['△']}</td>
                    <td class="aim-td-cnt">${r.counts['☆']}</td>
                    ${columns.map((c) => `<td class="aim-td-mk">${renderMarkGlyph(r.marksByCol[c.key])}</td>`).join('')}
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      containerEl.querySelectorAll('[data-aim-sort]').forEach((th) => {
        th.addEventListener('click', () => {
          const k = th.dataset.aimSort;
          if (sortKey === k) sortDir *= -1;
          else { sortKey = k; sortDir = 1; }
          draw();
        });
      });

      containerEl.querySelectorAll('[data-aim-qsort]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sortKey = btn.dataset.aimQsort;
          sortDir = 1;
          draw();
        });
      });

      containerEl.querySelectorAll('[data-aim-my]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const num = btn.dataset.aimMy;
          const cur = (loadMyMarks()[race.race_id] || {})[num] || '';
          const next = MY_MARKS_SEQ[(MY_MARKS_SEQ.indexOf(cur) + 1) % MY_MARKS_SEQ.length];
          saveMyMark(race.race_id, num, next);
          draw();
        });
      });
    }

    draw();
  }

  window.K18_AI_MATRIX = { mount };
})();
