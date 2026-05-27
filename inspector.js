/**
 * Contexto Webpage Element Inspector
 * Injected on-demand into the active tab to handle hover highlighting overlays,
 * instructions toast, click interception, selective element scraping, and messaging.
 */
(function () {
  // Prevent duplicate execution
  if (window.__contextoInspectorActive) {
    return;
  }
  window.__contextoInspectorActive = true;

  // 1. Create Hover Highlight Box
  const overlay = document.createElement("div");
  overlay.id = "contexto-inspector-overlay";
  Object.assign(overlay.style, {
    position: "fixed",
    pointerEvents: "none", // Must allow click-throughs
    zIndex: "9999999",
    border: "2px solid #7e5bef",
    backgroundColor: "rgba(126, 91, 239, 0.08)",
    boxShadow: "0 0 10px rgba(126, 91, 239, 0.4), inset 0 0 10px rgba(126, 91, 239, 0.1)",
    borderRadius: "4px",
    transition: "all 0.08s ease-out",
    display: "none",
    top: "0px",
    left: "0px",
    width: "0px",
    height: "0px"
  });

  // 2. Create Instructions Banner Toast
  const toast = document.createElement("div");
  toast.id = "contexto-inspector-toast";
  toast.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px;">
      <span style="width: 8px; height: 8px; border-radius: 50%; background-color: #7e5bef; box-shadow: 0 0 6px #7e5bef; animation: pulse 1.5s infinite alternate;"></span>
      <span style="font-weight: 700; color: #fff; letter-spacing: 0.5px;">CONTEXTO CAPTURE MODE</span>
    </div>
    <div style="font-size: 11px; color: #9ca3af; margin-top: 4px;">
      Hover and click an element to capture its text context. Press <strong style="color: #7e5bef; background: rgba(126,91,239,0.15); padding: 1px 4px; border-radius: 3px;">ESC</strong> to exit.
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
    top: "20px",
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: "99999999",
    backgroundColor: "#0d0a1b",
    border: "1px solid rgba(126, 91, 239, 0.3)",
    boxShadow: "0 10px 25px rgba(0, 0, 0, 0.5), 0 0 15px rgba(126, 91, 239, 0.15)",
    padding: "10px 18px",
    borderRadius: "8px",
    fontFamily: "'Inter', -apple-system, sans-serif",
    fontSize: "12px",
    textAlign: "center",
    pointerEvents: "none"
  });

  // Append elements to document root
  document.documentElement.appendChild(overlay);
  document.documentElement.appendChild(toast);

  let currentTarget = null;

  // DOM node blacklists
  const IGNORED_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "SVG", "NAV", "FOOTER", 
    "HEADER", "ASIDE", "FORM", "SELECT", "OPTION", "BUTTON", "INPUT", 
    "TEXTAREA", "DIALOG", "HEAD", "TEMPLATE", "TRACK", "VIDEO", "AUDIO",
    "CANVAS", "MAP", "AREA", "OBJECT", "EMBED"
  ]);

  // Check element visibility
  const isVisible = (element) => {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) return true;
    if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true") {
      return false;
    }
    
    // Skip if it is our own overlay or toast
    if (element === overlay || element === toast || toast.contains(element) || overlay.contains(element)) {
      return false;
    }

    try {
      const style = window.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
        return false;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        if (element.innerText && element.innerText.trim().length > 0) {
          return true;
        }
        return false;
      }
    } catch (e) {
      // Ignore styles check errors
    }
    return true;
  };

  // Hover detection handler
  const handleMouseOver = (e) => {
    const target = e.target;
    if (!target || target === document.documentElement || target === document.body) {
      overlay.style.display = "none";
      return;
    }

    // Skip elements in ignored lists or elements that are invisible
    const tagName = target.tagName.toUpperCase();
    if (IGNORED_TAGS.has(tagName) || !isVisible(target)) {
      return;
    }

    currentTarget = target;
    
    // Reposition high-fidelity highlight overlay
    const rect = target.getBoundingClientRect();
    
    overlay.style.top = `${rect.top}px`;
    overlay.style.left = `${rect.left}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
    overlay.style.display = "block";
  };

  // Traversal & Parsing Logic for the chosen element node
  const scrapeElement = (rootNode) => {
    const stats = {
      headings: 0,
      lists: 0,
      tables: 0,
      images: 0,
      links: 0,
      words: 0
    };

    const headingsOutline = [];

    const parseNode = (node) => {
      if (!node) return "";
      
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent.replace(/\s+/g, " ");
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const tagName = node.tagName.toUpperCase();

        if (IGNORED_TAGS.has(tagName) || !isVisible(node)) {
          return "";
        }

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
            const href = node.href;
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

    return {
      content: cleanedContent,
      stats: stats
    };
  };

  // Intercept webpage clicks
  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (currentTarget) {
      // Perform focused extraction
      const result = scrapeElement(currentTarget);
      
      const payload = {
        success: true,
        title: document.title || "Focused Element",
        url: window.location.href,
        content: result.content,
        stats: result.stats,
        tagName: currentTarget.tagName.toUpperCase(),
        selectedText: "" // Selection is optional here
      };

      // Message back to Sidepanel
      chrome.runtime.sendMessage({
        type: "ELEMENT_SELECTED",
        data: payload
      });

      // Shuts down
      shutdown();
    }
  };

  // Intercept keystrokes (ESC)
  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      shutdown();
    }
  };

  // Bind Webpage Event Listeners
  document.addEventListener("mouseover", handleMouseOver, true);
  document.addEventListener("click", handleClick, true);
  document.addEventListener("keydown", handleKeyDown, true);

  // Terminate and Cleanup Inspection Mode
  const shutdown = () => {
    document.removeEventListener("mouseover", handleMouseOver, true);
    document.removeEventListener("click", handleClick, true);
    document.removeEventListener("keydown", handleKeyDown, true);

    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
    if (toast.parentNode) {
      toast.parentNode.removeChild(toast);
    }

    window.__contextoInspectorActive = false;
  };
})();
