# 🛵 SplitGo — Share the Ride, Split the Fare

> **Smart AI-Powered Peer-to-Peer Bike Pooling & Carpooling Platform for Daily Commuters**

SplitGo is a real-time urban ride-pooling platform designed to reduce daily commuting costs, traffic congestion, and carbon emissions. By connecting verified commuters traveling along identical routes, SplitGo enables seamless fuel-cost sharing, instant live tracking, and safe peer-to-peer rides.

---

## ✨ Key Features

- ⚡ **1-Tap AI Co-Rider Matching**: Instant route overlap matching for Bike Pool 🛵 and Car Pool 🚗.
- 🛡️ **Trust & Safety Engine**: Verified Aadhaar/Govt ID badges, Women-Only Commute Match (`👩‍🦰`), and rider safety scores.
- 💬 **Real-Time Live Chat & GPS Tracking**: Zero-latency cross-window messaging powered by Socket.io and HTML5 `BroadcastChannel`.
- 🚨 **1-Tap WhatsApp Emergency SOS**: Instantly broadcast live GPS coordinates and route details to emergency contacts.
- 💰 **Automated Split Fare Calculator**: Dynamic fuel-cost sharing (50% fare savings) integrated with Razorpay Wallet.
- 📱 **Progressive Web App (PWA)**: Installable 1-tap app experience for Android, iOS, and Desktop.

---

## 🛠️ Tech Stack

### **Frontend**
- **Framework**: React 18 (Vite)
- **Styling**: Tailwind CSS, Lucide Icons
- **Mapping**: Leaflet, React-Leaflet, OpenStreetMap
- **Real-Time Sync**: Socket.io Client, HTML5 BroadcastChannel
- **HTTP Client**: Axios

### **Backend**
- **Runtime**: Node.js, Express.js
- **Database**: MongoDB Atlas / Local MongoDB (Mongoose ODM)
- **Real-Time WebSockets**: Socket.io
- **Authentication**: JWT (JSON Web Tokens), Bcryptjs
- **SMS & Gateway**: Twilio / Fast2SMS, Nodemailer

---

## 🚀 Quick Start Guide

### Prerequisites
- Node.js (v18+)
- npm or yarn
- MongoDB (Local or MongoDB Atlas Cluster)

### 1. Clone the Repository
```bash
git clone https://github.com/ankitchandrawanshii/splitgo.git
cd splitgo
```

### 2. Backend Setup
```bash
cd backend
npm install
```

Create a `.env` file in the `backend/` directory:
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/splitgo
JWT_SECRET=splitgo_super_secret_jwt_key_2026_safe_fallback
JWT_EXPIRES_IN=7d

# Optional SMS Gateway Keys
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_PHONE_NUMBER=your_twilio_phone_number
```

Start the backend server:
```bash
npm start
```

### 3. Frontend Setup
In a new terminal window:
```bash
cd frontend
npm install
npm run dev
```

Open your browser at `http://localhost:5173` to launch SplitGo!

---

## 🌐 Live Deployment Guide (Render / Vercel)

### **Render Static Site (Frontend)**
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `dist`
- **Rewrite Rule**: `/*` $\rightarrow$ `/index.html` (Action: `Rewrite`)

### **Render Web Service (Backend)**
- **Build Command**: `npm install`
- **Start Command**: `node server.js`

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.
