// Ensure the side panel opens when the user clicks the extension toolbar icon
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error("Error setting sidepanel behavior:", error));

// Optional: Log service worker initialization
console.log("Contexto Service Worker loaded successfully.");
