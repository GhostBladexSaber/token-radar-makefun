// Token Radar dashboard (radar-2). Reads window.RADAR from ../data.js, renders the ranked
// board, live-token tab and per-protocol detail drawer. No network, no libraries.
// Hash/query state: #q= #category= #chain= #scope=all|watch|early #sort=implied|tvl|growth|age|name
// #dir=asc|desc #tab=pre-token|live #p=<slug> — every view is reproducible from the URL.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;

  var $ = function (id) { return document.getElementById(id); };
  var state = { q: '', category: 'all', chain: 'all', scope: 'all', sort: 'implied', dir: -1, tab: 'pre-token', selected: null };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function fmtMult(n) { return n === null || n === undefined ? 'n/a' : String(Math.round(n * 10000) / 10000); }
  function chainsOf(r) { return (r.chains && r.chains.length) ? r.chains.join(', ') : 'an unnamed chain'; }

  // ---- farm plan: the same derivation as lib/model.ts farmSteps ----
  // Category, first chain, TVL and age decide the action, the capital, the hold and every
  // cost and time. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function farmSteps(p) {
    var chain = chainOf(p), capital = capitalFor(p), hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote, and vary the action so the activity looks like real use.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: "Each month, open the protocol's own points or rewards page from its official site or docs and check your activity is recorded.", cost: 'no fee to check', time: '10 minutes a month' },
      { text: 'Never pay to claim, never connect your wallet from a link in a DM or a search ad, and never approve an unlimited spend.', cost: 'nothing, and it saves the whole position', time: '2 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ];
  }

  // ---- URL state (?query and #hash both work; hash wins) ----
  function readParams() {
    var out = {};
    [['search', window.location.search], ['hash', window.location.hash.replace(/^#/, '')]].forEach(function (pair) {
      if (!pair[1]) return;
      var ps = new URLSearchParams(pair[1]);
      ['q', 'category', 'chain', 'scope', 'sort', 'dir', 'tab', 'p'].forEach(function (k) {
        var v = ps.get(k);
        if (v !== null && v !== '') out[k] = v;
      });
    });
    return out;
  }
  function applyParams(p) {
    if (p.q !== undefined) state.q = p.q;
    if (p.category !== undefined) state.category = p.category;
    if (p.chain !== undefined) state.chain = p.chain;
    if (p.scope === 'watch' || p.scope === 'early' || p.scope === 'all') state.scope = p.scope;
    if (['implied', 'tvl', 'growth', 'age', 'name'].indexOf(p.sort) >= 0) state.sort = p.sort;
    if (p.dir === 'asc') state.dir = 1;
    if (p.dir === 'desc') state.dir = -1;
    if (p.tab === 'live' || p.tab === 'pre-token') state.tab = p.tab;
    if (p.p !== undefined) state.selected = p.p;
  }
  function writeHash() {
    var ps = new URLSearchParams();
    if (state.q) ps.set('q', state.q);
    if (state.category !== 'all') ps.set('category', state.category);
    if (state.chain !== 'all') ps.set('chain', state.chain);
    if (state.scope !== 'all') ps.set('scope', state.scope);
    if (state.sort !== 'implied') ps.set('sort', state.sort);
    if (state.sort !== 'implied' && state.dir === 1) ps.set('dir', 'asc');
    if (state.tab !== 'pre-token') ps.set('tab', state.tab);
    if (state.selected) ps.set('p', state.selected);
    var next = ps.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  // ---- filtering & sorting ----
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.scope === 'watch' && r.tvl_usd < DATA.floor_usd) return false;
      if (state.scope === 'early' && r.tvl_usd >= DATA.floor_usd) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function filteredLive() {
    var q = state.q.trim().toLowerCase();
    return DATA.live.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortRows(list) {
    var key = state.sort, dir = key === 'name' ? -state.dir : state.dir;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return a.slug < b.slug ? -1 : 1;
    });
  }
  function confBadge(c) {
    if (c === 'high') return '<span class="badge live">HIGH CONFIDENCE</span>';
    if (c === 'medium') return '<span class="badge med">MEDIUM</span>';
    return '<span class="badge low">LOW</span>';
  }
  function confNote(r) {
    if (r.confidence === 'high') return 'Four or more live analogues in this category price the multiple.';
    if (r.confidence === 'medium') return r.analogue_count + ' live analogues in this category price the multiple — a usable but thin comparison set.';
    return 'Only ' + r.analogue_count + ' live analogue in this category — the multiple leans heavily on the market-wide median. Treat the rank as a lead, not a verdict.';
  }

  // ---- static hero numbers ----
  function renderHero() {
    $('chip-date').textContent = DATA.as_of;
    $('chip-model').textContent = DATA.model_version;
    $('lede-floor').textContent = fmtUsd(DATA.floor_usd);
    $('stat-board').textContent = DATA.board_size;
    $('stat-watch').textContent = DATA.watchlist_size;
    $('stat-early').textContent = DATA.early_size;
    $('stat-live').textContent = DATA.live_size;
    $('m-overall').textContent = fmtMult(DATA.model.overall_multiple);
    $('m-prior').textContent = String(DATA.model.shrink_prior);
    $('m-cap').textContent = fmtMult(DATA.model.multiple_cap);
    $('foot-source').textContent = 'Source: ' + DATA.source + '.';
    var top = DATA.rows.slice(0, 3);
    $('top3').innerHTML = top.map(function (r, i) {
      return '<button type="button" class="t3" data-slug="' + esc(r.slug) + '">' +
        '<span class="rk">' + (i + 1) + '</span>' +
        '<span><span class="nm">' + esc(r.name) + '</span><br><span class="ct">' + esc(r.category || 'Other') + ' · TVL ' + fmtUsd(r.tvl_usd) + '</span></span>' +
        '<span class="vl"><b>' + fmtUsd(r.implied_value_usd) + '</b><span>implied</span></span></button>';
    }).join('');
  }

  // ---- filter controls ----
  function renderControls() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    $('category').innerHTML = '<option value="all">All categories (' + cats.length + ')</option>' +
      cats.map(function (c) { return '<option value="' + esc(c) + '"' + (c === state.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    var counts = {};
    DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { counts[c] = (counts[c] || 0) + 1; }); });
    var topChains = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 14);
    if (state.chain !== 'all' && topChains.indexOf(state.chain) < 0) topChains.push(state.chain);
    $('chain').innerHTML = '<option value="all">All chains</option>' +
      topChains.map(function (c) { return '<option value="' + esc(c) + '"' + (c === state.chain ? ' selected' : '') + '>' + esc(c) + ' (' + counts[c] + ')</option>'; }).join('');
    $('q').value = state.q;
    $('sort').value = state.sort;
    document.querySelectorAll('[data-scope]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-scope') === state.scope)); });
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tab') === state.tab)); });
  }

  function sortBtn(key, label) {
    var arrow = state.sort === key ? (state.dir < 0 ? ' ↓' : ' ↑') : '';
    return '<th scope="col"><button type="button" data-sort="' + key + '">' + label + arrow + '</button></th>';
  }

  function renderTable() {
    var wrap = $('table-wrap');
    if (state.tab === 'live') {
      var live = filteredLive();
      $('count').innerHTML = '<b>' + live.length + '</b> live-token protocols · by market cap';
      if (!live.length) {
        wrap.innerHTML = '<div class="panel"><div class="empty"><h2>No live protocol matches</h2><p>Clear the search or pick another category.</p><button class="btn primary" type="button" data-clear="1">Clear filters</button></div></div>';
        return;
      }
      wrap.innerHTML = '<div class="panel"><div class="twrap"><table><caption>Already trading — market cap is a fact, not a model. Set aside from the pre-token ranking; these are the comparables the category multiples are built from.</caption>' +
        '<thead><tr><th scope="col">#</th><th scope="col">Protocol</th><th scope="col">TVL</th><th scope="col">7d</th><th scope="col">Market cap</th><th scope="col">FDV / TVL</th><th scope="col">Token</th></tr></thead><tbody>' +
        live.map(function (r, i) {
          var ratio = (r.mcap_usd !== null && r.tvl_usd) ? r.mcap_usd / r.tvl_usd : null;
          return '<tr><td class="rk">' + (i + 1) + '</td>' +
            '<td><div class="nm"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' · ' + esc((r.chains || []).slice(0, 2).join(', ') || '—') + '</span></div></td>' +
            '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
            '<td class="num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
            '<td class="num"><b>' + fmtUsd(r.mcap_usd) + '</b></td>' +
            '<td class="num">' + (ratio === null ? 'n/a' : ratio.toFixed(3)) + '</td>' +
            '<td><span class="badge live">TRADES</span></td></tr>';
        }).join('') + '</tbody></table></div></div>';
      return;
    }
    var list = sortRows(filteredRows());
    $('count').innerHTML = '<b>' + list.length + '</b> of ' + DATA.board_size + ' rows shown' +
      (state.scope === 'watch' ? ' · watchlist only' : state.scope === 'early' ? ' · early only' : '');
    if (!list.length) {
      wrap.innerHTML = '<div class="panel"><div class="empty"><h2>No protocol matches that filter</h2><p>Clear the search or pick another category, chain or scope.</p><button class="btn primary" type="button" data-clear="1">Clear filters</button></div></div>';
      return;
    }
    var max = list[0].implied_value_usd || 1;
    wrap.innerHTML = '<div class="panel"><div class="twrap"><table><caption>Pre-token protocols, strongest implied value first. Select a row for its model breakdown, analogues and farm plan.</caption>' +
      '<thead><tr>' + sortBtn('implied', 'Rank') + sortBtn('name', 'Protocol') + sortBtn('tvl', 'TVL') + sortBtn('growth', '7d') + sortBtn('age', 'Age') +
      '<th scope="col">Cat. multiple</th><th scope="col">Confidence</th>' + sortBtn('implied', 'Implied value') + '<th scope="col">Scope</th></tr></thead><tbody>' +
      list.map(function (r) {
        var g = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
        var scope = r.tvl_usd >= DATA.floor_usd ? '<span class="badge watch">WATCHLIST</span>' : '<span class="badge early">EARLY</span>';
        return '<tr data-slug="' + esc(r.slug) + '" data-sel="' + String(state.selected === r.slug) + '" tabindex="0">' +
          '<td class="rk">' + r.rank + '</td>' +
          '<td><div class="nm"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' · ' + esc((r.chains || []).slice(0, 2).join(', ') || '—') + '</span></div></td>' +
          '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
          '<td class="num ' + g + '">' + fmtPct(r.change_7d) + '</td>' +
          '<td class="num">' + fmtAge(r.age_days) + '</td>' +
          '<td class="num">' + fmtMult(r.category_multiple) + '</td>' +
          '<td>' + confBadge(r.confidence) + '</td>' +
          '<td><div class="imp"><div class="bar" aria-hidden="true"><i style="width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%"></i></div><b>' + fmtUsd(r.implied_value_usd) + '</b></div></td>' +
          '<td>' + scope + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }

  // ---- detail drawer ----
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var recomputed = Math.max(1, Math.round(row.tvl_usd * row.category_multiple * row.growth_multiplier * row.maturity_multiplier * row.chain_multiplier));
    var diff = Math.abs(recomputed - row.implied_value_usd);
    var steps = farmSteps(row);
    var d = $('drawer');
    d.innerHTML =
      '<div class="d-head"><div><span class="crumb">RANK ' + row.rank + ' OF ' + DATA.board_size + ' · ' + esc((row.category || 'Other').toUpperCase()) + '</span>' +
      '<h2>' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc(chainsOf(row)) + ' · listed <b>' + esc(row.listed_at || 'unknown') + '</b> · ' + fmtAge(row.age_days) + ' with no token</p></div>' +
      '<button class="close" type="button" aria-label="Close details" data-close="1">✕</button></div>' +
      '<div class="d-stats">' +
      '<div class="d-stat"><span>Implied value</span><b>' + fmtUsd(row.implied_value_usd) + '</b></div>' +
      '<div class="d-stat"><span>TVL</span><b>' + fmtUsd(row.tvl_usd) + '</b></div>' +
      '<div class="d-stat"><span>7d change</span><b class="' + (row.change_7d !== null && row.change_7d < 0 ? 'neg' : 'pos') + '">' + fmtPct(row.change_7d) + '</b></div>' +
      '<div class="d-stat"><span>Category multiple</span><b>' + fmtMult(row.category_multiple) + '</b></div>' +
      '<div class="d-stat"><span>Chain multiplier</span><b>×' + fmtMult(row.chain_multiplier) + '</b></div>' +
      '<div class="d-stat"><span>Confidence</span><b>' + esc(row.confidence) + '</b></div></div>' +

      '<section class="d-sec"><h3>Model breakdown</h3><p class="hint">implied = TVL × category multiple × growth × maturity × chain. Recomputed here from the same inputs: <b class="num">' + fmtUsd(recomputed) + '</b>' + (diff <= Math.max(1000, row.implied_value_usd * 0.001) ? ' — matches the board (rounded multipliers).' : ' — differs from the board by ' + fmtUsd(diff) + '; the snapshot would be stale.') + '</p>' +
      '<div class="kv">' +
      '<div><span>TVL</span><b>' + fmtUsd(row.tvl_usd) + '</b></div>' +
      '<div><span>Category multiple · ' + esc(row.category || 'Other') + ' (' + row.analogue_count + ' analogues)</span><b>× ' + fmtMult(row.category_multiple) + '</b></div>' +
      '<div><span>Growth · 7d ' + fmtPct(row.change_7d) + ' clamped [−50%, +100%] × 0.6</span><b>× ' + fmtMult(row.growth_multiplier) + '</b></div>' +
      '<div><span>Maturity · ' + fmtAge(row.age_days) + ' of 1095 days</span><b>× ' + fmtMult(row.maturity_multiplier) + '</b></div>' +
      '<div><span>Chain · ' + (row.chains || []).length + ' chain' + ((row.chains || []).length === 1 ? '' : 's') + '</span><b>× ' + fmtMult(row.chain_multiplier) + '</b></div>' +
      '<div class="tot"><span>Implied value</span><b>' + fmtUsd(row.implied_value_usd) + '</b></div>' +
      '</div></section>' +

      '<section class="d-sec"><h3>Live analogues — what the multiple is priced from</h3><p class="hint">' + esc(confNote(row)) + ' Analogues are the live-token protocols in this category whose TVL is closest to ' + esc(row.name) + '’s.</p>' +
      (row.analogues && row.analogues.length
        ? '<div class="panel"><div class="twrap"><table class="mini"><thead><tr><th scope="col">Protocol</th><th scope="col">FDV / TVL</th><th scope="col">TVL</th><th scope="col">Market cap</th></tr></thead><tbody>' +
          row.analogues.map(function (a) {
            return '<tr><td><b>' + esc(a.name) + '</b></td><td class="num">' + fmtMult(a.multiple) + '</td><td class="num">' + fmtUsd(a.tvl_usd) + '</td><td class="num">' + fmtUsd(a.mcap_usd) + '</td></tr>';
          }).join('') + '</tbody></table></div></div>'
        : '<p class="hint">No live analogue in this category — the multiple falls back to the overall median ' + fmtMult(DATA.model.overall_multiple) + '.</p>') +
      '</section>' +

      '<section class="d-sec"><h3>Farm plan · ' + steps.length + ' steps</h3><p class="hint">Derived from this protocol’s category, chain, TVL and age — not written for it by hand. Capital $' + capitalFor(row) + ', hold at least ' + holdDaysFor(row.age_days) + ' days.</p>' +
      '<ol class="steps">' + steps.map(function (s) {
        return '<li><div><b>' + esc(s.text) + '</b><div class="ct">Cost: ' + esc(s.cost) + ' · Time: ' + esc(s.time) + '</div></div></li>';
      }).join('') + '</ol></section>' +

      '<section class="d-sec"><div class="risk"><h3>Before you farm — read this</h3><ul>' +
      '<li><b>Never pay to claim.</b> A real airdrop claim costs gas only; any site asking for a fee, a deposit or a “verification” payment is a scam.</li>' +
      '<li>Claim only from links the protocol itself publishes on its own site or docs. Never connect your wallet from a link in a DM, a reply or a search ad.</li>' +
      '<li>Never approve an unlimited token spend. Use a fresh wallet that holds only the funds you plan to farm.</li>' +
      '<li>A high implied value is a valuation model, not a promise: the token may never launch, and the airdrop — if any — may be worth far less.</li>' +
      '</ul></div></section>';
    d.hidden = false;
    $('backdrop').hidden = false;
    document.querySelectorAll('#table-wrap tr[data-sel="true"]').forEach(function (tr) { tr.setAttribute('data-sel', 'false'); });
    var sel = document.querySelector('#table-wrap tr[data-slug="' + CSS.escape(slug) + '"]');
    if (sel) sel.setAttribute('data-sel', 'true');
  }
  function closeDetail() {
    state.selected = null;
    writeHash();
    $('drawer').hidden = true;
    $('backdrop').hidden = true;
    document.querySelectorAll('#table-wrap tr[data-sel="true"]').forEach(function (tr) { tr.setAttribute('data-sel', 'false'); });
  }

  function render() {
    renderControls();
    renderTable();
    if (state.selected) openDetail(state.selected);
  }

  // ---- events ----
  $('q').addEventListener('input', function () { state.q = $('q').value; writeHash(); renderTable(); });
  $('category').addEventListener('change', function () { state.category = $('category').value; writeHash(); render(); });
  $('chain').addEventListener('change', function () { state.chain = $('chain').value; writeHash(); render(); });
  $('sort').addEventListener('change', function () { state.sort = $('sort').value; writeHash(); renderTable(); });
  document.querySelectorAll('[data-scope]').forEach(function (b) {
    b.addEventListener('click', function () { state.scope = b.getAttribute('data-scope'); writeHash(); render(); });
  });
  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); writeHash(); render(); });
  });
  $('table-wrap').addEventListener('click', function (e) {
    var clr = e.target.closest('[data-clear]');
    if (clr) { state.q = ''; state.category = 'all'; state.chain = 'all'; state.scope = 'all'; writeHash(); render(); return; }
    var sb = e.target.closest('[data-sort]');
    if (sb) {
      var k = sb.getAttribute('data-sort');
      if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = -1; }
      writeHash(); renderTable(); return;
    }
    var tr = e.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });
  $('table-wrap').addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-slug]')) { e.preventDefault(); openDetail(e.target.getAttribute('data-slug')); }
  });
  $('top3').addEventListener('click', function (e) {
    var b = e.target.closest('[data-slug]');
    if (b) openDetail(b.getAttribute('data-slug'));
  });
  $('drawer').addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeDetail(); });
  $('backdrop').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('drawer').hidden) closeDetail(); });
  window.addEventListener('hashchange', function () {
    var p = readParams();
    applyParams(p);
    if (p.p === undefined) state.selected = null;
    renderControls();
    renderTable();
    if (state.selected) openDetail(state.selected); else closeDetail();
  });

  applyParams(readParams());
  renderHero();
  render();
})();
