// background.js
const BACKEND_URL = "http://localhost:8000/summarize";

function getBackendError(response, rawText) {
  try {
    const payload = JSON.parse(rawText);
    if (typeof payload.detail === "string") return payload.detail;
  } catch (_) {
    // A non-JSON response is still useful as a concise fallback below.
  }

  return `Backend returned HTTP ${response.status}${rawText ? `: ${rawText.slice(0, 300)}` : ""}`;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "FETCH_SPEC") {
    (async () => {
      try {
        const response = await fetch(BACKEND_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ raw_text: request.rawText }),
        });
        
        const rawText = await response.text();
        console.log("[The Signal] Backend response length:", rawText.length);
        
        if (!response.ok) {
          throw new Error(getBackendError(response, rawText));
        }
        
        const data = JSON.parse(rawText);
        sendResponse({ success: true, data });
      } catch (err) {
        console.error("Fetch error:", err);
        const isConnectionError = err instanceof TypeError && /failed to fetch/i.test(err.message);
        sendResponse({
          success: false,
          error: isConnectionError
            ? "Cannot reach the local backend at http://localhost:8000. Start it from the backend folder, then retry."
            : err.message,
        });
      }
    })();
    return true; // Keep message channel open for async response
  }

});
