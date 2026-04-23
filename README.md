# ⚡ The Signal

An AI-powered 'Signal Filter' for Competitive Programming that strips away distracting 'flavor text' (Alice and Bob stories, lore) and extracts formal, mathematical, and technical specifications directly in your browser.

## 🌟 Overview

Competitive programming problems are often padded with heavy narrative descriptions. **The Signal** acts as a technical translator, using AI to distill massive problem statements from platforms like LeetCode and Codeforces into a pristine "First Principles" breakdown. 

By pushing a single button, you receive:
- **The Goal**: A succinct, 2-sentence objective.
- **Mental Model**: The core abstraction (e.g., "Optimization on a Grid").
- **Constraints & Requirements**: A formal list of the logical rules the system must satisfy.
- **Strict I/O Specs**: Mathematical bounds and data structures.

## ✨ Key Features

- **Background Service Worker Architecture**: Securely handles cross-origin API requests to the local backend while completely bypassing restrictive site Content Security Policies (CSPs).
- **Regex-Based JSON Extraction**: Robust parsing logic ensures the frontend receives pure JSON, safely stripping out conversational AI fluff and formatting.
- **First-Principles Translation**: Specially engineered to avoid solving the problem (no hints or algorithmic spoilers), focusing purely on formalizing the problem's mathematical state.

## 🛠 Tech Stack

- **Backend**: Python, FastAPI
- **AI Engine**: Google Gemini API
- **Frontend**: JavaScript, Vanilla CSS, Chrome Extension API (Manifest V3)

## 🚀 Installation & Setup

### 1. Backend Setup (FastAPI)
1. Ensure you have Python installed.
2. Clone this repository and navigate to the `backend` directory:
   ```bash
   cd the-signal/backend
   ```
3. Install the required dependencies:
   ```bash
   pip install fastapi uvicorn python-dotenv google-genai
   ```
4. Configure the environment variables:
   ```bash
   cp .env.example .env
   ```
   Open the new `.env` file and replace `your_key_here` with your actual Google Gemini API key.
5. Start the server:
   ```bash
   python -m uvicorn main:api_app --reload
   ```

### 2. Frontend Setup (Chrome Extension)
1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** via the toggle in the top right corner.
3. Click the **Load unpacked** button in the top left.
4. Select the `the-signal/extension` folder from this repository.
5. You should now see "The Signal" added to your browser!

## 🎮 Usage

1. Ensure the Python FastAPI server is running on `localhost:8000`.
2. Open a problem on LeetCode or Codeforces.
3. Click the **De-Fluff** button injected into the page.
4. Instantly view a clean, distraction-free technical spec rendered in the sidebar!
