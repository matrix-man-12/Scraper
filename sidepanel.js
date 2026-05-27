/**
 * Contexto Side Panel Orchestration
 * Coordinates active tab tracking, scraper script injection,
 * metadata updates, copy operations, and the simulated AI sandbox chat.
 */

// State Management
let capturedContext = null;
let contextAttached = false;

document.addEventListener("DOMContentLoaded", () => {
  // Initial active tab query
  updateActiveTabInfo();

  // Establish Listeners for Browser Tab Changes
  // Keep active tab state dynamic
  chrome.tabs.onActivated.addListener(updateActiveTabInfo);
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete') {
      updateActiveTabInfo();
    }
  });

  // Setup Core Event Listeners
  initializeTabs();
  initializeAccordion();
  initializeScraperTrigger();
  initializeInspectTrigger();
  initializeMessageListener();
  initializeCopyTrigger();
  initializeChatSandbox();
});

/**
 * Update current active browser tab details on the header banner
 */
async function updateActiveTabInfo() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const titleEl = document.getElementById("active-tab-title");
    const domainEl = document.getElementById("active-tab-domain");

    if (tab && tab.url) {
      titleEl.textContent = tab.title || "Untitled Webpage";
      
      try {
        const urlObj = new URL(tab.url);
        domainEl.textContent = urlObj.hostname;
        domainEl.style.display = "inline-block";
      } catch (err) {
        domainEl.textContent = "Local Page";
      }
    } else {
      titleEl.textContent = "No active webpage detected";
      domainEl.textContent = "None";
      domainEl.style.display = "none";
    }
  } catch (error) {
    console.error("Error updating tab info:", error);
  }
}

/**
 * Handle switching between standard tabs
 */
function initializeTabs() {
  const tabs = document.querySelectorAll(".tab-link");
  const panels = document.querySelectorAll(".tab-panel");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      // Deactivate all
      tabs.forEach((t) => t.classList.remove("active"));
      panels.forEach((p) => p.classList.remove("active"));

      // Activate selected
      tab.classList.add("active");
      const targetId = tab.getAttribute("data-tab");
      document.getElementById(targetId).classList.add("active");
    });
  });
}

/**
 * Accordion slider for full page metadata (URL, description, keywords)
 */
function initializeAccordion() {
  const toggleHeader = document.getElementById("meta-details-toggle");
  if (toggleHeader) {
    toggleHeader.addEventListener("click", () => {
      toggleHeader.classList.toggle("collapsed");
    });
  }
}

/**
 * Script injection mechanism triggering scraper.js
 */
function initializeScraperTrigger() {
  const btnCapture = document.getElementById("btn-capture");
  
  btnCapture.addEventListener("click", async () => {
    const originalText = btnCapture.querySelector(".btn-text").textContent;
    
    // UI Visual feedback: Capture pulse state
    btnCapture.disabled = true;
    btnCapture.querySelector(".btn-text").textContent = "Scraping page...";
    btnCapture.style.opacity = "0.85";

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab) {
        throw new Error("No active tab found in current window.");
      }

      // Check for Chrome system restriction pages
      if (tab.url.startsWith("chrome://") || tab.url.startsWith("edge://") || tab.url.startsWith("about:")) {
        throw new Error("Security Restriction: Extensions cannot inject content scripts into Chrome internal system pages.");
      }

      // Run scripting injection
      chrome.scripting.executeScript(
        {
          target: { tabId: tab.id },
          files: ["scraper.js"]
        },
        (injectionResults) => {
          btnCapture.disabled = false;
          btnCapture.querySelector(".btn-text").textContent = originalText;
          btnCapture.style.opacity = "1";

          if (chrome.runtime.lastError) {
            showError("Injection Error: " + chrome.runtime.lastError.message);
            return;
          }

          if (!injectionResults || !injectionResults[0] || !injectionResults[0].result) {
            showError("Extraction failed: Scraper failed to return page content.");
            return;
          }

          const data = injectionResults[0].result;
          if (data.success) {
            applyScrapedData(data);
          } else {
            showError("Scraping Error: " + data.error);
          }
        }
      );

    } catch (err) {
      btnCapture.disabled = false;
      btnCapture.querySelector(".btn-text").textContent = originalText;
      btnCapture.style.opacity = "1";
      showError(err.message);
    }
  });
}

/**
 * Apply scraped elements directly onto UI view bindings
 */
function applyScrapedData(data) {
  capturedContext = data;
  contextAttached = true;

  // 1. Update Scope Badge
  const scopeBadge = document.getElementById("meta-scope");
  if (data.tagName) {
    scopeBadge.textContent = `Focused: ${data.tagName}`;
    scopeBadge.className = "meta-badge scope-badge";
  } else {
    scopeBadge.textContent = "Whole Page";
    scopeBadge.className = "meta-badge scope-badge";
  }

  // 2. Fill Extracted Text Block
  const textarea = document.getElementById("context-output");
  
  let completePayload = "";
  if (data.selectedText) {
    completePayload += `[USER HIGHLIGHTED SELECTION]\n${data.selectedText}\n\n`;
  }
  completePayload += `[WEBPAGE TITLE] ${data.title}\n`;
  completePayload += `[WEBPAGE URL] ${data.url}\n\n`;
  completePayload += `[CONTENT BODY]\n${data.content}`;

  textarea.value = completePayload;

  // 3. Set Dashboard statistics
  document.getElementById("stat-words").textContent = data.stats.words;
  document.getElementById("stat-headings").textContent = data.stats.headings;
  document.getElementById("stat-lists").textContent = data.stats.lists;
  document.getElementById("stat-links").textContent = data.stats.links;

  // 4. Highlight text selection badge state
  const selectionBadge = document.getElementById("meta-selection-status");
  if (data.selectedText) {
    selectionBadge.textContent = "Active selection";
    selectionBadge.className = "meta-badge success-badge";
  } else {
    selectionBadge.textContent = "No selection";
    selectionBadge.className = "meta-badge alert-badge";
  }

  // 5. Update Expanded metadata fields
  document.getElementById("meta-url").textContent = data.url || "-";
  document.getElementById("meta-desc").textContent = data.description || "No meta description provided.";
  document.getElementById("meta-keywords").textContent = data.keywords || "None";
  
  // Expose the accordion view to let user see metadata has loaded
  document.getElementById("meta-details-toggle").classList.remove("collapsed");

  // 6. Update Chat Sandbox context indicators
  const chatBadge = document.getElementById("chat-context-badge");
  const badgeWords = document.getElementById("chat-badge-words");
  
  chatBadge.classList.add("visible");
  badgeWords.textContent = data.stats.words;

  // Add system toast in chat
  appendChatMessage("AI", `Context successfully captured! (${data.stats.words} words from "${data.title}"). You can now ask questions about this page in the sandbox!`, "system-msg");
}

/**
 * Trigger clipboard copies
 */
function initializeCopyTrigger() {
  const btnCopy = document.getElementById("btn-copy");
  const textarea = document.getElementById("context-output");

  btnCopy.addEventListener("click", () => {
    const text = textarea.value;
    if (!text || text.startsWith("No page context captured")) {
      return;
    }

    navigator.clipboard.writeText(text).then(() => {
      // Copy animation toggle
      const svgOriginal = btnCopy.innerHTML;
      btnCopy.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      `;
      btnCopy.style.borderColor = "var(--accent-green)";
      
      setTimeout(() => {
        btnCopy.innerHTML = svgOriginal;
        btnCopy.style.borderColor = "";
      }, 1500);
    });
  });
}

/**
 * Gracefully report scraping failures
 */
function showError(message) {
  const textarea = document.getElementById("context-output");
  textarea.value = `[ERROR ENCOUNTERED]\n${message}\n\nPlease ensure you are viewing a normal public webpage, then try again.`;
  
  // Clear stat counters
  document.getElementById("stat-words").textContent = "0";
  document.getElementById("stat-headings").textContent = "0";
  document.getElementById("stat-lists").textContent = "0";
  document.getElementById("stat-links").textContent = "0";
  
  document.getElementById("meta-selection-status").textContent = "No selection";
  document.getElementById("meta-selection-status").className = "meta-badge alert-badge";
  
  document.getElementById("meta-scope").textContent = "None";
  document.getElementById("meta-scope").className = "meta-badge";
  
  // Hide chat badges
  document.getElementById("chat-context-badge").classList.remove("visible");
  contextAttached = false;
}

/**
 * Mock LLM Chat Sandbox implementation
 */
function initializeChatSandbox() {
  const chatInput = document.getElementById("chat-input");
  const btnSend = document.getElementById("btn-send-chat");
  const btnRemoveBadge = document.getElementById("btn-remove-badge");
  const chatBadge = document.getElementById("chat-context-badge");

  // Detach Context Trigger
  btnRemoveBadge.addEventListener("click", () => {
    contextAttached = false;
    chatBadge.classList.remove("visible");
    appendChatMessage("AI", "Context detached. I will now answer questions using my global knowledge without active page references.", "system-msg");
  });

  // Message Send Triggers
  const sendMessage = () => {
    const text = chatInput.value.trim();
    if (!text) return;

    // Append User Message bubble
    appendChatMessage("User", text, "user-msg");
    chatInput.value = "";
    chatInput.focus();

    // Auto scroll chat list
    scrollToBottom();

    // Perform AI Response Simulation
    simulateAIResponse(text);
  };

  btnSend.addEventListener("click", sendMessage);
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
}

/**
 * Append chat bubble elements inside the playground
 */
function appendChatMessage(sender, text, cssClass) {
  const container = document.getElementById("chat-messages");
  
  const msgEl = document.createElement("div");
  msgEl.className = `message ${cssClass}`;
  
  msgEl.innerHTML = `
    <span class="msg-avatar">${sender === "AI" ? "AI" : "ME"}</span>
    <div class="msg-bubble">
      <p>${escapeHtml(text)}</p>
    </div>
  `;
  
  container.appendChild(msgEl);
  scrollToBottom();
}

/**
 * Auto-scrollbar scroll down helper
 */
function scrollToBottom() {
  const container = document.getElementById("chat-messages");
  container.scrollTop = container.scrollHeight;
}

/**
 * Helper to escape tag nodes to protect rendering
 */
function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Simulates a local contextual response to show context usage
 */
function simulateAIResponse(userPrompt) {
  const container = document.getElementById("chat-messages");
  
  // 1. Append active typing indicators
  const typingEl = document.createElement("div");
  typingEl.className = "message system-msg typing-indicator-msg";
  typingEl.innerHTML = `
    <span class="msg-avatar">AI</span>
    <div class="msg-bubble">
      <p style="color: var(--text-muted); font-style: italic;">Thinking...</p>
    </div>
  `;
  container.appendChild(typingEl);
  scrollToBottom();

  setTimeout(() => {
    // Remove indicator
    typingEl.remove();

    if (!contextAttached || !capturedContext) {
      appendChatMessage("AI", `I am responding as a general LLM model since no page context is attached.

Regarding your question: "${userPrompt}"
To make this specific to your webpage, return to the first tab, click "Capture Page Context", and enable context mode!`, "system-msg");
      return;
    }

    // Context is attached - parse locally to make the answer amazingly tailored and realistic!
    const query = userPrompt.toLowerCase();
    const content = capturedContext.content;
    const title = capturedContext.title;
    const desc = capturedContext.description;
    
    let answer = "";
    
    // Core keyword scanning for custom context matches
    if (query.includes("title") || query.includes("what is this") || query.includes("what is the page")) {
      answer = `Based on the attached page context, the page title is **"${title}"**. 
      
It is located at the URL: ${capturedContext.url}.
${desc ? `The meta description specifies: *"${desc}"*` : ""}`;
    } 
    else if (query.includes("summary") || query.includes("summarize") || query.includes("about")) {
      // Grab the first 3 paragraphs or blocks as a summary
      const paragraphs = content.split('\n\n').filter(p => p.trim().length > 30);
      const textSnippet = paragraphs.slice(0, 3).map(p => p.trim()).join('\n\n');
      
      answer = `Here is a context-driven summary of the page **"${title}"**:

${textSnippet.length > 500 ? textSnippet.substring(0, 500) + "..." : textSnippet}

*Summary generated using plain text scraping metrics: Words: ${capturedContext.stats.words}, Headings: ${capturedContext.stats.headings}.*`;
    } 
    else if (query.includes("word") || query.includes("stats") || query.includes("count")) {
      answer = `Here are the active text statistics compiled by the **Contexto** scraper:
- **Total Word Count**: ${capturedContext.stats.words}
- **Structural Headings**: ${capturedContext.stats.headings}
- **Numbered/Bullet Lists**: ${capturedContext.stats.lists}
- **Referenced Outbound Links**: ${capturedContext.stats.links}
- **Extracted Images with Descriptions**: ${capturedContext.stats.images}
      
This clean textual outline was fully loaded to the custom LLM workspace.`;
    }
    else {
      // Find semantic matches in content lines
      const blocks = content.split('\n').filter(b => b.trim().length > 20);
      const matchingBlocks = blocks.filter(b => {
        // Simple search term checking
        const words = query.split(/\s+/).filter(w => w.length > 4);
        return words.some(w => b.toLowerCase().includes(w));
      });

      if (matchingBlocks.length > 0) {
        const topMatches = matchingBlocks.slice(0, 2).map(m => `> ${m.trim()}`).join('\n\n');
        answer = `Looking through the page content for references relating to your query, I found these specific facts:

${topMatches}

I have loaded these records from the page context to help resolve your prompt. Let me know if you would like me to dive deeper into any of these segments!`;
      } else {
        // Fallback context response
        answer = `I have searched the active page context for **"${title}"**, but I didn't find any explicit matches for your terms. 

However, looking at the general page metadata:
- **Description**: ${desc || "Not specified"}
- **Keywords**: ${capturedContext.keywords || "None"}
- **Total Parsed Text**: ${capturedContext.stats.words} words.

If you have a specific question about the page content, please ask using words directly contained in the text, or highlight a specific section of text in the webpage first and capture it again!`;
      }
    }

    appendChatMessage("AI", answer, "system-msg");
  }, 1000);
}

/**
 * Interactive inspect & select area trigger injection
 */
function initializeInspectTrigger() {
  const btnInspect = document.getElementById("btn-inspect");
  
  btnInspect.addEventListener("click", async () => {
    const originalText = btnInspect.querySelector(".btn-text").textContent;
    
    // UI Visual feedback
    btnInspect.disabled = true;
    btnInspect.querySelector(".btn-text").textContent = "Selecting...";
    btnInspect.style.opacity = "0.85";

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab) {
        throw new Error("No active tab found in current window.");
      }

      if (tab.url.startsWith("chrome://") || tab.url.startsWith("edge://") || tab.url.startsWith("about:")) {
        throw new Error("Security Restriction: Extensions cannot inject content scripts into system pages.");
      }

      // Inject inspector.js on demand
      chrome.scripting.executeScript(
        {
          target: { tabId: tab.id },
          files: ["inspector.js"]
        },
        () => {
          btnInspect.disabled = false;
          btnInspect.querySelector(".btn-text").textContent = originalText;
          btnInspect.style.opacity = "1";

          if (chrome.runtime.lastError) {
            showError("Injection Error: " + chrome.runtime.lastError.message);
          }
        }
      );

    } catch (err) {
      btnInspect.disabled = false;
      btnInspect.querySelector(".btn-text").textContent = originalText;
      btnInspect.style.opacity = "1";
      showError(err.message);
    }
  });
}

/**
 * Handle incoming element selection messages from inspector.js
 */
function initializeMessageListener() {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "ELEMENT_SELECTED") {
      const data = message.data;
      if (data.success) {
        applyScrapedData(data);
      } else {
        showError("Selection Scraping Error: " + data.error);
      }
    }
  });
}
