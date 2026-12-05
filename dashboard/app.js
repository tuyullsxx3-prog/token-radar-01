// Token Radar dashboard — renders window.RADAR (written by main.ts).
// Sortable, filterable, searchable; click a row for its detail view.
// Initial state comes from the URL hash: #slug=<slug> opens a detail,
// #filter=watchlist|pretoken|all and #sort=<key> set the board.
(function () {
  var D = window.RADAR;
  var rows = D.rows;
  var meta = D.meta;
  var state = { q: "", cat: "", scope: "all", sort: "value", sel: null };

  function money(v) {
    if (v >= 1e9) return "$" + (v / 1e9).toFixed(2).replace(/\.00$/, "") + "B";
    if (v >= 1e6) return "$" + (v / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
    if (v >= 1e3) return "$" + Math.round(v / 1e3) + "K";
    return "$" + Math.round(v);
  }
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function ageText(r) {
    if (r.age_years == null) return "unknown";
    if (r.age_years < 1) return Math.round(r.age_years * 12) + " mo";
    return r.age_years.toFixed(1) + " y";
  }
  function growthHtml(r) {
    if (r.change_7d == null) return '<span class="num">—</span>';
    var c = r.change_7d >= 0 ? "up" : "down";
    var s = (r.change_7d >= 0 ? "+" : "") + r.change_7d.toFixed(1) + "%";
    return '<span class="' + c + '">' + s + "</span>";
  }

  function readHash() {
    var h = location.hash.slice(1);
    var parts = h.split("&");
    for (var i = 0; i < parts.length; i++) {
      var kv = parts[i].split("=");
      var k = decodeURIComponent(kv[0] || "");
      var v = decodeURIComponent(kv[1] || "");
      if (k === "slug") state.sel = v;
      if (k === "filter") state.scope = v;
      if (k === "sort") state.sort = v;
      if (k === "q") state.q = v;
    }
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (state.scope === "watchlist" && !r.on_watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (q) {
        var hay = (r.name + " " + r.slug + " " + (r.category || "") + " " + r.chains.join(" ")).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var key = state.sort;
    out.sort(function (a, b) {
      if (key === "tvl") return b.tvl_usd - a.tvl_usd;
      if (key === "growth") return (b.change_7d || -999) - (a.change_7d || -999);
      if (key === "odds") return b.token_odds_pct - a.token_odds_pct;
      if (key === "age") return (b.age_years || -1) - (a.age_years || -1);
      return a.rank - b.rank;
    });
    return out;
  }

  function renderMeta() {
    var s = meta.stats;
    document.getElementById("meta").innerHTML =
      "<b>" + s.boardRows + " protocols</b> ranked<br>" +
      "watchlist " + s.watchlist + " of " + s.protocols + " · snapshot " + esc(meta.as_of) + "<br>" +
      "global launch rate " + s.globalLaunchRatePct + "% · median mcap/TVL " + s.globalMedianRatio;
    var strip = meta.integrity.map(function (it) {
      var ok = it.result === "0" || (it.check === "Watchlist covered" && it.result === "40 of 40") || it.check === "Protocols in snapshot";
      return '<span class="chip' + (ok ? " ok" : "") + '">' + esc(it.check) + ": <b>" + esc(it.result) + "</b></span>";
    }).join("");
    document.getElementById("integrity").innerHTML = strip;
    var tests = meta.held_out_tests.filter(function (t) { return t.model.indexOf("log-log") === 0; });
    var held = tests.map(function (t) { return t.split + " " + t.median_abs_log_error; }).join(" · ");
    document.getElementById("model").innerHTML =
      "<h2>HOW THE VALUE IS WORKED OUT — READ THIS BEFORE YOU TRUST A NUMBER</h2>" +
      "<p><code>" + esc(meta.model_formula) + "</code>, fitted at run time on the launched peers " +
      "(n=" + meta.model_n + "). " +
      "log<sub>10</sub>(mcap) = " + meta.model_a.toFixed(3) + " + " + meta.model_b.toFixed(3) +
      " × log<sub>10</sub>(TVL). Category and growth tilts are kept at quarter strength only.</p>" +
      "<p>Held-out median absolute log error of the kept log-log fit: <b>" + esc(held) + "</b>. " +
      "A category + growth + age + chains model was tested on the same four splits and dropped — it lost to the bare log-log fit in every split. " +
      "Age and chain-count terms were tested the same way and dropped for the same reason.</p>" +
      "<p>Token odds are descriptive, from the launched peers' record: the share of protocols in the same category that record a launched token, " +
      "shrunk toward the global " + meta.stats.globalLaunchRatePct + "% launch rate. They say how often peers launched — never that this protocol will.</p>";
  }

  function renderCats() {
    var cats = {};
    rows.forEach(function (r) { if (r.category) cats[r.category] = 1; });
    var sel = document.getElementById("cat");
    Object.keys(cats).sort().forEach(function (c) {
      var o = document.createElement("option");
      o.value = c; o.textContent = c;
      sel.appendChild(o);
    });
  }

  function renderRows() {
    var list = filtered();
    var tb = document.getElementById("rows");
    document.getElementById("count").textContent = list.length + " of " + rows.length + " rows";
    tb.innerHTML = list.map(function (r) {
      return "<tr data-slug=\"" + esc(r.slug) + "\" class=\"" + (state.sel === r.slug ? "sel" : "") + "\">" +
        "<td class=\"rank\">" + r.rank + "</td>" +
        "<td><span class=\"name\">" + esc(r.name) + "</span>" +
        (r.on_watchlist ? '<span class="badge">WATCHLIST</span>' : "") + "<br>" +
        "<span class=\"cat\">" + esc(r.slug) + "</span></td>" +
        "<td class=\"cat\">" + esc(r.category || "—") + "</td>" +
        "<td>" + r.chains.slice(0, 3).map(function (c) { return '<span class="pill">' + esc(c) + "</span>"; }).join("") +
        (r.chains.length > 3 ? '<span class="pill">+' + (r.chains.length - 3) + "</span>" : "") + "</td>" +
        "<td class=\"num\">" + money(r.tvl_usd) + "</td>" +
        "<td class=\"num\">" + growthHtml(r) + "</td>" +
        "<td class=\"num\">" + r.token_odds_pct + "%<div class=\"oddsbar\"><i style=\"width:" + r.token_odds_pct + "%\"></i></div></td>" +
        "<td class=\"num\"><b>" + money(r.implied_value_usd) + "</b></td></tr>";
    }).join("");
    var els = tb.querySelectorAll("tr");
    for (var i = 0; i < els.length; i++) {
      els[i].addEventListener("click", function () {
        state.sel = this.getAttribute("data-slug");
        renderRows(); renderDetail();
      });
    }
  }

  function renderDetail() {
    var el = document.getElementById("detail");
    var r = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].slug === state.sel) r = rows[i];
    if (!r) {
      el.innerHTML = "<h2>Pick a protocol</h2><p class=\"dl\">Click any row to see its detail: value, token odds, and the farm plan with costs and time.</p>" +
        "<p class=\"dl\">The board ranks " + rows.length + " pre-token protocols by implied value. The 40 on the snapshot's watchlist carry a WATCHLIST badge. " +
        "Implied value is this entry's claim from TVL, 7-day growth and launched peers — not a launch prediction.</p>";
      return;
    }
    el.innerHTML =
      "<h2>" + esc(r.name) + "</h2>" +
      "<p class=\"dl\">" + esc(r.category || "Uncategorised") + " · " + esc(r.chains.join(", ")) +
      (r.on_watchlist ? " · <b>WATCHLIST</b>" : "") + " · rank #" + r.rank + " of " + rows.length + "</p>" +
      '<div class="kv">' +
      "<div><span>Implied value</span><b>" + money(r.implied_value_usd) + "</b></div>" +
      "<div><span>TVL</span><b>" + money(r.tvl_usd) + "</b></div>" +
      "<div><span>7-day change</span><b>" + (r.change_7d === null ? "not reported" : (r.change_7d >= 0 ? "+" : "") + r.change_7d.toFixed(1) + "%") + "</b></div>" +
      "<div><span>Tracked since</span><b>" + esc(r.listed_at || "unknown") + " (" + ageText(r) + ")</b></div>" +
      "<div><span>Token odds</span><b>" + r.token_odds_pct + "%</b></div>" +
      "<div><span>Category mcap/TVL</span><b>" + r.category_ratio + "</b></div>" +
      "</div>" +
      "<p class=\"dl\">" + esc(r.token_odds_text) + ". This protocol records no token in the snapshot — the record, not proof it has none.</p>" +
      "<h3>Farm plan — what to do</h3><ol>" +
      r.farm_steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") +
      "</ol>" +
      '<div class="verdict"><b>Costed verdict:</b> ' + esc(r.farm_cost_usd) + " in gas, " + esc(r.farm_hours) +
      " hours over 4–8 weeks. No yield is published in the snapshot, so no net-per-hour is claimed. " +
      "Nothing here promises a token, a date, or a payout.</div>";
  }

  function bind() {
    var q = document.getElementById("q");
    q.value = state.q;
    q.addEventListener("input", function () { state.q = q.value; renderRows(); });
    var cat = document.getElementById("cat");
    cat.value = state.cat;
    cat.addEventListener("change", function () { state.cat = cat.value; renderRows(); });
    var scope = document.getElementById("scope");
    scope.value = state.scope;
    scope.addEventListener("change", function () { state.scope = scope.value; renderRows(); });
    var sort = document.getElementById("sort");
    sort.value = state.sort;
    sort.addEventListener("change", function () { state.sort = sort.value; renderRows(); });
    var ths = document.querySelectorAll("thead th");
    var map = { rank: "value", name: "value", category: "value", chains: "value", tvl: "tvl", growth: "growth", odds: "odds", value: "value" };
    for (var i = 0; i < ths.length; i++) {
      ths[i].addEventListener("click", function () {
        state.sort = map[this.getAttribute("data-k")] || "value";
        document.getElementById("sort").value = state.sort;
        renderRows();
      });
    }
    window.addEventListener("hashchange", function () { readHash(); syncControls(); renderRows(); renderDetail(); });
  }
  function syncControls() {
    document.getElementById("scope").value = state.scope;
    document.getElementById("sort").value = state.sort;
    document.getElementById("q").value = state.q;
  }

  readHash();
  renderMeta();
  renderCats();
  bind();
  syncControls();
  renderRows();
  renderDetail();
})();
