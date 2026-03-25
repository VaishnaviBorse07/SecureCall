# SecureCall AI — AI-Based Fake Call Detection

SecureCall AI is a real-time call fraud detection system that protects users by verifying incoming caller identity using AI voice profiles (voiceprints) and analyzing behavioral risk signals.

## 🚀 Features (v2)

- **AI Voice Verification:** Enroll voice profiles for your trusted contacts. Incoming calls are compared against these voiceprints using a 192-dimensional AI speaker embedding.
- **Behavioral Risk Scoring:** Analyzes call frequency, time of day, and unknown numbers to flag suspicious activity.
- **Real-Time Analysis:** Connects via WebSocket to analyze live call audio in real-time.
- **Smart Alerting:** Classifies calls as `Safe`, `Warning`, or `Danger` with clear, actionable recommendations.

---

## 📁 Project Structure

```
project/
├── backend/
│   ├── main.py              ← FastAPI app + all endpoints (REST & WebSockets)
│   ├── database.py          ← SQLite setup (auto-creates tables)
│   ├── models.py            ← Pydantic request/response schemas
│   ├── feature_extractor.py ← Audio features & generic voice embedding
│   ├── risk_scorer.py       ← Behavioural analysis + score fusion
│   └── voice_matcher.py     ← Cosine similarity voice matching
├── frontend-react/
│   ├── src/                 ← React application source
│   ├── public/              ← Static assets
│   ├── index.html           ← Single-page app shell
│   └── package.json         ← Frontend dependencies
└── README.md
```

---

## 🚀 Step-by-Step Setup

### 1. Prerequisites
- Python 3.9+ installed
- Node.js v18+ installed

### 2. Start the Backend

Open a terminal and run the following:

```bash
cd backend
pip install -r ../requirements.txt
uvicorn main:app --reload
```

You should see the FastAPI server start at `http://127.0.0.1:8000`.

### 3. Start the Frontend

Open a new terminal and run:

```bash
cd frontend-react
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## 🧪 Testing the System

1. **Create an Account:** Go to `http://localhost:5173/signup`
2. **Add a Contact:** Go to the "Contacts" page, add a trusted contact (e.g., Mom).
3. **Enroll Voice:** Click "Enroll Voice Profile" on their card and upload a short audio clip (WAV/MP3) of them speaking.
4. **Analyze Call (Match):** Go to "Analyze Call", select "Upload Audio File", enter that contact's phone number, and upload another audio clip of the *same* person. Result should be "Safe".
5. **Analyze Call (Fraud):** Upload a clip of a *different* person using the same phone number. Result should be "Danger" (Voice Mismatch).

---

## 🔌 API Reference

Base URL: `http://127.0.0.1:8000`  
Docs: `http://127.0.0.1:8000/docs`

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/signup` | Create account |
| POST | `/login` | Authenticate |
| POST | `/add-contact` | Add trusted contact |
| GET | `/contacts?user_id=N` | List contacts |
| POST | `/enroll-voice` | Enroll a voiceprint for a contact |
| POST | `/upload-audio` | Analyse audio file |
| GET | `/call-history?user_id=N` | Get call logs |
| WS | `/analyze-stream` | Real-time streaming |
