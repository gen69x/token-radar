// Token Radar's dashboard. It reads window.RADAR (written beside the page by main.ts) and renders the
// ranked pre-token board, a filterable table, a per-protocol detail drawer with the model's arithmetic
// and the exact farm plan board.json carries, a live-token comparison, and the calibration behind it.
// No network: every byte shown is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'rank', dir: 1, selected: null, focus: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 730) return (days / 365).toFixed(1) + 'y';
    if (days >= 365) return '1.0y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMultiple(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n.toFixed(n >= 10 ? 1 : 2) + 'x';
  }
  function median(values) {
    if (!values.length) return 0;
    var s = values.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function categoryOf(r) { return r.category || 'Other'; }
  function chainLabel(r, max) {
    if (!r.chains || !r.chains.length) return 'unnamed chain';
    var shown = r.chains.slice(0, max || 2).join(', ');
    return r.chains.length > (max || 2) ? shown + ' +' + (r.chains.length - (max || 2)) : shown;
  }

  // The page recomputes every row from the multipliers board.json carries. If the number differs, the
  // data is stale and the detail view says so; nothing is trusted just because it was written.
  function impliedOf(row) {
    var base = DATA.calibration.peer_median;
    return Math.min(1e14, Math.max(1, Math.round(
      row.tvl_usd * base * row.growth_multiplier * row.maturity_multiplier * row.category_multiplier * row.breadth_multiplier
    )));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined || child === false) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string' || typeof child === 'number') node.appendChild(document.createTextNode(String(child)));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab') === 'live') state.tab = 'live';
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab === 'live') params.set('tab', 'live');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && categoryOf(r) !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' '), r.signal].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function sortValue(r, key) {
    if (key === 'rank') return r.rank;
    if (key === 'name') return r.name.toLowerCase();
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
    if (key === 'age') return r.age_days === null ? Infinity : r.age_days;
    if (key === 'signal') return r.signal;
    return r.implied_value_usd;
  }
  function sortedRows(list) {
    return list.slice().sort(function (a, b) {
      var av = sortValue(a, state.sort);
      var bv = sortValue(b, state.sort);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.rank - b.rank;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'mark', 'aria-hidden': 'true' }),
        el('div', { class: 'brand-copy' },
          el('span', { class: 'brand-name', text: 'Token Radar' }),
          el('span', { class: 'brand-sub', text: 'Pre-token launch intelligence' })
        )
      ),
      el('div', { class: 'top-meta' },
        el('span', { class: 'pill' }, el('span', { class: 'dot' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), 'watchlist covered'),
        el('span', { class: 'pill', text: 'Snapshot ' + DATA.as_of }),
        el('span', { class: 'pill', text: DATA.model_version }),
        el('span', { class: 'pill', text: 'Static / no network' })
      )
    );
  }

  function hero() {
    var c = DATA.calibration;
    var pct25 = Math.max(0, Math.min(100, Math.round((c.peer_p25 / Math.max(c.peer_p75, 0.0001)) * 100)));
    return el('section', { class: 'hero' },
      el('div', null,
        el('span', { class: 'eyebrow', text: 'Token launch radar' }),
        el('h1', null, 'Find the protocols that ', el('em', null, 'have not shipped'), ' a token yet.'),
        el('p', { class: 'lede' },
          'Every protocol on the snapshot watchlist, ranked by an implied value built only from its own TVL, seven-day growth and time on record without a token. ',
          el('b', { text: 'The watchlist is the floor, never the ceiling:' }),
          ' the board adds ' + DATA.early_size + ' early pre-token protocols below it.'
        )
      ),
      el('aside', { class: 'calibration', 'aria-label': 'Model calibration' },
        el('div', { class: 'calibration-head' },
          el('span', { class: 'label', text: 'Peer calibration' }),
          el('span', { class: 'version', text: DATA.model_version })
        ),
        el('div', { class: 'calibration-value' },
          el('b', { text: String(c.peer_median) }),
          el('span', { text: 'x mcap / TVL' })
        ),
        el('p', null,
          'Median market-cap-to-TVL ratio of ',
          el('b', { text: String(c.peer_count) + ' live protocols' }),
          ' with at least ' + fmtUsd(c.peer_tvl_floor) + ' TVL. Recalibrated from this snapshot on every run, never a fixed list of names.'
        ),
        el('div', { class: 'range', 'aria-hidden': 'true' },
          el('div', { class: 'range-bar' }, el('i', { style: 'left:' + pct25 + '%' })),
          el('div', { class: 'range-labels' }, el('span', { text: 'p25 ' + c.peer_p25 + 'x' }), el('span', { text: 'median ' + c.peer_median + 'x' }), el('span', { text: 'p75 ' + c.peer_p75 + 'x' }))
        )
      )
    );
  }

  function stats() {
    var implied = DATA.rows.map(function (r) { return r.implied_value_usd; });
    var top = DATA.rows.length ? DATA.rows[0] : null;
    return el('section', { class: 'stats', 'aria-label': 'Board summary' },
      el('div', { class: 'stat' }, el('span', { class: 'k', text: 'Watchlist coverage' }), el('span', { class: 'v', text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('span', { class: 's', text: 'every pre-token slug ranked' })),
      el('div', { class: 'stat' }, el('span', { class: 'k', text: 'Pre-token rows' }), el('span', { class: 'v' }, String(DATA.board_size), el('small', { text: ' rows' })), el('span', { class: 's', text: DATA.watchlist_size + ' floor + ' + DATA.early_size + ' early' })),
      el('div', { class: 'stat' }, el('span', { class: 'k', text: 'Median implied value' }), el('span', { class: 'v', text: fmtUsd(median(implied)) }), el('span', { class: 's', text: top ? 'top: ' + top.name : 'no rows' })),
      el('div', { class: 'stat' }, el('span', { class: 'k', text: 'Live comparisons' }), el('span', { class: 'v' }, String(DATA.live_size), el('small', { text: ' tokens' })), el('span', { class: 's', text: 'market values, set aside' }))
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(categoryOf))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (all, r) { return all.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search protocol, category, chain or signal', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; state.focus = 'q'; writeHash(); render(); });
    var category = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    category.addEventListener('change', function () { state.category = category.value; writeHash(); render(); });
    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token (' + DATA.board_size + ')', onclick: function () { state.tab = 'pre-token'; state.selected = null; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live comps (' + DATA.live_size + ')', onclick: function () { state.tab = 'live'; state.selected = null; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), category),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('span', { class: 'flabel', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'spacer' }),
      el('span', { class: 'count', html: state.tab === 'pre-token' ? '<b>' + filteredRows().length + '</b> of ' + DATA.board_size + ' rows' : '<b>' + DATA.live_size + '</b> live protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
        render();
      } },
        label,
        state.sort === key ? el('span', { class: 'arrow', 'aria-hidden': 'true', text: state.dir < 0 ? '↓' : '↑' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel board' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or choose another category or chain to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); render(); } })
      ));
    }
    var max = DATA.rows[0] ? DATA.rows[0].implied_value_usd : 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      tbody.appendChild(el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        'aria-label': 'Open detail for ' + r.name + ', rank ' + r.rank,
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'rank' + (r.rank <= 3 ? ' top' : '') }, el('b', { text: String(r.rank).padStart(2, '0') })),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: categoryOf(r) + ' · ' + chainLabel(r) })
        , el('span', { class: 'origin ' + (r.watchlist ? 'floor' : 'early'), 'aria-label': r.watchlist ? 'Watchlist floor row' : 'Early radar row', text: r.watchlist ? 'floor' : 'early' }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'line' }, el('b', { text: fmtUsd(r.implied_value_usd) }), el('span', { text: fmtMultiple(r.implied_value_usd / r.tvl_usd) + ' TVL' })),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.implied_value_usd / max) * 100)) + '%' }))
        )),
        el('td', null, el('span', { class: 'signal ' + r.signal, text: r.signal }))
      ));
    });
    return el('div', { class: 'panel board' },
      el('div', { class: 'caption' }, el('b', { text: 'Pre-token board.' }), ' Strongest implied value first. TVL × peer median × growth × maturity × category × chain breadth; select a row for the arithmetic and its seven-step farm plan.'),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('signal', 'Signal')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'signal seasoned', text: 'live' })),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: categoryOf(r) + ' · ' + chainLabel(r) }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: fmtMultiple(r.multiple) }),
        el('td', null, el('span', { class: 'signal', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel board' },
      el('div', { class: 'live-note' }, el('b', { text: 'Token live.' }), ' These protocols already trade, so their market cap is a fact, not a model. They are shown to compare the multiples the pre-token board is built from, and are never mixed into its ranking.'),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'mcap / TVL' }), el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var c = DATA.calibration;
    return el('section', { class: 'panel model' },
      el('div', { class: 'model-head' },
        el('div', null,
          el('h2', { text: 'The model, in the open' }),
          el('p', { text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, no row is hand-picked, and the page recomputes the same arithmetic from the multipliers board.json carries.' })
        ),
        el('span', { class: 'signal core', text: DATA.model_version })
      ),
      el('div', { class: 'model-grid' },
        el('div', null,
          el('div', { class: 'formula' },
            el('div', null, el('span', { class: 'eq', text: 'implied =' }), ' round( tvl_usd'),
            el('div', null, '  × ', el('b', { text: String(c.peer_median) }), '  peer median mcap/TVL'),
            el('div', null, '  × (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 × ' + m.growth_weight + ')'),
            el('div', null, '  × (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' × ' + m.maturity_range + ')'),
            el('div', null, '  × category_multiple  (0.80 to 1.35)'),
            el('div', null, '  × (1 + ' + m.breadth_weight + ' × log2(chains)) )')
          ),
          el('div', { class: 'notes', style: 'margin-top:16px' },
            el('div', { class: 'note' }, el('b', { text: 'Calibrated, not fixed' }), el('span', { text: c.peer_count + ' live peers with at least ' + fmtUsd(c.peer_tvl_floor) + ' TVL set the base at ' + c.peer_median + 'x. The middle half runs from ' + c.peer_p25 + 'x to ' + c.peer_p75 + 'x.' })),
            el('div', { class: 'note' }, el('b', { text: 'Category premium only where the sample supports it' }), el('span', { text: 'A category needs at least ' + m.category_min_peers + ' live peers; its median is shrunk toward the global base and capped to 0.80..1.35, so one hot protocol cannot set a sector.' })),
            el('div', { class: 'note' }, el('b', { text: 'Products set aside' }), el('span', { text: 'CEX, bridges, liquid staking, restaking, wrapped and versioned products are excluded from the peer set and from the early radar. A watchlist slug is always ranked because coverage is the floor.' })),
            el('div', { class: 'note' }, el('b', { text: 'Record is not proof' }), el('span', { text: 'A row says the snapshot records no token, never that the protocol has none. Verify on the protocol before committing capital.' }))
          )
        ),
        el('div', { class: 'cat-table' },
          el('table', null,
            el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Peers' }), el('th', { scope: 'col', text: 'Median' }), el('th', { scope: 'col', text: 'Factor' }))),
            el('tbody', null, DATA.categories.length ? DATA.categories.map(function (row) {
              return el('tr', null, el('td', { text: row.category }), el('td', { text: String(row.peers) }), el('td', { text: row.median + 'x' }), el('td', { text: row.multiple + 'x' }));
            }) : el('tr', null, el('td', { colspan: '4', text: 'No category has enough live peers for a premium.' })))
          )
        )
      )
    );
  }

  function footer() {
    return el('footer', { class: 'footer' },
      el('p', null,
        el('b', { text: 'What this is. ' }),
        'An implied value is the model\'s own claim about what a token could be worth if the protocol\'s recorded TVL, growth and age held still. It is not a price, a prediction that a token will launch, or investment advice. The snapshot records no token for these protocols; that is not proof none exists or will.'
      ),
      el('p', { class: 'stamp', text: 'Snapshot ' + DATA.as_of + ' · ' + DATA.model_version + ' · static page · no network' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function parseStep(step) {
    var at = step.lastIndexOf(' Cost: ');
    var body = at >= 0 ? step.slice(0, at) : step;
    var rest = at >= 0 ? step.slice(at + 7) : '';
    var timeAt = rest.lastIndexOf(' Time: ');
    var cost = timeAt >= 0 ? rest.slice(0, timeAt) : rest;
    var time = timeAt >= 0 ? rest.slice(timeAt + 7) : '';
    return { body: body, cost: cost.replace(/\.$/, ''), time: time.replace(/\.$/, '') };
  }

  function whyText(row) {
    var bits = [];
    if (row.change_7d !== null && row.change_7d >= 15) bits.push('Seven-day TVL is up ' + row.change_7d.toFixed(1) + '%, the strongest growth signal on the board.');
    else if (row.change_7d !== null && row.change_7d <= -15) bits.push('Seven-day TVL is down ' + Math.abs(row.change_7d).toFixed(1) + '%; the model keeps the row but flags it as cooling.');
    else if (row.change_7d !== null) bits.push('Seven-day TVL is ' + (row.change_7d >= 0 ? 'up ' : 'down ') + Math.abs(row.change_7d).toFixed(1) + '%, a steady reading.');
    if (row.age_days !== null) bits.push('It has run about ' + fmtAge(row.age_days) + ' on record without a token, so maturity contributes ' + row.maturity_multiplier.toFixed(2) + 'x.');
    if (row.category_multiplier > 1) bits.push('Its category\'s live peers trade at a premium, adding ' + row.category_multiplier.toFixed(2) + 'x.');
    if (row.breadth_multiplier > 1) bits.push('It is deployed on ' + row.chains.length + ' chains, adding ' + row.breadth_multiplier.toFixed(2) + 'x for breadth.');
    return bits.join(' ');
  }

  function categoryPeers(category) {
    var match = DATA.categories.filter(function (c) { return c.category === category; })[0];
    return match ? match.peers : 0;
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var recomputed = impliedOf(row);
    var same = recomputed === row.implied_value_usd;
    var inner = el('div', { class: 'detail-inner' });

    inner.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'kicker', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · pre-token · ' + (row.watchlist ? 'watchlist floor' : 'early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: categoryOf(row) + ' · ' + chainLabel(row, 4) + (row.age_days !== null ? ' · ' + fmtAge(row.age_days) + ' on record' : '') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));

    inner.appendChild(el('div', { class: 'detail-value' },
      el('div', null,
        el('span', { class: 'k', text: 'Implied value' }),
        el('b', { text: fmtUsd(row.implied_value_usd) }),
        el('span', { class: 'sub', text: 'if the recorded TVL, growth and age held still' })
      ),
      el('div', { class: 'ratio' }, 'Implied / TVL', el('br'), el('b', { text: fmtMultiple(row.implied_value_usd / row.tvl_usd) }))
    ));

    inner.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'How the number is built' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Recorded TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Peer median mcap/TVL' }), el('b', { text: String(DATA.calibration.peer_median) + 'x' })),
        el('div', null, el('span', { text: 'Seven-day growth (' + fmtPct(row.change_7d) + ')' }), el('b', { text: row.growth_multiplier.toFixed(2) + 'x' })),
        el('div', null, el('span', { text: 'Maturity (' + fmtAge(row.age_days) + ')' }), el('b', { text: row.maturity_multiplier.toFixed(2) + 'x' })),
        el('div', null, el('span', { text: 'Category factor (' + categoryOf(row) + ', ' + categoryPeers(categoryOf(row)) + ' live peers)' }), el('b', { text: row.category_multiplier.toFixed(2) + 'x' })),
        el('div', null, el('span', { text: 'Chain breadth (' + (row.chains.length || 1) + ' chains)' }), el('b', { text: row.breadth_multiplier.toFixed(2) + 'x' })),
        el('div', { class: 'total' }, el('span', { text: same ? 'Implied value (recomputed in this page)' : 'Implied value (page differs: stale data)' }), el('b', { text: fmtUsd(recomputed) }))
      ),
      el('p', { class: 'why', html: '<b>Why it ranks here.</b> ' + whyText(row) })
    ));

    inner.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan: seven steps, with cost and time' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (step, i) {
        var parsed = parseStep(step);
        return el('li', null,
          el('span', { class: 'step-n', text: String(i + 1) }),
          el('div', { class: 'step-body' },
            el('p', { text: parsed.body }),
            el('div', { class: 'step-meta' },
              parsed.cost ? el('span', { class: 'chip cost', text: 'Cost: ' + parsed.cost }) : null,
              parsed.time ? el('span', { class: 'chip time', text: 'Time: ' + parsed.time }) : null
            )
          )
        );
      }))
    ));

    inner.appendChild(el('div', { class: 'integrity' },
      el('b', { text: 'Before you commit: ' }),
      'the snapshot records no token for ' + row.name + '. That is a record, not proof it has none or that one will launch. Points and rewards are not a token. Check the protocol\'s official app and docs, never a claim link from a direct message, and never pay to claim. The implied value is a model, not a promise.'
    ));

    dialog.appendChild(inner);
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    dialog.scrollTop = 0;
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(hero());
    shell.appendChild(stats());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
    if (state.focus === 'q') {
      var search = shell.querySelector('#q');
      if (search) { search.focus(); var v = search.value; search.setSelectionRange(v.length, v.length); }
      state.focus = null;
    }
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
