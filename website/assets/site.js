/* =============================================================================
   Fable website — minimal progressive enhancement.
   No frameworks, no dependencies, no external requests. Safe to run from file://.
   Handles: theme toggle (localStorage + live system sync), mobile nav,
   copy-to-clipboard for code blocks, scroll reveals, footer year, and the
   client-side docs search (static JSON index + dropdown). The inline <head>
   bootstrap has already added the `js` class and
   set data-theme before first paint (no theme flash).
   ========================================================================== */
(function () {
  "use strict";

  var root = document.documentElement;
  var STORE_KEY = "fable-theme";

  /* ---- Theme -------------------------------------------------------------- */
  function stored() {
    try { return localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function systemTheme() {
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  function current() {
    return root.getAttribute("data-theme") || systemTheme();
  }
  function apply(theme) {
    root.setAttribute("data-theme", theme);
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(theme === "dark"));
      btn.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
      btn.setAttribute("title", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
    });
  }

  apply(current());

  document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var next = current() === "dark" ? "light" : "dark";
      try { localStorage.setItem(STORE_KEY, next); } catch (e) {}
      apply(next);
    });
  });

  // Follow the OS setting live, but only while the visitor hasn't chosen one.
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: light)");
    var onChange = function () { if (!stored()) apply(systemTheme()); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  /* ---- Mobile navigation -------------------------------------------------- */
  var navToggle = document.querySelector("[data-nav-toggle]");
  var mobileMenu = document.getElementById("mobile-menu");
  if (navToggle && mobileMenu) {
    var setMenu = function (open) {
      mobileMenu.classList.toggle("open", open);
      navToggle.setAttribute("aria-expanded", String(open));
      navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };
    navToggle.addEventListener("click", function () {
      setMenu(!mobileMenu.classList.contains("open"));
    });
    mobileMenu.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && mobileMenu.classList.contains("open")) {
        setMenu(false);
        navToggle.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (mobileMenu.classList.contains("open") &&
          !mobileMenu.contains(e.target) && !navToggle.contains(e.target)) {
        setMenu(false);
      }
    });
  }

  /* ---- Copy-to-clipboard for code blocks ---------------------------------- */
  var COPY_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>';
  var CHECK_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }

  document.querySelectorAll(".code-block").forEach(function (block) {
    var pre = block.querySelector("pre");
    if (!pre) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.innerHTML = COPY_ICON + "<span>Copy</span>";
    btn.setAttribute("aria-label", "Copy code to clipboard");
    block.appendChild(btn);

    btn.addEventListener("click", function () {
      var text = pre.innerText.replace(/\s+$/, "");
      var done = function () {
        btn.classList.add("copied");
        btn.innerHTML = CHECK_ICON + "<span>Copied</span>";
        setTimeout(function () {
          btn.classList.remove("copied");
          btn.innerHTML = COPY_ICON + "<span>Copy</span>";
        }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
      } else {
        fallbackCopy(text);
        done();
      }
    });
  });

  /* ---- Scroll reveal ------------------------------------------------------ */
  var revealables = document.querySelectorAll("[data-reveal], [data-reveal-stagger]");
  if (revealables.length) {
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
      revealables.forEach(function (el) { io.observe(el); });
    } else {
      revealables.forEach(function (el) { el.classList.add("is-visible"); });
    }
  }

  /* ---- Footer year -------------------------------------------------------- */
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = String(new Date().getFullYear());
  });

  /* ---- Docs search (client-side, static JSON index, no dependencies) ------ */
  (function initDocsSearch() {
    var input = document.querySelector(".docs-search-input");
    var box = document.querySelector(".docs-search");
    var results = document.getElementById("docs-search-listbox");
    if (!input || !box || !results) return;

    var index = null, loading = null, active = -1;

    function loadIndex() {
      if (index) return Promise.resolve();
      if (loading) return loading;
      // Resolves relative to the docs page -> docs/search-index.json.
      loading = fetch("search-index.json")
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (data) { index = data; })
        .catch(function () { index = []; });
      return loading;
    }

    function esc(s) {
      return String(s).replace(/[&<>"]/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
      });
    }
    function highlight(text, tokens) {
      var out = esc(text);
      tokens.forEach(function (t) {
        if (!t) return;
        var re = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
        out = out.replace(re, "<mark>$1</mark>");
      });
      return out;
    }

    function search(q) {
      q = q.trim().toLowerCase();
      if (!q || !index) return [];
      var tokens = q.split(/\s+/).filter(Boolean);
      var scored = [];
      index.forEach(function (p) {
        var title = (p.title || "").toLowerCase();
        var group = (p.group || "").toLowerCase();
        var summary = (p.summary || "").toLowerCase();
        var headingHay = (p.headings || []).map(function (h) { return h.t.toLowerCase(); }).join(" ");
        var hay = title + " " + group + " " + summary + " " + headingHay;
        if (!tokens.every(function (t) { return hay.indexOf(t) !== -1; })) return;
        var score = 0;
        tokens.forEach(function (t) {
          if (title.indexOf(t) !== -1) score += 10;
          else if (headingHay.indexOf(t) !== -1) score += 6;
          else if (group.indexOf(t) !== -1) score += 3;
          else score += 2;
        });
        if (title.indexOf(q) === 0) score += 8;
        else if (title.indexOf(q) !== -1) score += 4;
        var anchor = "", anchorText = "";
        if (title.indexOf(q) === -1) {
          var hs = p.headings || [];
          var hm = hs.find(function (h) { return h.t.toLowerCase().indexOf(q) !== -1; }) ||
                   hs.find(function (h) { var ht = h.t.toLowerCase(); return tokens.every(function (t) { return ht.indexOf(t) !== -1; }); });
          if (hm) { anchor = "#" + hm.id; anchorText = hm.t; }
        }
        scored.push({ page: p, score: score, anchor: anchor, anchorText: anchorText });
      });
      scored.sort(function (a, b) { return b.score - a.score || a.page.title.length - b.page.title.length; });
      return scored.slice(0, 8);
    }

    function render(q) {
      if (!q.trim()) { close(); return; }
      var tokens = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      var hits = search(q);
      if (!hits.length) {
        results.innerHTML = '<div class="docs-search-empty">No matches for &ldquo;' + esc(q.trim()) + "&rdquo;</div>";
      } else {
        results.innerHTML = hits.map(function (h, i) {
          var titleHtml = highlight(h.page.title, tokens);
          if (h.anchorText) titleHtml += ' <span aria-hidden="true" style="opacity:.55">&rsaquo;</span> ' + highlight(h.anchorText, tokens);
          return '<a class="docs-search-result" role="option" href="' + esc(h.page.url + h.anchor) + '" data-i="' + i + '">' +
                 '<span class="r-title">' + titleHtml + "</span>" +
                 '<span class="r-crumb">' + esc(h.page.group || "Docs") + "</span></a>";
        }).join("");
      }
      results.hidden = false;
      input.setAttribute("aria-expanded", "true");
      active = -1;
    }
    function close() {
      results.hidden = true;
      input.setAttribute("aria-expanded", "false");
      active = -1;
    }
    function setActive(i) {
      var nodes = results.querySelectorAll(".docs-search-result");
      if (!nodes.length) return;
      active = (i + nodes.length) % nodes.length;
      nodes.forEach(function (n, j) { n.classList.toggle("is-active", j === active); });
      nodes[active].scrollIntoView({ block: "nearest" });
    }

    input.addEventListener("focus", loadIndex);
    input.addEventListener("input", function () {
      loadIndex().then(function () { render(input.value); });
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); setActive(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active - 1); }
      else if (e.key === "Enter") {
        var nodes = results.querySelectorAll(".docs-search-result");
        var pick = (active >= 0 && nodes[active]) ? nodes[active] : nodes[0];
        if (pick) window.location.href = pick.getAttribute("href");
      } else if (e.key === "Escape") {
        if (!results.hidden) close(); else input.blur();
      }
    });
    results.addEventListener("mousemove", function (e) {
      var a = e.target.closest(".docs-search-result");
      if (a) setActive(Number(a.getAttribute("data-i")));
    });
    document.addEventListener("click", function (e) {
      if (!box.contains(e.target)) close();
    });
    // "/" focuses the docs search when not already typing in a field.
    document.addEventListener("keydown", function (e) {
      if (e.key !== "/") return;
      var t = e.target;
      if (t && (/^(input|textarea|select)$/i.test(t.tagName) || t.isContentEditable)) return;
      e.preventDefault();
      input.focus();
    });
  })();
})();
