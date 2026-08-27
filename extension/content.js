// ═══════════════════════════════════════════════════════
// The Signal – Content Script v2.2
// Extracts problem text and sends it to the backend for a clear problem guide.
// Features: Local caching, Definitions section, Refresh button.
// ═══════════════════════════════════════════════════════

(function TheSignal() {
  "use strict";
  if (window.__theSignalMounted) return;
  window.__theSignalMounted = true;

  const CACHE_VERSION = "v5";
  const CACHE_PREFIX = `the_signal_cache_${CACHE_VERSION}_`;
  const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30;
  const MAX_CACHE_ENTRIES = 120;

  // ── Cache Utilities ──

  /**
   * Derive a stable cache key from the current URL, stripping query params
   * and fragments so that e.g. ?tab=… variants share the same cached result.
   */
  function getCacheKey(url, rawText) {
    try {
      const parsed = new URL(url);
      return `${CACHE_PREFIX}${parsed.origin}${parsed.pathname}_${hashText(rawText)}`;
    } catch (_) {
      return `${CACHE_PREFIX}${url}_${hashText(rawText)}`;
    }
  }

  function hashText(text) {
    let hash = 5381;
    for (let index = 0; index < text.length; index += 1) {
      hash = ((hash << 5) + hash) ^ text.charCodeAt(index);
    }
    return (hash >>> 0).toString(36);
  }

  function getFromCache(key) {
    return new Promise((resolve) => {
      chrome.storage.local.get([key], (result) => {
        const entry = result[key];
        if (
          chrome.runtime.lastError ||
          !entry ||
          !entry.spec ||
          !Number.isFinite(entry.savedAt) ||
          Date.now() - entry.savedAt > CACHE_TTL_MS
        ) {
          if (entry) chrome.storage.local.remove(key);
          resolve(null);
        } else {
          resolve(entry.spec);
        }
      });
    });
  }

  function saveToCache(key, data) {
    return new Promise((resolve) => {
      chrome.storage.local.set({ [key]: { savedAt: Date.now(), spec: data } }, resolve);
    });
  }

  function pruneCache() {
    chrome.storage.local.get(null, (items) => {
      if (chrome.runtime.lastError) return;

      const entries = Object.entries(items)
        .filter(([key, value]) => key.startsWith(CACHE_PREFIX) && value && Number.isFinite(value.savedAt))
        .sort(([, a], [, b]) => b.savedAt - a.savedAt);
      const expired = entries
        .filter(([, value]) => Date.now() - value.savedAt > CACHE_TTL_MS)
        .map(([key]) => key);
      const overflow = entries.slice(MAX_CACHE_ENTRIES).map(([key]) => key);
      const keysToRemove = [...new Set([...expired, ...overflow])];

      if (keysToRemove.length) chrome.storage.local.remove(keysToRemove);
    });
  }

  function installNavigationWatcher() {
    if (window.__theSignalHistoryPatched) return;
    window.__theSignalHistoryPatched = true;

    const notify = () => window.dispatchEvent(new Event("the-signal-locationchange"));
    for (const method of ["pushState", "replaceState"]) {
      const original = history[method];
      history[method] = function patchedHistoryMethod(...args) {
        const result = original.apply(this, args);
        notify();
        return result;
      };
    }
    window.addEventListener("popstate", notify);
  }

  // ── DOM Builder Helpers ──

  function createElement(tag, attrs = {}, children = []) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "textContent") {
        el.textContent = value;
      } else if (key === "innerHTML") {
        el.innerHTML = value;
      } else if (key.startsWith("on")) {
        el.addEventListener(key.slice(2).toLowerCase(), value);
      } else {
        el.setAttribute(key, value);
      }
    }
    for (const child of children) {
      if (typeof child === "string") {
        el.appendChild(document.createTextNode(child));
      } else if (child) {
        el.appendChild(child);
      }
    }
    return el;
  }

  // ── Text Extraction (class-name agnostic) ──

  function extractProblemText() {
    const url = window.location.href;
    if (url.includes("leetcode.com")) return extractLeetCode();
    if (url.includes("codeforces.com")) return extractCodeforces();
    return null;
  }

  function extractLeetCode() {
    const el = document.querySelector('[data-track-load="description_content"]');
    if (el && el.innerText.trim().length > 50) return el.innerText.trim();
    return null;
  }

  function extractCodeforces() {
    const el = document.querySelector("div.problem-statement");
    if (el && el.innerText.trim().length > 50) return el.innerText.trim();
    return null;
  }

  // ── API Communication ──

  function fetchSpec(rawText) {
    return new Promise((resolve, reject) => {
      // 60-second timeout to accommodate large problems & cold model starts
      const timeoutId = setTimeout(() => {
        reject(new Error("Extraction Timeout – backend did not respond in 60s."));
      }, 60000);

      chrome.runtime.sendMessage({ type: "FETCH_SPEC", rawText }, (response) => {
        clearTimeout(timeoutId);
        console.log("[The Signal] Backend response:", response);

        if (chrome.runtime.lastError) {
          return reject(new Error(chrome.runtime.lastError.message));
        }
        if (response && response.success) {
          resolve(response.data);
        } else {
          reject(new Error(response ? response.error : "Unknown error from background script"));
        }
      });
    });
  }

  // ── UI Rendering ──

  function renderStatus(body, message, state = "loading", fromCache = false) {
    body.innerHTML = "";
    const children = [
      createElement("span", { class: `ts-status-dot ts-${state}` }),
      createElement("span", { textContent: message }),
    ];
    if (fromCache) {
      children.push(createElement("span", { class: "ts-cache-badge", textContent: "CACHED" }));
    }
    body.appendChild(createElement("div", { class: "ts-status" }, children));
  }

  function renderError(body, message) {
    body.innerHTML = "";
    body.appendChild(
      createElement("div", { class: "ts-status" }, [
        createElement("span", { class: "ts-status-dot ts-error" }),
        createElement("span", { textContent: "Extraction failed" }),
      ])
    );
    body.appendChild(createElement("div", { class: "ts-error-box", textContent: message }));
  }

  function createGuideSection(label, content, variant = "") {
    return createElement("section", { class: `ts-guide-section ${variant}`.trim() }, [
      createElement("div", { class: "ts-guide-label", textContent: label }),
      content,
    ]);
  }

  function createTextList(items, className) {
    const list = createElement("ul", { class: className });
    for (const item of items) {
      list.appendChild(createElement("li", { textContent: item }));
    }
    return list;
  }

  function createDefinitions(definitions) {
    const list = createElement("ul", { class: "ts-definition-list" });
    for (const definition of definitions) {
      const separator = definition.indexOf(":");
      const item = createElement("li", { class: "ts-definition-item" });
      if (separator === -1) {
        item.textContent = definition;
      } else {
        item.appendChild(createElement("strong", { textContent: definition.slice(0, separator).trim() }));
        item.appendChild(document.createTextNode(` — ${definition.slice(separator + 1).trim()}`));
      }
      list.appendChild(item);
    }
    return list;
  }

  function renderSpec(body, spec, fromCache = false) {
    body.innerHTML = "";

    const statusChildren = [
      createElement("span", { class: "ts-status-dot ts-success" }),
      createElement("span", { textContent: "Clarity guide ready" }),
    ];
    if (fromCache) {
      statusChildren.push(createElement("span", { class: "ts-cache-badge", textContent: "CACHED" }));
    }
    body.appendChild(createElement("div", { class: "ts-status ts-ready-status" }, statusChildren));

    body.appendChild(
      createElement("section", { class: "ts-hero" }, [
        createElement("div", { class: "ts-hero-eyebrow", textContent: "THE TASK" }),
        createElement("div", { class: "ts-hero-goal", textContent: spec.goal }),
      ])
    );

    if (spec.mental_model) {
      body.appendChild(
        createGuideSection(
          "THE PICTURE",
          createElement("div", { class: "ts-reading-card ts-picture-text", textContent: spec.mental_model })
        )
      );
    }

    if (spec.definitions && spec.definitions.length) {
      body.appendChild(
        createGuideSection(
          "WORDS THAT MATTER",
          createElement("div", { class: "ts-definition-card" }, [createDefinitions(spec.definitions)]),
          "ts-definitions-section"
        )
      );
    }

    if (spec.requirements && spec.requirements.length) {
      body.appendChild(
        createGuideSection(
          "RULES TO KEEP IN MIND",
          createElement("div", { class: "ts-reading-card" }, [createTextList(spec.requirements, "ts-rule-list")])
        )
      );
    }

    if (spec.watch_out_for && spec.watch_out_for.length) {
      body.appendChild(
        createElement("aside", { class: "ts-watchout" }, [
          createElement("div", { class: "ts-watchout-title", textContent: "DON'T MISS THESE" }),
          createTextList(spec.watch_out_for, "ts-watchout-list"),
        ])
      );
    }

    const detailCards = [];
    if (spec.input_spec && spec.input_spec.length) {
      detailCards.push(
        createElement("div", { class: "ts-detail-card" }, [
          createElement("div", { class: "ts-detail-label", textContent: "YOU ARE GIVEN" }),
          createTextList(spec.input_spec, "ts-technical-list"),
        ])
      );
    }
    if (spec.output_spec) {
      detailCards.push(
        createElement("div", { class: "ts-detail-card" }, [
          createElement("div", { class: "ts-detail-label", textContent: "YOU RETURN" }),
          createElement("div", { class: "ts-detail-output", textContent: spec.output_spec }),
        ])
      );
    }
    if (spec.constraints && spec.constraints.length) {
      const limits = createElement("div", { class: "ts-limit-chips" });
      for (const constraint of spec.constraints) {
        limits.appendChild(createElement("span", { class: "ts-limit-chip", textContent: constraint }));
      }
      detailCards.push(
        createElement("div", { class: "ts-detail-card ts-limits-card" }, [
          createElement("div", { class: "ts-detail-label", textContent: "LIMITS" }),
          limits,
        ])
      );
    }
    if (detailCards.length) {
      body.appendChild(
        createGuideSection("THE DETAILS", createElement("div", { class: "ts-detail-grid" }, detailCards))
      );
    }
  }

  // ── Copy to Clipboard ──

  function specToMarkdown(spec) {
    let md = `## Goal\n${spec.goal}\n\n`;
    if (spec.mental_model) {
      md += `## Plain-English Picture\n${spec.mental_model}\n\n`;
    }
    if (spec.definitions && spec.definitions.length) {
      md += `## Problem-Specific Definitions\n${spec.definitions.map((d) => `- ${d}`).join("\n")}\n\n`;
    }
    if (spec.requirements && spec.requirements.length) {
      md += `## Rules That Matter\n${spec.requirements.map((s) => `- ${s}`).join("\n")}\n\n`;
    }
    if (spec.watch_out_for && spec.watch_out_for.length) {
      md += `## Don't Miss These\n${spec.watch_out_for.map((s) => `- ${s}`).join("\n")}\n\n`;
    }
    if (spec.input_spec && spec.input_spec.length) {
      md += `## What You're Given\n${spec.input_spec.map((s) => `- ${s}`).join("\n")}\n\n`;
    }
    if (spec.output_spec) {
      md += `## What to Return\n${spec.output_spec}\n\n`;
    }
    if (spec.constraints && spec.constraints.length) {
      md += `## Limits\n${spec.constraints.map((c) => `- ${c}`).join("\n")}\n`;
    }
    return md;
  }

  // ── Build the Panel & Button ──

  function buildUI() {
    let currentSpec = null;
    let activeUrl = window.location.href;
    let requestSequence = 0;

    // Overlay
    const overlay = createElement("div", { id: "ts-panel-overlay" });

    // Panel
    const panel = createElement("div", { id: "ts-panel" });

    // Refresh button — created early so runExtraction can reference it
    const refreshBtn = createElement("button", {
      class: "ts-refresh-btn",
      id: "ts-refresh-btn",
      title: "Create a fresh guide for this problem",
      innerHTML: "↺",
      onClick: () => runExtraction(true),
    });

    // Header
    const header = createElement("div", { class: "ts-header" }, [
      createElement("div", { class: "ts-logo-group" }, [
        createElement("div", { class: "ts-logo-icon", innerHTML: "⚡" }),
        createElement("div", {}, [
          createElement("div", { class: "ts-title", textContent: "The Signal" }),
          createElement("div", { class: "ts-subtitle", textContent: "Clarity Guide · No Hints" }),
        ]),
      ]),
      createElement("div", { class: "ts-header-actions" }, [
        refreshBtn,
        createElement("button", {
          class: "ts-close-btn",
          id: "ts-close-btn",
          textContent: "✕",
          onClick: closePanel,
        }),
      ]),
    ]);

    // Body
    const body = createElement("div", { class: "ts-body" });

    // Empty state
    body.appendChild(
      createElement("div", { class: "ts-empty-state" }, [
        createElement("div", { class: "ts-empty-icon", textContent: "📡" }),
        createElement("div", { class: "ts-empty-text", textContent: "Ready to simplify" }),
        createElement("div", {
          class: "ts-empty-hint",
          textContent: 'Click "De-Fluff" for a clearer, shorter version of the problem.',
        }),
      ])
    );

    // Footer
    const copyBtn = createElement("button", {
      class: "ts-copy-btn",
      id: "ts-copy-btn",
      textContent: "Copy as Markdown",
      onClick: function () {
        if (!currentSpec) return;
        navigator.clipboard.writeText(specToMarkdown(currentSpec)).then(() => {
          copyBtn.textContent = "Copied ✓";
          setTimeout(() => {
            copyBtn.textContent = "Copy as Markdown";
          }, 2000);
        });
      },
    });

    const footer = createElement("div", { class: "ts-footer" }, [
      createElement("span", { class: "ts-footer-text", textContent: "The Signal v3.0" }),
      copyBtn,
    ]);

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);

    // Trigger button
    const triggerBtn = createElement("button", {
      id: "ts-defluff-btn",
      textContent: "De-Fluff",
      onClick: openPanel,
    });

    document.body.appendChild(overlay);
    document.body.appendChild(panel);
    document.body.appendChild(triggerBtn);


    overlay.addEventListener("click", closePanel);
    window.addEventListener("the-signal-locationchange", handleNavigation);
    pruneCache();

    function openPanel() {
      panel.classList.add("ts-open");
      overlay.classList.add("ts-visible");
      triggerBtn.classList.add("ts-hidden");
      runExtraction(false);
    }

    function closePanel() {
      panel.classList.remove("ts-open");
      overlay.classList.remove("ts-visible");
      triggerBtn.classList.remove("ts-hidden");
    }

    function handleNavigation() {
      if (window.location.href === activeUrl) return;
      activeUrl = window.location.href;
      requestSequence += 1;
      currentSpec = null;
      closePanel();
      renderStatus(body, "New problem detected. Ready when you are.", "loading");
    }

    async function runExtraction(forceRefresh = false) {
      currentSpec = null;
      const requestId = ++requestSequence;
      const requestUrl = window.location.href;

      // Read the visible statement first. This is instant and makes cache entries
      // resilient if a platform updates a problem statement at the same URL.
      renderStatus(body, "Reading the problem…", "loading");
      const rawText = extractProblemText();
      if (!rawText) {
        refreshBtn.classList.remove("ts-refresh-spinning");
        renderError(
          body,
          "Could not locate the problem statement on this page.\nMake sure you are on a LeetCode or Codeforces problem page."
        );
        return;
      }
      const cacheKey = getCacheKey(requestUrl, rawText);

      // ── Step 1: Cache check (skipped on force refresh) ──
      if (!forceRefresh) {
        renderStatus(body, "Checking your saved guide…", "loading");
        const cached = await getFromCache(cacheKey);
        if (requestId !== requestSequence || requestUrl !== window.location.href) return;
        if (cached) {
          console.log("[The Signal] Cache hit:", cacheKey);
          currentSpec = cached;
          renderSpec(body, cached, /* fromCache */ true);
          return;
        }
        console.log("[The Signal] Cache miss:", cacheKey);
      } else {
        console.log("[The Signal] Force refresh — bypassing cache.");
        // Visually indicate the refresh is in-flight
        refreshBtn.classList.add("ts-refresh-spinning");
      }

      console.log("[The Signal] Payload length:", rawText.length, "chars");

      // ── Step 2: Call backend ──
      renderStatus(body, "Building a clearer version…", "loading");
      try {
        const spec = await fetchSpec(rawText);
        if (requestId !== requestSequence || requestUrl !== window.location.href) return;
        currentSpec = spec;

        // Persist to local storage
        await saveToCache(cacheKey, spec);
        console.log("[The Signal] Result cached at:", cacheKey);

        renderSpec(body, spec, /* fromCache */ false);
      } catch (err) {
        renderError(body, err.message);
      } finally {
        refreshBtn.classList.remove("ts-refresh-spinning");
      }
    }
  }

  // ── Initialize ──

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      installNavigationWatcher();
      buildUI();
    });
  } else {
    installNavigationWatcher();
    buildUI();
  }
})();
