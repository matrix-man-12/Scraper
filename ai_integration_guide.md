# AI Integration Guide: High-Fidelity Webpage Scraping and Element Selection

This document is optimized for ingestion by an AI coding assistant. It outlines how to integrate the high-fidelity web scraping and targeted element selection features into an existing Chrome extension.

---

## 🏗️ System Architecture Overview

The system consists of two standalone content scripts that are injected on-demand into the active tab, and a set of UI/controller hooks that initiate the injections and receive the scraped results.

```mermaid
graph TD
    UI[Extension UI / Side Panel] -->|Inject on-demand via chrome.scripting| ActiveTab[Active Webpage]
    UI -->|Button 1: Whole Page| Scraper[scraper.js]
    UI -->|Button 2: Select Area| Inspector[inspector.js]
    Scraper -->|Synchronous Return| UI
    Inspector -->|Asynchronous chrome.runtime.sendMessage| UI
```

1. **Full-Page Scraper (`scraper.js`)**: Injected to scrape the whole visible content tree under `<main>` or `<body>`. Returns parsed text synchronously to the injection callback.
2. **Element-Level Inspector (`inspector.js`)**: Injected to enable interactive hover outline highlighting. On element click, it parses *only* that subtree and sends the results asynchronously via a standard Chrome runtime message.
3. **Controller Hooks (`sidepanel.js`)**: Launches the scripts and handles data binding/state updates.

---

## 📄 Component 1: Full-Page Scraper (`scraper.js`)

This script is self-contained. It walks the DOM recursively, filters out navigation/hidden noise, maps HTML elements to markdown structures, compiles text statistics, resolves relative URLs, and prepends a Table of Contents structure outline.

```javascript
/**
 * Contexto Scraper Script (Standalone)
 * Extracts structured, raw plain-text context from the active webpage.
 */
(function () {
  try {
    const title = document.title || "";
    const url = window.location.href || "";
    
    // 1. Get page metadata
    const getMeta = (names) => {
      for (const name of names) {
        const el = document.querySelector(`meta[name="${name}"], meta[property="${name}"]`);
        if (el && el.getAttribute("content")) {
          return el.getAttribute("content").trim();
        }
      }
      return "";
    };

    const description = getMeta(["description", "og:description", "twitter:description"]);
    const keywords = getMeta(["keywords", "og:video:tag"]);
    const selectedText = window.getSelection() ? window.getSelection().toString().trim() : "";

    // 2. Parse statistics
    const stats = { headings: 0, lists: 0, tables: 0, images: 0, links: 0, words: 0 };
    const headingsOutline = [];

    // Tag ignore list (noise)
    const IGNORED_TAGS = new Set([
      "SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "SVG", "NAV", "FOOTER", 
      "HEADER", "ASIDE", "FORM", "SELECT", "OPTION", "BUTTON", "INPUT", 
      "TEXTAREA", "DIALOG", "HEAD", "TEMPLATE", "TRACK", "VIDEO", "AUDIO",
      "CANVAS", "MAP", "AREA", "OBJECT", "EMBED"
    ]);

    // Check visibility & ad indicators
    const isVisible = (element) => {
      if (!element || element.nodeType !== Node.ELEMENT_NODE) return true;
      if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true") return false;
      
      const identifier = ((element.className || "") + " " + (element.id || "")).toLowerCase();
      if (
        identifier.includes("cookie") || identifier.includes("consent") ||
        identifier.includes("ad-container") || identifier.includes("social-share") ||
        identifier.includes("nav-menu") || identifier.includes("footer-links") ||
        identifier.includes("sidebar-widget")
      ) {
        return false;
      }

      try {
        const style = window.getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
        
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          if (element.innerText && element.innerText.trim().length > 0) return true;
          return false;
        }
      } catch (e) {}
      return true;
    };

    // Recursive DOM node walker
    const parseNode = (node) => {
      if (!node) return "";
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.replace(/\s+/g, " ");
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const tagName = node.tagName.toUpperCase();
        if (IGNORED_TAGS.has(tagName) || !isVisible(node)) return "";

        let childContent = "";
        for (const child of node.childNodes) {
          childContent += parseNode(child);
        }
        childContent = childContent.trim();
        if (!childContent && tagName !== "IMG") return "";

        switch (tagName) {
          case "H1":
            stats.headings++;
            headingsOutline.push({ level: 1, text: childContent });
            return `\n\n# ${childContent}\n\n`;
          case "H2":
            stats.headings++;
            headingsOutline.push({ level: 2, text: childContent });
            return `\n\n## ${childContent}\n\n`;
          case "H3":
            stats.headings++;
            headingsOutline.push({ level: 3, text: childContent });
            return `\n\n### ${childContent}\n\n`;
          case "H4":
            stats.headings++;
            headingsOutline.push({ level: 4, text: childContent });
            return `\n\n#### ${childContent}\n\n`;
          case "H5":
            stats.headings++;
            headingsOutline.push({ level: 5, text: childContent });
            return `\n\n##### ${childContent}\n\n`;
          case "H6":
            stats.headings++;
            headingsOutline.push({ level: 6, text: childContent });
            return `\n\n###### ${childContent}\n\n`;
          case "P":
            return `\n\n${childContent}\n\n`;
          case "LI":
            stats.lists++;
            return `\n- ${childContent}`;
          case "UL":
          case "OL":
            return `\n${childContent}\n`;
          case "STRONG":
          case "B":
            return ` **${childContent}** `;
          case "EM":
          case "I":
            return ` *${childContent}* `;
          case "CODE":
            return ` \`${childContent}\` `;
          case "PRE":
            return `\n\n\`\`\`\n${childContent}\n\`\`\`\n\n`;
          case "A":
            const href = node.href; // Dynamically expands relative links to absolute URL natively
            if (href && href.startsWith("http")) {
              stats.links++;
              return ` [${childContent}](${href}) `;
            }
            return ` ${childContent} `;
          case "IMG":
            const alt = node.getAttribute("alt") || node.getAttribute("title") || "";
            if (alt) {
              stats.images++;
              return ` [Image: ${alt.trim()}] `;
            }
            return "";
          case "TABLE":
            stats.tables++;
            return `\n\n${childContent}\n\n`;
          case "TR":
            return `\n| ${childContent}`;
          case "TD":
          case "TH":
            return ` ${childContent} |`;
          case "DIV":
          case "SECTION":
          case "ARTICLE":
          case "MAIN":
            return `\n${childContent}\n`;
          case "BR":
            return "\n";
          default:
            return ` ${childContent} `;
        }
      }
      return "";
    };

    // Prioritize <main> container to capture entire feeds and sidebars together on listing pages
    let rootContainer = document.querySelector("main");
    if (!rootContainer) {
      rootContainer = document.body;
    }

    let rawContent = parseNode(rootContainer);
    let cleanedContent = rawContent
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (cleanedContent) {
      stats.words = cleanedContent.split(/\s+/).filter(Boolean).length;
    }

    // Prepend dynamic table of contents outline
    if (headingsOutline.length > 0) {
      let outlineText = "=== WEBPAGE STRUCTURE OUTLINE ===\n";
      headingsOutline.forEach(h => {
        const indent = "  ".repeat(Math.max(0, h.level - 1));
        outlineText += `${indent}- ${h.text}\n`;
      });
      outlineText += "=================================\n\n";
      cleanedContent = outlineText + cleanedContent;
    }

    return {
      success: true,
      title: title,
      url: url,
      description: description,
      keywords: keywords,
      selectedText: selectedText,
      content: cleanedContent,
      stats: stats
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
})();
```

---

## 🎯 Component 2: Element-Level Inspector (`inspector.js`)

This script handles visual interactions inside the browser webpage, rendering a floating overlay box dynamically corresponding to the hovered node bounding box, displaying guidance headers, blocking click navigation, and parsing only the clicked element before reporting back to the extension.

```javascript
/**
 * Contexto Webpage Element Inspector (Standalone)
 * Injects a visual selector frame on the page and extracts context for a selected element.
 */
(function () {
  if (window.__contextoInspectorActive) return;
  window.__contextoInspectorActive = true;

  // 1. Create Glowing Hover Outline Overlay
  const overlay = document.createElement("div");
  overlay.id = "contexto-inspector-overlay";
  Object.assign(overlay.style, {
    position: "fixed",
    pointerEvents: "none",
    zIndex: "9999999",
    border: "2px solid #7e5bef",
    backgroundColor: "rgba(126, 91, 239, 0.08)",
    boxShadow: "0 0 10px rgba(126, 91, 239, 0.4), inset 0 0 10px rgba(126, 91, 239, 0.1)",
    borderRadius: "4px",
    transition: "all 0.08s ease-out",
    display: "none",
    top: "0px", left: "0px", width: "0px", height: "0px"
  });

  // 2. Create Instructions Toast banner
  const toast = document.createElement("div");
  toast.id = "contexto-inspector-toast";
  toast.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px;">
      <span style="width: 8px; height: 8px; border-radius: 50%; background-color: #7e5bef; box-shadow: 0 0 6px #7e5bef; animation: pulse 1.5s infinite alternate;"></span>
      <span style="font-weight: 700; color: #fff; letter-spacing: 0.5px;">CONTEXTO SELECTOR ACTIVE</span>
    </div>
    <div style="font-size: 11px; color: #9ca3af; margin-top: 4px;">
      Hover and click an element to capture its context. Press <strong style="color: #7e5bef; background: rgba(126,91,239,0.15); padding: 1px 4px; border-radius: 3px;">ESC</strong> to cancel.
    </div>
    <style>
      @keyframes pulse {
        0% { transform: scale(0.8); opacity: 0.5; }
        100% { transform: scale(1.2); opacity: 1; }
      }
    </style>
  `;
  Object.assign(toast.style, {
    position: "fixed",
    top: "20px", left: "50%", transform: "translateX(-50%)",
    zIndex: "99999999",
    backgroundColor: "#0d0a1b",
    border: "1px solid rgba(126, 91, 239, 0.3)",
    boxShadow: "0 10px 25px rgba(0, 0, 0, 0.5), 0 0 15px rgba(126, 91, 239, 0.15)",
    padding: "10px 18px", borderRadius: "8px",
    fontFamily: "'Inter', -apple-system, sans-serif", fontSize: "12px",
    textAlign: "center", pointerEvents: "none"
  });

  document.documentElement.appendChild(overlay);
  document.documentElement.appendChild(toast);

  let currentTarget = null;
  const IGNORED_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "SVG", "NAV", "FOOTER", 
    "HEADER", "ASIDE", "FORM", "SELECT", "OPTION", "BUTTON", "INPUT", 
    "TEXTAREA", "DIALOG", "HEAD", "TEMPLATE", "TRACK", "VIDEO", "AUDIO",
    "CANVAS", "MAP", "AREA", "OBJECT", "EMBED"
  ]);

  const isVisible = (element) => {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return true;
    if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true") return false;
    if (element === overlay || element === toast || toast.contains(element) || overlay.contains(element)) return false;

    try {
      const style = window.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        if (element.innerText && element.innerText.trim().length > 0) return true;
        return false;
      }
    } catch (e) {}
    return true;
  };

  const handleMouseOver = (e) => {
    const target = e.target;
    if (!target || target === document.documentElement || target === document.body) {
      overlay.style.display = "none";
      return;
    }

    const tagName = target.tagName.toUpperCase();
    if (IGNORED_TAGS.has(tagName) || !isVisible(target)) return;

    currentTarget = target;
    const rect = target.getBoundingClientRect();
    
    overlay.style.top = `${rect.top}px`;
    overlay.style.left = `${rect.left}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    overlay.style.display = "block";
  };

  const scrapeElement = (rootNode) => {
    const stats = { headings: 0, lists: 0, tables: 0, images: 0, links: 0, words: 0 };
    const headingsOutline = [];

    const parseNode = (node) => {
      if (!node) return "";
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.replace(/\s+/g, " ");
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const tagName = node.tagName.toUpperCase();
        if (IGNORED_TAGS.has(tagName) || !isVisible(node)) return "";

        let childContent = "";
        for (const child of node.childNodes) {
          childContent += parseNode(child);
        }
        childContent = childContent.trim();
        if (!childContent && tagName !== "IMG") return "";

        switch (tagName) {
          case "H1":
            stats.headings++;
            headingsOutline.push({ level: 1, text: childContent });
            return `\n\n# ${childContent}\n\n`;
          case "H2":
            stats.headings++;
            headingsOutline.push({ level: 2, text: childContent });
            return `\n\n## ${childContent}\n\n`;
          case "H3":
            stats.headings++;
            headingsOutline.push({ level: 3, text: childContent });
            return `\n\n### ${childContent}\n\n`;
          case "H4":
            stats.headings++;
            headingsOutline.push({ level: 4, text: childContent });
            return `\n\n#### ${childContent}\n\n`;
          case "H5":
            stats.headings++;
            headingsOutline.push({ level: 5, text: childContent });
            return `\n\n##### ${childContent}\n\n`;
          case "H6":
            stats.headings++;
            headingsOutline.push({ level: 6, text: childContent });
            return `\n\n###### ${childContent}\n\n`;
          case "P":
            return `\n\n${childContent}\n\n`;
          case "LI":
            stats.lists++;
            return `\n- ${childContent}`;
          case "UL":
          case "OL":
            return `\n${childContent}\n`;
          case "STRONG":
          case "B":
            return ` **${childContent}** `;
          case "EM":
          case "I":
            return ` *${childContent}* `;
          case "CODE":
            return ` \`${childContent}\` `;
          case "PRE":
            return `\n\n\`\`\`\n${childContent}\n\`\`\`\n\n`;
          case "A":
            const href = node.href; // Dynamically expands relative links to absolute URL natively
            if (href && href.startsWith("http")) {
              stats.links++;
              return ` [${childContent}](${href}) `;
            }
            return ` ${childContent} `;
          case "IMG":
            const alt = node.getAttribute("alt") || node.getAttribute("title") || "";
            if (alt) {
              stats.images++;
              return ` [Image: ${alt.trim()}] `;
            }
            return "";
          case "TABLE":
            stats.tables++;
            return `\n\n${childContent}\n\n`;
          case "TR":
            return `\n| ${childContent}`;
          case "TD":
          case "TH":
            return ` ${childContent} |`;
          case "DIV":
          case "SECTION":
          case "ARTICLE":
          case "MAIN":
            return `\n${childContent}\n`;
          case "BR":
            return "\n";
          default:
            return ` ${childContent} `;
        }
      }
      return "";
    };

    let rawContent = parseNode(rootNode);
    let cleanedContent = rawContent
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (cleanedContent) {
      stats.words = cleanedContent.split(/\s+/).filter(Boolean).length;
    }

    if (headingsOutline.length > 0) {
      let outlineText = "=== SEGMENT STRUCTURE OUTLINE ===\n";
      headingsOutline.forEach(h => {
        const indent = "  ".repeat(Math.max(0, h.level - 1));
        outlineText += `${indent}- ${h.text}\n`;
      });
      outlineText += "=================================\n\n";
      cleanedContent = outlineText + cleanedContent;
    }

    return { content: cleanedContent, stats: stats };
  };

  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (currentTarget) {
      const result = scrapeElement(currentTarget);
      const payload = {
        success: true,
        title: document.title || "Focused Element",
        url: window.location.href,
        content: result.content,
        stats: result.stats,
        tagName: currentTarget.tagName.toUpperCase(),
        selectedText: ""
      };

      // Dispatches data back to Sidepanel
      chrome.runtime.sendMessage({
        type: "ELEMENT_SELECTED",
        data: payload
      });

      shutdown();
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") shutdown();
  };

  document.addEventListener("mouseover", handleMouseOver, true);
  document.addEventListener("click", handleClick, true);
  document.addEventListener("keydown", handleKeyDown, true);

  const shutdown = () => {
    document.removeEventListener("mouseover", handleMouseOver, true);
    document.removeEventListener("click", handleClick, true);
    document.removeEventListener("keydown", handleKeyDown, true);

    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    if (toast.parentNode) toast.parentNode.removeChild(toast);
    window.__contextoInspectorActive = false;
  };
})();
```

---

## 🔀 Component 3: Integration Triggers and Message Routing

Integrate these functions in your extension's controller/UI script (`sidepanel.js` or `popup.js`) to trigger injections and listen for outputs.

### 1. Trigger Full Page Scrape
```javascript
async function captureWholePage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.url.startsWith("chrome://")) return;

  chrome.scripting.executeScript(
    {
      target: { tabId: tab.id },
      files: ["scraper.js"]
    },
    (results) => {
      if (chrome.runtime.lastError || !results || !results[0] || !results[0].result) {
        console.error("Scrape failed:", chrome.runtime.lastError);
        return;
      }
      
      const payload = results[0].result;
      if (payload.success) {
        displayScrapedContext(payload); // Apply to your context text area
      }
    }
  );
}
```

### 2. Trigger Element-Level Selector
```javascript
async function startAreaSelection() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.url.startsWith("chrome://")) return;

  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["inspector.js"]
  }, () => {
    if (chrome.runtime.lastError) {
      console.error("Selector launch failed:", chrome.runtime.lastError);
    }
  });
}
```

### 3. Setup Runtime Message Listener
This catches asynchronous selection events emitted by `inspector.js` when the user clicks an outline element. Place this in your controller startup listener.
```javascript
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "ELEMENT_SELECTED") {
    const payload = message.data;
    if (payload.success) {
      displayScrapedContext(payload); // Apply to your context text area
    } else {
      console.error("Selection Scraper failed:", payload.error);
    }
  }
});
```

---

## 🎨 Component 4: Standalone UI Templates

Use these minimal snippets to style and trigger actions inside your extension layout.

### 1. Action Triggers (HTML)
```html
<div class="action-grid" style="display: flex; gap: 8px; width: 100%;">
  <button id="btn-capture-whole" style="flex: 1; padding: 10px; cursor: pointer; border-radius: 6px; font-weight: 600;">
    Whole Page
  </button>
  <button id="btn-select-area" style="flex: 1; padding: 10px; cursor: pointer; border-radius: 6px; font-weight: 600;">
    Select Area
  </button>
</div>
```

### 2. Dynamic Scope Badges (HTML & JS)
Create a badge to clearly alert the user to the captured context's scope (Whole Page vs a specific element class).
```html
<div class="badge-row" style="display: flex; justify-content: space-between; margin-bottom: 8px;">
  <span>Context Scope:</span>
  <span id="badge-scope" class="badge bg-purple" style="font-size: 10px; padding: 2px 6px; border-radius: 8px;">None</span>
</div>
```
Inside your `displayScrapedContext(payload)` function, update the badge dynamically:
```javascript
function displayScrapedContext(payload) {
  const badge = document.getElementById("badge-scope");
  if (payload.tagName) {
    badge.textContent = `Focused: ${payload.tagName}`;
    badge.style.backgroundColor = "rgba(126, 91, 239, 0.15)";
    badge.style.color = "#7e5bef";
  } else {
    badge.textContent = "Whole Page";
    badge.style.backgroundColor = "rgba(16, 185, 129, 0.15)";
    badge.style.color = "#10b981";
  }
  
  // Set context container
  document.getElementById("context-text-area").value = payload.content;
}
```
