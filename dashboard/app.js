// Token Radar dashboard: renders window.RADAR (written by main.ts beside this page) with no
// framework and no network. Board, filters, sort, a detail view per protocol, and the launched
// strip. Hash parameters preset the view (#detail=<slug>, #cat=<category>, #chain=<chain>,
// #watch=1, #q=<text>, #sort=<key>, #live=1) so any view can be linked or captured as a screenshot.

(function () {
  'use strict';
  var R = window.RADAR;
  var app = document.getElementById('app');
  if (!R || !app) return;

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmtUSD(n) {
    if (n === null || n === undefined) return '—';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }

  function fmtPct(n) {
    if (n === null || n === undefined) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }

  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 730) return (days / 365).toFixed(1) + ' yrs';
    if (days >= 60) return Math.round(days / 30.4) + ' mo';
    return days + ' d';
  }

  function peerStat(category) {
    if (!category) return null;
    for (var i = 0; i < R.peer_stats.length; i++) {
      if (R.peer_stats[i].category === category) return R.peer_stats[i];
    }
    return null;
  }

  var hash = {};
  (location.hash || '').replace(/^#/, '').split('&').forEach(function (pair) {
    var kv = pair.split('=');
    if (kv.length === 2) hash[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1]);
  });

  var state = {
    q: hash.q || '',
    cat: hash.cat || '',
    chain: hash.chain || '',
    watch: hash.watch === '1',
    sort: hash.sort || 'rank',
  };

  var categories = [];
  var chains = [];
  R.rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort();
  chains.sort();

  var scopeSVG =
    '<svg class="scope" viewBox="0 0 100 100" aria-hidden="true">' +
    '<circle cx="50" cy="50" r="46" fill="none" stroke="#1e2f26" stroke-width="2"/>' +
    '<circle cx="50" cy="50" r="31" fill="none" stroke="#1e2f26" stroke-width="1.5"/>' +
    '<circle cx="50" cy="50" r="16" fill="none" stroke="#1e2f26" stroke-width="1.5"/>' +
    '<line x1="50" y1="4" x2="50" y2="96" stroke="#16241c"/>' +
    '<line x1="4" y1="50" x2="96" y2="50" stroke="#16241c"/>' +
    '<path d="M50 50 L50 4 A46 46 0 0 1 82 18 Z" fill="rgba(61,220,132,0.16)"/>' +
    '<line x1="50" y1="50" x2="82" y2="18" stroke="#3ddc84" stroke-width="1.6"/>' +
    '<circle cx="68" cy="30" r="3" fill="#ffb454"/>' +
    '<circle cx="33" cy="63" r="2.4" fill="#3ddc84"/>' +
    '<circle cx="59" cy="71" r="2" fill="#93b3a1"/>' +
    '<circle cx="50" cy="50" r="2.6" fill="#e9f4ec"/>' +
    '</svg>';

  var html = '<div class="wrap">';
  html += '<header class="top">' + scopeSVG + '<div>' +
    '<h1>TOKEN <span class="thin">RADAR</span></h1>' +
    '<p class="tagline">Every protocol in the snapshot that <strong>records no token yet</strong>, ' +
    'ranked by the value its token would carry if its record stayed as it is — with a farm plan for each.</p>' +
    '<div class="stats">' +
    '<span class="chip">snapshot <b>' + esc(R.as_of) + '</b></span>' +
    '<span class="chip"><b>' + R.scanned_size + '</b> protocols scanned</span>' +
    '<span class="chip"><b>' + R.board_size + '</b> pre-token ranked</span>' +
    '<span class="chip amber"><b>' + R.watchlist_size + '</b> watchlist covered</span>' +
    '<span class="chip"><b>' + R.live_size + '</b> already launched, shown apart</span>' +
    '<span class="chip">model <b>' + esc(R.model_version) + '</b></span>' +
    '<span class="chip">peer median <b>' + R.global_multiple.toFixed(3) + '×</b></span>' +
    '</div>' +
    '<p class="model-note"><b>How a value is built.</b> Each category is priced from its own tokenised peers: ' +
    'the median market-cap-to-TVL ratio of the protocols in that category that already trade, shrunk toward the ' +
    'snapshot-wide median (<b>' + R.global_multiple.toFixed(3) + '×</b>) when a category has few peers. ' +
    'That multiple is then adjusted for the protocol\u2019s seven-day TVL growth, its age with no token, and how many chains it runs on. ' +
    'No name is special-cased; open any row to see its arithmetic.' +
    '<span class="formula">implied = TVL × peer multiple × growth × maturity × breadth</span></p>' +
    '</div></header>';

  html += '<section class="controls" aria-label="Board controls">' +
    '<div class="field"><label for="q">Search</label><input id="q" type="search" placeholder="Name or slug" value="' + esc(state.q) + '"></div>' +
    '<div class="field"><label for="cat">Category</label><select id="cat"><option value="">All categories</option>' +
    categories.map(function (c) { return '<option' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="field"><label for="chain">Chain</label><select id="chain"><option value="">All chains</option>' +
    chains.map(function (c) { return '<option' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
    '</select></div>' +
    '<div class="field"><label for="sort">Sort by</label><select id="sort">' +
    [['rank', 'Rank (implied value)'], ['tvl', 'TVL, high first'], ['growth', '7-day growth'], ['age', 'Age, oldest first'], ['name', 'Name A–Z']]
      .map(function (o) { return '<option value="' + o[0] + '"' + (state.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
    '</select></div>' +
    '<label class="check"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>' +
    '</section>' +
    '<p class="count-line" id="count"></p>' +
    '<div id="board"><table class="board" aria-label="Pre-token protocols ranked by implied value">' +
    '<thead><tr><th class="num">#</th><th>Protocol</th><th>Category</th><th class="hide-s">Chains</th>' +
    '<th class="num">TVL</th><th class="num">7d</th><th class="num hide-s">Age</th><th class="num hide-s">Peer ×</th><th class="num">Implied value</th><th>Confidence</th></tr></thead>' +
    '<tbody id="rows"></tbody></table></div>';

  html += '<section class="live"><h2>Already launched — the peer evidence</h2>' +
    '<p class="lede">These protocols already trade, so the radar does not rank them. Their market values are the ' +
    'evidence the model prices the pre-token board from: the multiple on each card is its market cap over its TVL.</p>' +
    '<div class="live-grid">' +
    R.live.map(function (l) {
      return '<div class="live-card"><div class="nm">' + esc(l.name) + '</div>' +
        '<div class="meta">' + esc(l.category || 'Uncategorised') + ' · ' + esc(l.chains.slice(0, 3).join(', ')) + '</div>' +
        '<div class="vals"><div><span>Market cap</span><b>' + fmtUSD(l.mcap_usd) + '</b></div>' +
        '<div><span>TVL</span><b>' + fmtUSD(l.tvl_usd) + '</b></div>' +
        '<div><span>MCap / TVL</span><b>' + (l.mcap_tvl === null ? '—' : l.mcap_tvl.toFixed(2) + '×') + '</b></div></div></div>';
    }).join('') +
    '</div></section>';

  html += '<footer><b>Reading this board.</b> An implied value is this board\u2019s own claim about what a token would be ' +
    'worth if the protocol\u2019s record stayed as it is; it is not a prediction that a token will be issued, or when. ' +
    'The snapshot records no token for the ranked protocols, which is not proof none exists anywhere. ' +
    'Farm plans are starting points for your own research, not financial advice. ' +
    'Data: ' + esc(R.source) + ', as of ' + esc(R.as_of) + '. The watchlist floor is ' + fmtUSD(R.floor_usd) + ' of TVL.</footer>';

  html += '</div><div class="overlay" id="overlay" role="dialog" aria-modal="true"></div>';
  app.innerHTML = html;
  app.setAttribute('aria-busy', 'false');

  var rowsEl = document.getElementById('rows');
  var countEl = document.getElementById('count');

  function visible() {
    var q = state.q.trim().toLowerCase();
    var list = R.rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || -1e9) - (a.change_7d || -1e9); },
      age: function (a, b) { return (b.age_days || -1) - (a.age_days || -1); },
      name: function (a, b) { return a.name < b.name ? -1 : 1; },
    };
    return list.sort(by[state.sort] || by.rank);
  }

  function rowHTML(r) {
    var ch = r.chains.length === 0 ? '—' : esc(r.chains[0]) + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '');
    return '<tr tabindex="0" data-slug="' + esc(r.slug) + '">' +
      '<td class="num rank">' + r.rank + '</td>' +
      '<td><span class="pname">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="wl">WATCHLIST</span>' : '') +
      '<span class="pslug">' + esc(r.slug) + '</span></td>' +
      '<td class="cat">' + esc(r.category || '—') + '</td>' +
      '<td class="chains hide-s">' + ch + '</td>' +
      '<td class="num">' + fmtUSD(r.tvl_usd) + '</td>' +
      '<td class="num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
      '<td class="num hide-s">' + fmtAge(r.age_days) + '</td>' +
      '<td class="num mult hide-s">' + r.model.peer_multiple.toFixed(2) + '×<span class="peers">' + (r.model.peer_count === 1 ? '1 peer' : r.model.peer_count > 1 ? r.model.peer_count + ' peers' : 'global') + '</span></td>' +
      '<td class="num implied">' + fmtUSD(r.implied_value_usd) + '</td>' +
      '<td class="conf ' + r.confidence + '"><span class="dot"></span>' + r.confidence + '</td></tr>';
  }

  function render() {
    var list = visible();
    rowsEl.innerHTML = list.map(rowHTML).join('');
    countEl.textContent = 'Showing ' + list.length + ' of ' + R.rows.length + ' ranked protocols' +
      (state.watch ? ' · watchlist only' : '') + (state.cat ? ' · ' + state.cat : '') + (state.chain ? ' · ' + state.chain : '');
  }

  function openDetail(slug) {
    var r = null;
    R.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    var ps = peerStat(r.category);
    var base = Math.round(r.tvl_usd * r.model.peer_multiple);
    var maxMult = 0.01;
    R.peer_stats.forEach(function (s) { if (s.multiple > maxMult) maxMult = s.multiple; });
    var barW = Math.max(3, Math.min(100, (r.model.peer_multiple / maxMult) * 100));
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    var ov = document.getElementById('overlay');
    ov.innerHTML =
      '<div class="sheet"><button class="close" id="close" type="button">Close</button>' +
      '<h2>' + esc(r.name) + (r.watchlist ? '<span class="wl">WATCHLIST</span>' : '') + '</h2>' +
      '<p class="sub">' + esc(r.slug) + ' · rank #' + r.rank + ' of ' + R.board_size + ' · records no token in the snapshot</p>' +
      '<div class="grid">' +
      '<div class="stat"><div class="k">Implied value</div><div class="v">' + fmtUSD(r.implied_value_usd) + '</div></div>' +
      '<div class="stat"><div class="k">TVL</div><div class="v">' + fmtUSD(r.tvl_usd) + '</div></div>' +
      '<div class="stat"><div class="k">7-day TVL change</div><div class="v">' + fmtPct(r.change_7d) + '</div></div>' +
      '<div class="stat"><div class="k">Category</div><div class="v">' + esc(r.category || '—') + '</div></div>' +
      '<div class="stat"><div class="k">Age with no token</div><div class="v">' + fmtAge(r.age_days) + '</div></div>' +
      '<div class="stat"><div class="k">Chains</div><div class="v">' + (r.chains.length ? esc(r.chains.join(', ')) : '—') + '</div></div>' +
      '</div>' +
      '<h3>How this value is built</h3>' +
      '<div class="build-row"><span class="what">TVL from the snapshot</span><span class="amt">' + fmtUSD(r.tvl_usd) + '</span></div>' +
      '<div class="build-row"><span class="what">× peer multiple for ' + esc(r.category || 'uncategorised') + ' — ' +
      (ps ? 'median ' + ps.median_ratio.toFixed(3) + '× over ' + ps.peers + ' tokenised peer' + (ps.peers === 1 ? '' : 's') + ', shrunk toward the global median' : 'no tokenised peers in this category, so the global median applies') +
      '<span class="bar"><i style="width:' + barW.toFixed(0) + '%"></i></span><span class="bar-cap">against the strongest category multiple on the board</span></span><span class="amt">× ' + r.model.peer_multiple.toFixed(3) + ' → ' + fmtUSD(base) + '</span></div>' +
      '<div class="build-row"><span class="what">× growth adjustment (7-day TVL ' + fmtPct(r.change_7d) + ')</span><span class="amt">× ' + r.model.growth_multiplier.toFixed(3) + '</span></div>' +
      '<div class="build-row"><span class="what">× maturity adjustment (age ' + fmtAge(r.age_days) + ' with no token)</span><span class="amt">× ' + r.model.maturity_multiplier.toFixed(3) + '</span></div>' +
      '<div class="build-row"><span class="what">× breadth adjustment (' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ')</span><span class="amt">× ' + r.model.breadth_multiplier.toFixed(3) + '</span></div>' +
      '<div class="build-row total"><span class="what">= implied value (confidence: ' + r.confidence + ')</span><span class="amt">' + fmtUSD(r.implied_value_usd) + '</span></div>' +
      '<h3>Farm plan</h3><ol class="plan">' + steps + '</ol>' +
      '</div>';
    ov.classList.add('open');
    document.getElementById('close').addEventListener('click', closeDetail);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeDetail(); });
  }

  function closeDetail() {
    var ov = document.getElementById('overlay');
    ov.classList.remove('open');
    ov.innerHTML = '';
  }

  rowsEl.addEventListener('click', function (e) {
    var tr = e.target.closest ? e.target.closest('tr[data-slug]') : null;
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });
  rowsEl.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var tr = e.target.closest ? e.target.closest('tr[data-slug]') : null;
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });

  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });
  document.getElementById('cat').addEventListener('change', function (e) { state.cat = e.target.value; render(); });
  document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
  document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; render(); });
  document.getElementById('watch').addEventListener('change', function (e) { state.watch = e.target.checked; render(); });

  render();
  if (hash.detail) openDetail(hash.detail);
  if (hash.live === '1') document.body.classList.add('live-only');
})();
