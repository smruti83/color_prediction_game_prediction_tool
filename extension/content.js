(() => {
  if (window.__wingoAnalyzerInstalledV12) return;
  window.__wingoAnalyzerInstalledV12 = true;

  const Parser = window.WingoHistoryParser;
  if (!Parser) {
    console.error('[WinGo Analyzer] history_parser.js was not loaded.');
    return;
  }

  const style = document.createElement('style');
  style.textContent = `
    #wingo-ai-launch{position:fixed;right:18px;bottom:22px;z-index:2147483647;background:#102b22;color:#fff;border:2px solid #20c997;border-radius:999px;padding:12px 16px;font:700 14px Arial;box-shadow:0 4px 18px #0006;cursor:pointer}
    #wingo-ai-panel{position:fixed;right:18px;bottom:78px;width:340px;max-height:76vh;overflow:auto;z-index:2147483647;background:#102b22;color:#fff;border:1px solid #20c997;border-radius:14px;padding:14px;font:13px Arial;box-shadow:0 4px 22px #0008}
    #wingo-ai-panel button{background:#08a879;color:white;border:0;border-radius:8px;padding:9px;margin:4px 2px;cursor:pointer}
    #wingo-ai-panel input{width:64px;padding:6px}
    #wingo-ai-panel pre{white-space:pre-wrap;max-height:260px;overflow:auto;color:#d9f7ec;font:12px/1.4 monospace}
    #wingo-ai-close{float:right;background:#555!important}
    #wingo-ai-status{display:block;line-height:1.4;margin:8px 0;color:#d9f7ec}
  `;
  (document.head || document.documentElement).appendChild(style);

  const launch = document.createElement('button');
  launch.id = 'wingo-ai-launch';
  launch.textContent = '✦ AI History';
  document.documentElement.appendChild(launch);

  let panel = null;
  const state = { running: false, rows: new Map(), stopRequested: false };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  function allRoots() {
    const roots = [document];
    const seen = new Set(roots);
    for (let i = 0; i < roots.length; i++) {
      let elements = [];
      try { elements = [...roots[i].querySelectorAll('*')]; } catch (_) {}
      for (const el of elements) {
        try {
          if (el.shadowRoot && !seen.has(el.shadowRoot)) {
            seen.add(el.shadowRoot);
            roots.push(el.shadowRoot);
          }
        } catch (_) {}
        if (el.tagName === 'IFRAME') {
          try {
            const doc = el.contentDocument;
            if (doc && !seen.has(doc)) {
              seen.add(doc);
              roots.push(doc);
            }
          } catch (_) { /* cross-origin frames cannot be inspected */ }
        }
      }
    }
    return roots;
  }

  function elementsInRoots(roots = allRoots()) {
    const out = [];
    for (const root of roots) {
      try { out.push(...root.querySelectorAll('*')); } catch (_) {}
    }
    return [...new Set(out)];
  }

  function visible(el) {
    try {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    } catch (_) { return true; }
  }

  function textOf(el) {
    return Parser.normalizeText(el.innerText || el.textContent || '');
  }

  function extractRows() {
    const best = new Map();
    const els = elementsInRoots();
    for (const el of els) {
      if (!visible(el)) continue;
      const txt = textOf(el);
      if (!txt || txt.length > 240) continue;
      const row = Parser.parseRowText(txt);
      if (!row) continue;
      const prev = best.get(row.period);
      if (!prev || row.rawText.length < prev.rawText.length) best.set(row.period, row);
    }
    return [...best.values()].map(({ rawText, ...r }) => r);
  }

  function pageCounter() {
    const els = elementsInRoots();
    let matches = [];
    for (const el of els) {
      if (!visible(el)) continue;
      const txt = textOf(el);
      const m = /^(\d+)\s*\/\s*(\d+)$/.exec(txt);
      if (m) matches.push({ current: Number(m[1]), total: Number(m[2]), el });
    }
    matches.sort((a, b) => textOf(a.el).length - textOf(b.el).length);
    if (matches.length) return matches[0];
    const body = Parser.normalizeText(document.body?.innerText || '');
    const m = /(?:^|\s)(\d+)\s*\/\s*(\d{2,})(?:\s|$)/.exec(body);
    return m ? { current: Number(m[1]), total: Number(m[2]), el: null } : null;
  }

  function isClickable(el) {
    if (!el || !visible(el)) return false;
    const tag = el.tagName || '';
    const role = el.getAttribute?.('role') || '';
    const cls = typeof el.className === 'string' ? el.className : '';
    const cursor = (() => { try { return getComputedStyle(el).cursor; } catch (_) { return ''; } })();
    return tag === 'BUTTON' || tag === 'A' || role === 'button' || el.hasAttribute?.('tabindex') ||
      typeof el.onclick === 'function' || cursor === 'pointer' || /next|page|arrow|pagination/i.test(cls);
  }

  function nextButton() {
    const pc = pageCounter();
    if (!pc?.el) return null;
    const pcRect = pc.el.getBoundingClientRect();
    let ancestor = pc.el;
    for (let level = 0; level < 8 && ancestor; level++, ancestor = ancestor.parentElement) {
      let candidates = [];
      try { candidates = [...ancestor.querySelectorAll('button,a,[role="button"],[tabindex],svg,[class],div,span')]; } catch (_) {}
      const scored = candidates.filter(isClickable).map(el => {
        const r = el.getBoundingClientRect();
        const verticalDistance = Math.max(0, r.top - pcRect.bottom, pcRect.top - r.bottom);
        const toRight = r.left >= pcRect.left - 8;
        const area = Math.max(1, r.width * r.height);
        return { el, r, verticalDistance, area, toRight };
      }).filter(x => x.toRight && x.verticalDistance < 36 && x.r.left > pcRect.left + 3 && x.r.width < 100 && x.r.height < 100);
      if (scored.length) {
        scored.sort((a, b) => a.r.left - b.r.left || a.area - b.area);
        // Prefer the nearest clickable control to the right of the current page counter.
        return scored[0].el;
      }
    }

    // Accessible-label fallback for pagination controls.
    const labeled = elementsInRoots().filter(el => {
      const label = `${el.getAttribute?.('aria-label') || ''} ${el.getAttribute?.('title') || ''} ${el.className || ''}`;
      return /next/i.test(label) && isClickable(el);
    });
    return labeled[0] || null;
  }

  function diagnostics() {
    const roots = allRoots();
    const els = elementsInRoots(roots);
    const snippets = [];
    for (const el of els) {
      if (!visible(el)) continue;
      const txt = textOf(el);
      if (txt && /20\d{9,13}/.test(txt) && txt.length < 180) {
        snippets.push({ tag: el.tagName, className: typeof el.className === 'string' ? el.className.slice(0, 90) : '', text: txt });
      }
      if (snippets.length >= 12) break;
    }
    return {
      pageUrl: location.href,
      pageTitle: document.title,
      rootsChecked: roots.length,
      elementsChecked: els.length,
      periodTextCandidates: snippets
    };
  }

  function showPanel() {
    if (panel) { panel.remove(); panel = null; return; }
    panel = document.createElement('div');
    panel.id = 'wingo-ai-panel';
    panel.innerHTML = `
      <button id="wingo-ai-close">Close</button>
      <b>WinGo History Analyzer</b>
      <p>Read-only: reads visible history and pagination. It never places bets or reads passwords/OTPs.</p>
      <label>Pages to scan: <input id="wingo-pages" type="number" min="1" max="288" value="200"></label>
      <p><button id="wingo-scan">Scan history + analyze</button><button id="wingo-stop" style="background:#8b3d3d">Stop</button></p>
      <small id="wingo-ai-status">Open the Game History tab, ensure the period/number/Big-Small rows and page counter are visible, then scan.</small>
      <pre id="wingo-result"></pre>`;
    document.documentElement.appendChild(panel);
    panel.querySelector('#wingo-ai-close').onclick = () => { panel.remove(); panel = null; };
    panel.querySelector('#wingo-scan').onclick = scan;
    panel.querySelector('#wingo-stop').onclick = () => { state.stopRequested = true; status('Stopping after the current page…'); };
  }
  launch.onclick = showPanel;

  function status(message) {
    if (panel) panel.querySelector('#wingo-ai-status').textContent = message;
  }
  function result(message) {
    if (panel) panel.querySelector('#wingo-result').textContent = message;
  }

  async function waitForPageChange(oldFirstPeriod, oldPage) {
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      const rows = extractRows();
      const pc = pageCounter();
      const newFirst = rows[0]?.period || '';
      if ((newFirst && newFirst !== oldFirstPeriod) || (pc && oldPage && pc.current !== oldPage)) return true;
    }
    return false;
  }

  function readableReport(out) {
    if (!out || typeof out !== 'object') return 'Analyzer returned an unreadable response.';
    if (out.status !== 'ok') {
      const reason = out.message || out.error || `Analyzer status: ${out.status || 'unknown'}`;
      return [
        `PREDICTION NOT GENERATED`,
        reason,
        `Clean unique rounds collected: ${out.rounds ?? 'unknown'}`,
        `Minimum rounds required: ${out.minimum_rounds ?? 'see analyzer message'}`,
        'No number or Big/Small estimate is available until the data/training requirement is met.'
      ].join('\n');
    }
    const candidates = (out.number_candidates || []).map((x, i) => `${i + 1}. ${x.number} — ${x.probability_percent}%`).join('\n');
    const best = out.next_result_estimate || (out.number_candidates || [])[0] || null;
    const bs = out.big_small || {};
    const evaluation = out.model_evaluation || {};
    return [
      `NEXT RESULT NUMBER ESTIMATE: ${best ? best.number : 'not available'}`,
      `Model probability for top candidate: ${best ? best.probability_percent + '%' : 'n/a'}`,
      '',
      `Top 3 number candidates:\n${candidates || 'not available'}`,
      '',
      `Big estimate: ${bs.Big_percent ?? 'n/a'}%`,
      `Small estimate: ${bs.Small_percent ?? 'n/a'}%`,
      `Chronological holdout accuracy: ${out.ensemble_holdout_accuracy_percent ?? 'n/a'}%`,
      `Training-majority baseline: ${out.training_majority_baseline_percent ?? 'n/a'}%`,
      `Individual model scores: ${JSON.stringify(evaluation)}`,
      `Predictive edge demonstrated: ${out.predictive_edge_demonstrated === true ? 'yes on this holdout only' : 'no'}`,
      `Assessment: ${out.assessment || 'Experimental statistical estimates; no guaranteed outcome.'}`,
      `Warning: ${out.warning || 'Not a guaranteed prediction. Do not treat as betting advice.'}`
    ].join('\n');
  }

  async function scan() {
    if (state.running || !panel) return;
    const input = panel.querySelector('#wingo-pages');
    const wanted = Math.max(1, Math.min(288, Number(input.value) || 200));
    state.running = true;
    state.stopRequested = false;
    state.rows.clear();
    result('');
    try {
      let first = extractRows();
      if (!first.length) {
        const d = diagnostics();
        status('No history rows detected in the page context. Check the diagnostic details below.');
        result(JSON.stringify(d, null, 2));
        return;
      }

      let pc = pageCounter();
      status(`Detected ${first.length} history rows${pc ? ` on page ${pc.current}/${pc.total}` : ''}. Starting scan…`);
      let pagesRead = 0;
      while (pagesRead < wanted && !state.stopRequested) {
        const rows = extractRows();
        for (const row of rows) state.rows.set(row.period, row);
        pagesRead += 1;
        const counter = pageCounter();
        status(`Read ${pagesRead}/${wanted} requested page(s)${counter ? `; site page ${counter.current}/${counter.total}` : ''}; unique rounds ${state.rows.size}.`);
        if (pagesRead >= wanted || (counter && counter.current >= counter.total)) break;

        const next = nextButton();
        if (!next) {
          status(`Stopped after ${pagesRead} page(s): could not identify the Next control. Collected ${state.rows.size} rounds.`);
          result(JSON.stringify(diagnostics(), null, 2));
          break;
        }
        const oldFirst = rows[0]?.period || '';
        const oldPage = counter?.current || null;
        next.click();
        const changed = await waitForPageChange(oldFirst, oldPage);
        if (!changed) {
          status(`Stopped after ${pagesRead} page(s): the history page did not change after Next. Collected ${state.rows.size} rounds.`);
          result(JSON.stringify(diagnostics(), null, 2));
          break;
        }
        await sleep(150);
      }

      const data = [...state.rows.values()].sort((a, b) => String(a.period).localeCompare(String(b.period)));
      if (!data.length) {
        status('No history rows collected.');
        result(JSON.stringify(diagnostics(), null, 2));
        return;
      }
      status(`Collected ${data.length} unique rounds from ${pagesRead} page(s). Sending to local analyzer…`);
      const response = await fetch('http://127.0.0.1:8765/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: location.href, title: document.title, rows: data })
      });
      if (!response.ok) throw new Error(`Local analyzer returned HTTP ${response.status}. Keep the local analyzer running.`);
      const out = await response.json();
      result(readableReport(out));
      status(`Done: ${data.length} unique rounds from ${pagesRead} page(s). These are experimental estimates, not guaranteed predictions.`);

      // Automatic CSV downloads are disabled. Use manual export only if added later.
    } catch (error) {
      status(`Error: ${error.message}`);
      result('Check that the local analyzer is running at http://127.0.0.1:8765/health.');
    } finally {
      state.running = false;
      state.stopRequested = false;
    }
  }
})();
