// ═══════════════════════════════════════════════════════
// The Signal – Content Script
// Extracts problem text and sends to backend for spec extraction
// ═══════════════════════════════════════════════════════

(function TheSignal() {
  "use strict";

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

    if (url.includes("leetcode.com")) {
      return extractLeetCode();
    }
    if (url.includes("codeforces.com")) {
      return extractCodeforces();
    }
    return null;
  }

  function extractLeetCode() {
    const el = document.querySelector('[data-track-load="description_content"]');
    if (el && el.innerText.trim().length > 50) {
      return el.innerText.trim();
    }
    return null;
  }

  function extractCodeforces() {
    const el = document.querySelector("div.problem-statement");
    if (el && el.innerText.trim().length > 50) {
      return el.innerText.trim();
    }
    return null;
  }

  function extractFallbackText() {
    // Last resort: grab body text, trim navigation/footer noise
    const body = document.body.innerText || "";
    const lines = body.split("\n").filter((l) => l.trim().length > 0);

    // Heuristic: take the middle portion (skip nav/footer)
    const start = Math.floor(lines.length * 0.1);
    const end = Math.floor(lines.length * 0.75);
    const chunk = lines.slice(start, end).join("\n");

    return chunk.length > 100 ? chunk : null;
  }

  // ── API Communication ──

  function fetchSpec(rawText) {
    return new Promise((resolve, reject) => {
      // 30-second timeout
      const timeoutId = setTimeout(() => {
        reject(new Error("Extraction Timeout - Check Console"));
      }, 30000);

      chrome.runtime.sendMessage(
        { type: "FETCH_SPEC", rawText },
        (response) => {
          clearTimeout(timeoutId);
          console.log("Frontend received:", response);
          
          if (chrome.runtime.lastError) {
            return reject(new Error(chrome.runtime.lastError.message));
          }
          if (response && response.success) {
            resolve(response.data);
          } else {
            reject(new Error(response ? response.error : "Unknown error from background script"));
          }
        }
      );
    });
  }

  // ── UI Rendering ──

  function renderStatus(body, message, state = "loading") {
    body.innerHTML = "";
    const status = createElement("div", { class: "ts-status" }, [
      createElement("span", { class: `ts-status-dot ts-${state}` }),
      createElement("span", { textContent: message }),
    ]);
    body.appendChild(status);
  }

  function renderError(body, message) {
    body.innerHTML = "";
    const status = createElement("div", { class: "ts-status" }, [
      createElement("span", { class: "ts-status-dot ts-error" }),
      createElement("span", { textContent: "Extraction failed" }),
    ]);
    const box = createElement("div", {
      class: "ts-error-box",
      textContent: message,
    });
    body.appendChild(status);
    body.appendChild(box);
  }

  function renderSpec(body, spec) {
    body.innerHTML = "";

    const status = createElement("div", { class: "ts-status" }, [
      createElement("span", { class: "ts-status-dot ts-success" }),
      createElement("span", { textContent: "Spec extracted successfully" }),
    ]);
    body.appendChild(status);

    // Goal
    const goalSection = createElement("div", { class: "ts-spec-section" }, [
      createElement("div", { class: "ts-spec-label", textContent: "Goal" }),
      createElement("div", { class: "ts-spec-card" }, [
        createElement("div", { class: "ts-goal-text", textContent: spec.goal }),
      ]),
    ]);
    body.appendChild(goalSection);

    if (spec.mental_model) {
      const mentalSection = createElement("div", { class: "ts-spec-section" }, [
        createElement("div", { class: "ts-spec-label", textContent: "Mental Model" }),
        createElement("div", { class: "ts-spec-card" }, [
          createElement("div", { class: "ts-goal-text", textContent: spec.mental_model }),
        ]),
      ]);
      body.appendChild(mentalSection);
    }

    if (spec.requirements && spec.requirements.length > 0) {
      const logicList = createElement("ul", { class: "ts-spec-list" });
      const parseSimpleMarkdown = (str) => str.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/`(.*?)`/g, '<code>$1</code>');
      for (const step of spec.requirements) {
        logicList.appendChild(createElement("li", { innerHTML: parseSimpleMarkdown(step) }));
      }
      const logicSection = createElement("div", { class: "ts-spec-section" }, [
        createElement("div", { class: "ts-spec-label", textContent: "Problem Constraints & Requirements" }),
        createElement("div", { class: "ts-spec-card" }, [logicList]),
      ]);
      body.appendChild(logicSection);
    }

    // Input Spec
    if (spec.input_spec && spec.input_spec.length > 0) {
      const inputList = createElement("ul", { class: "ts-spec-list" });
      for (const item of spec.input_spec) {
        inputList.appendChild(createElement("li", { textContent: item }));
      }
      const inputSection = createElement("div", { class: "ts-spec-section" }, [
        createElement("div", { class: "ts-spec-label", textContent: "Input" }),
        createElement("div", { class: "ts-spec-card" }, [inputList]),
      ]);
      body.appendChild(inputSection);
    }

    // Output Spec
    if (spec.output_spec) {
      const outputSection = createElement("div", { class: "ts-spec-section" }, [
        createElement("div", { class: "ts-spec-label", textContent: "Output" }),
        createElement("div", { class: "ts-spec-card" }, [
          createElement("div", {
            class: "ts-output-text",
            textContent: spec.output_spec,
          }),
        ]),
      ]);
      body.appendChild(outputSection);
    }

    // Constraints
    if (spec.constraints && spec.constraints.length > 0) {
      const conList = createElement("ul", { class: "ts-spec-list" });
      for (const c of spec.constraints) {
        conList.appendChild(createElement("li", { textContent: c }));
      }
      const conSection = createElement("div", { class: "ts-spec-section" }, [
        createElement("div", {
          class: "ts-spec-label",
          textContent: "Constraints",
        }),
        createElement("div", { class: "ts-spec-card" }, [conList]),
      ]);
      body.appendChild(conSection);
    }
  }

  // ── Copy to Clipboard ──

  function specToMarkdown(spec) {
    let md = `## Goal\n${spec.goal}\n\n`;
    if (spec.mental_model) {
      md += `## Mental Model\n${spec.mental_model}\n\n`;
    }
    if (spec.requirements && spec.requirements.length) {
      md += `## Problem Constraints & Requirements\n${spec.requirements.map((s) => `- ${s}`).join("\n")}\n\n`;
    }
    if (spec.input_spec && spec.input_spec.length) {
      md += `## Input\n${spec.input_spec.map((s) => `- \`${s}\``).join("\n")}\n\n`;
    }
    if (spec.output_spec) {
      md += `## Output\n${spec.output_spec}\n\n`;
    }
    if (spec.constraints && spec.constraints.length) {
      md += `## Constraints\n${spec.constraints.map((c) => `- ${c}`).join("\n")}\n`;
    }
    return md;
  }

  // ── Build the Panel & Button ──

  function buildUI() {
    let currentSpec = null;

    // Overlay
    const overlay = createElement("div", { id: "ts-panel-overlay" });

    // Panel
    const panel = createElement("div", { id: "ts-panel" });

    // Header
    const header = createElement("div", { class: "ts-header" }, [
      createElement("div", { class: "ts-logo-group" }, [
        createElement("div", { class: "ts-logo-icon", innerHTML: "⚡" }),
        createElement("div", {}, [
          createElement("div", { class: "ts-title", textContent: "The Signal" }),
          createElement("div", {
            class: "ts-subtitle",
            textContent: "Problem Extractor",
          }),
        ]),
      ]),
      createElement("button", {
        class: "ts-close-btn",
        textContent: "✕",
        onClick: closePanel,
      }),
    ]);

    // Body
    const body = createElement("div", { class: "ts-body" });

    // Empty state
    const empty = createElement("div", { class: "ts-empty-state" }, [
      createElement("div", { class: "ts-empty-icon", textContent: "📡" }),
      createElement("div", {
        class: "ts-empty-text",
        textContent: "Ready to extract",
      }),
      createElement("div", {
        class: "ts-empty-hint",
        textContent: 'Click "De-Fluff" to strip the problem down to its spec.',
      }),
    ]);
    body.appendChild(empty);

    // Footer
    const copyBtn = createElement("button", {
      class: "ts-copy-btn",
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
      createElement("span", {
        class: "ts-footer-text",
        textContent: "The Signal v1.0",
      }),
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

    // Append to DOM
    document.body.appendChild(overlay);
    document.body.appendChild(panel);
    document.body.appendChild(triggerBtn);

    // Overlay click closes panel
    overlay.addEventListener("click", closePanel);

    function openPanel() {
      panel.classList.add("ts-open");
      overlay.classList.add("ts-visible");
      triggerBtn.classList.add("ts-hidden");
      runExtraction();
    }

    function closePanel() {
      panel.classList.remove("ts-open");
      overlay.classList.remove("ts-visible");
      triggerBtn.classList.remove("ts-hidden");
    }

    async function runExtraction() {
      currentSpec = null;
      renderStatus(body, "Extracting problem text…", "loading");

      const rawText = extractProblemText();
      if (!rawText) {
        renderError(
          body,
          "Could not locate the problem statement on this page. Make sure you are on a LeetCode or Codeforces problem page."
        );
        return;
      }

      console.log("Payload sent to backend:", rawText.length);

      renderStatus(body, "Sending to backend for analysis…", "loading");

      try {
        const spec = await fetchSpec(rawText);
        currentSpec = spec;
        renderSpec(body, spec);
      } catch (err) {
        renderError(
          body,
          `${err.message}\n\nMake sure the backend is running and reachable.`
        );
      }
    }
  }

  // ── Initialize ──

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", buildUI);
  } else {
    buildUI();
  }
})();
