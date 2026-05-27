/**
 * Contexto Scraper Script
 * This script is injected into the active webpage to extract clean, structural, 
 * and token-efficient text context optimized for LLM processing.
 */
(function () {
  try {
    // 1. Basic Metadata Extraction
    const title = document.title || "";
    const url = window.location.href || "";
    
    // Helper to get meta content by name/property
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
    const keywords = getMeta(["keywords", "news_keywords", "og:video:tag"]);
    
    // 2. Active Selection Extraction
    const selectedText = window.getSelection() ? window.getSelection().toString().trim() : "";

    // 3. Structured DOM Content Scraping
    // Keep track of statistics
    const stats = {
      headings: 0,
      lists: 0,
      tables: 0,
      images: 0,
      links: 0,
      words: 0
    };

    // Tracks headings to construct a Table of Contents outline for the LLM
    const headingsOutline = [];

    // DOM Tags we want to completely ignore
    const IGNORED_TAGS = new Set([
      "SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "SVG", "NAV", "FOOTER", 
      "HEADER", "ASIDE", "FORM", "SELECT", "OPTION", "BUTTON", "INPUT", 
      "TEXTAREA", "DIALOG", "HEAD", "TEMPLATE", "TRACK", "VIDEO", "AUDIO",
      "CANVAS", "MAP", "AREA", "OBJECT", "EMBED"
    ]);

    // Check if an element is visible
    const isVisible = (element) => {
      if (!element || element.nodeType !== Node.ELEMENT_NODE) return true;
      
      // Simple checks
      if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true") {
        return false;
      }
      
      // Check class name / ID patterns for common clutter (cookie banners, ads, footers, navs)
      const identifier = ((element.className || "") + " " + (element.id || "")).toLowerCase();
      if (
        identifier.includes("cookie") ||
        identifier.includes("consent") ||
        identifier.includes("privacy-policy-banner") ||
        identifier.includes("banner-ads") ||
        identifier.includes("ad-container") ||
        identifier.includes("social-share") ||
        identifier.includes("nav-menu") ||
        identifier.includes("footer-links") ||
        identifier.includes("sidebar-widget")
      ) {
        return false;
      }

      // Check computed styles
      try {
        const style = window.getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
          return false;
        }
        
        // Check bounding rect if rendered
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          // If the element has child nodes, it might be a container, so don't discard instantly
          if (element.innerText && element.innerText.trim().length > 0) {
            return true;
          }
          return false;
        }
      } catch (e) {
        // Fallback to true if computed styles fail
      }
      
      return true;
    };

    // Main DOM parser function
    const parseNode = (node, depth = 0) => {
      if (!node) return "";
      
      // Handle text nodes
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        // Normalize whitespaces
        return text.replace(/\s+/g, " ");
      }

      // Handle element nodes
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tagName = node.tagName.toUpperCase();

        // 1. Ignore hidden elements or elements in the blacklist
        if (IGNORED_TAGS.has(tagName) || !isVisible(node)) {
          return "";
        }

        // 2. Parse children recursively
        let childContent = "";
        for (const child of node.childNodes) {
          childContent += parseNode(child, depth + 1);
        }
        childContent = childContent.trim();
        if (!childContent && tagName !== "IMG") return "";

        // 3. Wrap tag content with appropriate formatting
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
            // Introduce a simple newline if there's substantial text to keep layout readable
            return `\n${childContent}\n`;

          case "BR":
            return "\n";

          default:
            // Inline elements or other tags: preserve spacing
            return ` ${childContent} `;
        }
      }

      return "";
    };

    // Determine the root target for content parsing
    // We prioritize the main content area (<main>) to capture the core page sections 
    // (such as sidebars, feeds, and articles) and fall back to document.body.
    // This avoids limiting the context to a single <article> block on multi-article pages.
    let rootContainer = document.querySelector("main");
    if (!rootContainer) {
      rootContainer = document.body;
    }

    // Generate plain-text content
    let rawContent = parseNode(rootContainer);

    // Clean up excessive blank lines (more than 2 newlines in a row)
    let cleanedContent = rawContent
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    // Word count calculation
    if (cleanedContent) {
      stats.words = cleanedContent.split(/\s+/).filter(Boolean).length;
    }

    // Prepend a structured Table of Contents outline to orient the LLM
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
    return {
      success: false,
      error: error.message
    };
  }
})();
