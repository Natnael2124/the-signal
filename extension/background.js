// background.js
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "FETCH_SPEC") {
    (async () => {
      try {
        const response = await fetch("http://localhost:8000/summarize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ raw_text: request.rawText }),
        });
        
        const rawText = await response.text();
        console.log("Raw backend response:", rawText);
        
        if (!response.ok) {
          throw new Error(`Server ${response.status}: ${rawText}`);
        }
        
        const data = JSON.parse(rawText);
        sendResponse({ success: true, data });
      } catch (err) {
        console.error("Fetch error:", err);
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true; // Keep message channel open for async response
  }
});
