# Real-Time Messaging Platform

A full-stack, real-time private messaging and web chat application built on the **MERN** stack (MongoDB, Express.js, Node.js) paired with **Socket.IO** for bidirectional real-time communication and **Vanilla JavaScript/CSS3** on the client side.

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Project Directory Structure](#project-directory-structure)
- [Technology Stack](#technology-stack)
- [Database Models & Schemas](#database-models--schemas)
- [API Reference](#api-reference)
- [Real-Time Socket.IO Events](#real-time-socketio-events)
- [Frontend Workflow & UI Structure](#frontend-workflow--ui-structure)
- [Project Analysis & Technical Insights](#project-analysis--technical-insights)
- [Prerequisites & Installation](#prerequisites--installation)
- [Configuration (.env)](#configuration-env)
- [Running the Application](#running-the-application)
- [Testing & Verification Guide](#testing--verification-guide)
- [Future Enhancements & Roadmap](#future-enhancements--roadmap)

---

## Overview

The **Real-Time Messaging Platform** provides an interactive web chat environment where users can register an account, log in with secure credentials, discover other registered users, and exchange real-time private messages. Chat conversations are persistently stored in MongoDB, ensuring that message history is preserved across user sessions, page reloads, and server restarts.

The project incorporates real-time presence detection (online/offline tracking), instant message dispatch via WebSockets, and a clean single-page interface with dedicated authentication and chat views.

---

## Key Features

- **User Authentication**: Secure user registration and login using JSON Web Tokens (JWT) and Bcrypt password hashing (10 salt rounds).
- **Persistent Message Storage**: All private messages are saved in MongoDB with timestamps, sender, and receiver metadata.
- **Instant Bidirectional Messaging**: Real-time communication powered by Socket.IO without requiring page refreshes or polling.
- **User Presence & Online Status**: Dynamically tracks and broadcasts active user connections across connected clients.
- **Chat History Retrieval**: Loads previous conversation history between any two users directly from MongoDB.
- **Responsive Layout**: Designed for desktop and mobile viewports with flexible message containers and collapsible sidebars.
- **Extensible Client Stack**: Includes support for emoji picking (`emoji-picker-element`) and facial recognition/analysis hooks (`face-api.js`).

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Client Browser                          │
│   (HTML5 / CSS3 / Vanilla JS / Socket.IO Client / CDN Libs) │
└──────────────┬───────────────────────────────▲──────────────┘
               │                               │
    REST HTTP  │                               │ WebSocket
    (Auth &    │                               │ (Events &
    History)   ▼                               ▼ Messages)
┌─────────────────────────────────────────────────────────────┐
│                      Node.js / Express                      │
│                  (server.js / Socket.IO)                    │
│  - JWT Verification Middleware                              │
│  - Password Hashing (Bcrypt)                                │
│  - Online User Registry (In-Memory Map)                     │
│  - Static Asset Serving (public/)                           │
└──────────────────────────────┬──────────────────────────────┘
                               │
                       Mongoose ODM
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                       MongoDB                               │
│  - 'users' Collection (Credentials & Identifiers)           │
│  - 'messages' Collection (Chat History & Timestamps)        │
└─────────────────────────────────────────────────────────────┘
```

---

## Project Directory Structure

```
real-time-messaging-platform/
│
├── .env                       # Environment configuration (Port, Mongo URI, Secret Key)
├── package.json               # Project manifest, dependencies, and scripts
├── package-lock.json          # Dependency lockfile
├── server.js                  # Primary CommonJS application server and Socket.IO handler
├── index.js                   # Alternate ES-module application server implementation
├── start.bat                  # Windows batch launcher script
├── README.md                  # Comprehensive project documentation
│
├── middleware/
│   └── auth.js                # Express middleware for JWT validation in HTTP headers
│
├── models/
│   ├── User.js                # Mongoose schema definition for user accounts
│   └── Message.js             # Mongoose schema definition for conversation messages
│
├── routes/
│   └── auth.js                # Express routing module for authentication endpoints
│
└── public/                    # Static client-side application bundle
    ├── index.html             # Single Page Application markup (Auth & Chat views)
    ├── app.js                 # Client-side application logic, Socket.IO client, DOM events
    └── style.css              # Custom styling, color themes, and media queries
```

---

## Technology Stack

### Backend
- **Node.js**: Asynchronous event-driven runtime environment.
- **Express.js (v4.21.2)**: Minimal and flexible web framework providing REST APIs and static file serving.
- **Socket.IO (v4.8.1)**: Low-latency, full-duplex WebSocket communication library.
- **MongoDB & Mongoose (v7.8.7)**: NoSQL document database and Object Data Modeling (ODM) layer.
- **JSON Web Tokens (`jsonwebtoken` v8.5.1)**: Stateless token-based authentication mechanism.
- **Bcrypt.js (v2.4.3)**: Adaptive one-way password hashing function.
- **CORS (v2.8.5)**: Cross-Origin Resource Sharing middleware.
- **Dotenv (v16.6.1)**: Loads environment variables from `.env`.

### Frontend
- **HTML5 & CSS3**: Native markup and custom CSS grid/flexbox styles.
- **Vanilla JavaScript (ES6+)**: Event listeners, Fetch API, DOM manipulation, and `localStorage` session handling.
- **Socket.IO Client (v4.7.2 CDN)**: Real-time browser socket connection.
- **Emoji Picker Element (v1 CDN)**: Web-component emoji picker integration.
- **Face-API.js (CDN)**: Facial recognition API hooks for biometric extensions.

---

## Database Models & Schemas

The application defines two central Mongoose schemas:

### 1. User Schema (`User.js`)
Stores authenticated user records.

| Field | Type | Attributes | Description |
|---|---|---|---|
| `username` | String | `unique: true`, `required` | Unique login and display handle |
| `password` | String | `required` | Bcrypt salted and hashed password string |

### 2. Message Schema (`Message.js`)
Stores every bidirectional message transaction.

| Field | Type | Attributes | Description |
|---|---|---|---|
| `chatId` | String | Optional / Derived | Unique composite chat identifier (e.g., `user1-user2`) |
| `sender` | String | `required` | Username of the message sender |
| `receiver` | String | `required` / Nullable | Username of the intended recipient |
| `content` | String | `required` | Text body of the message |
| `timestamp` | Date | `default: Date.now` | UTC creation timestamp |

---

## API Reference

All REST endpoints operate on JSON payloads and use the standard HTTP response codes.

### 1. User Registration
Creates a new account and hashes the password before persistence.

- **Endpoint**: `POST /api/register`
- **Headers**: `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "username": "alice",
    "password": "secretpassword123"
  }
  ```
- **Responses**:
  - `200 OK`: `{"message": "Registration successful"}`
  - `400 Bad Request`: `{"message": "Username already exists"}`

---

### 2. User Login
Authenticates credentials and returns a signed JSON Web Token.

- **Endpoint**: `POST /api/login`
- **Headers**: `Content-Type: application/json`
- **Request Body**:
  ```json
  {
    "username": "alice",
    "password": "secretpassword123"
  }
  ```
- **Responses**:
  - `200 OK`:
    ```json
    {
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    }
    ```
  - `400 Bad Request`: `{"message": "User not found"}` or `{"message": "Invalid password"}`

---

### 3. List Registered Users
Retrieves an array of all registered usernames.

- **Endpoint**: `GET /api/users`
- **Headers**: Optional `Authorization: Bearer <token>`
- **Response**:
  - `200 OK`:
    ```json
    ["alice", "bob", "charlie"]
    ```

---

### 4. Fetch Message History
Retrieves all historical messages exchanged between two specific users in chronological order.

- **Endpoint**: `GET /api/messages/:user1/:user2`
- **Parameters**:
  - `user1`: First participant username
  - `user2`: Second participant username
- **Response**:
  - `200 OK`:
    ```json
    [
      {
        "_id": "6724a8bf1e345b128c001a02",
        "sender": "alice",
        "receiver": "bob",
        "content": "Hello Bob!",
        "timestamp": "2026-11-13T06:15:30.120Z"
      },
      {
        "_id": "6724a8cb1e345b128c001a03",
        "sender": "bob",
        "receiver": "alice",
        "content": "Hey Alice! How are you?",
        "timestamp": "2026-11-13T06:16:02.450Z"
      }
    ]
    ```

---

## Real-Time Socket.IO Events

The Socket.IO connection is initialized upon user authentication and maintained throughout the active session.

```
Client                                                  Server
  │                                                       │
  ├─── Connect with handshake auth token ────────────────►│ (Verifies JWT)
  │◄── Emit 'onlineUsers' [username list] ────────────────┤ (Tracks online status)
  │                                                       │
  ├─── Emit 'privateMessage' { to: 'bob', content: '...' }►│
  │                                                       ├── Saves to MongoDB
  │◄── Emit 'privateMessage' (echo to sender) ─────────────┤
  │                                                       ├── Forwards to 'bob' socket
  │                                                       │
  ├─── Disconnect (on logout / tab close) ───────────────►│ (Removes from map &
  │◄── Broadcast updated 'onlineUsers' ───────────────────┤  broadcasts presence)
```

### Event Specifications

#### 1. Client Handshake
- Passes JWT token in the connection parameters:
  ```javascript
  const socket = io('http://localhost:3000', {
    auth: { token: localStorage.getItem('token') }
  });
  ```
- The server validates the token against `process.env.JWT_SECRET`. Unauthorized connections are immediately disconnected.

#### 2. `onlineUsers` (Server -> Client)
- **Payload**: Array of currently active usernames.
- **Trigger**: Emitted whenever a user connects or disconnects.

#### 3. `privateMessage` (Client -> Server)
- **Payload**:
  ```json
  {
    "to": "bob",
    "content": "Meeting starts in 5 minutes."
  }
  ```
- **Server Action**: Creates and saves a new document in the `Message` collection, emits the message to the sender, and routes it to the recipient's socket if online.

#### 4. `privateMessage` (Server -> Client)
- **Payload**: Full message document from MongoDB including `_id`, `sender`, `receiver`, `content`, and `timestamp`.
- **Client Action**: Appends message to the active chat stream if the sender matches the active chat partner.

---

## Frontend Workflow & UI Structure

The client application is built as a single-page interface within `public/index.html` controlled by `public/app.js`:

1. **Authentication State**:
   - Displays Login and Register containers toggleable via links.
   - Saves JWT in browser `localStorage`.
   - On page load, checks for existing token to resume session.

2. **Sidebar (Navigation & User List)**:
   - Displays all registered users discovered from `/api/users`.
   - Highlights users currently reported online by Socket.IO.
   - Includes a **Logout** button to clear session token and close socket connections.

3. **Main Chat Canvas**:
   - Header shows the currently active chat recipient.
   - Message container renders messages with directional styling:
     - **Sent messages**: Positioned to the right (`.message.sent`) with timestamp and sender tag.
     - **Received messages**: Positioned to the left (`.message.received`).
   - Auto-scrolls to the newest message on receipt.
   - Bottom input bar allows submitting via the **Send** button or pressing **Enter**.

---

## Project Analysis & Technical Insights

An inspection of the existing codebase reveals key design patterns and opportunities for optimization:

### 1. Dual Server Files (`server.js` vs `index.js`)
- `package.json` specifies `"main": "server.js"` and scripts execute `node server.js`.
- `server.js` uses standard **CommonJS** (`require` / `module.exports`), whereas `index.js` was written with **ES Modules** (`import` / `export`).
- *Recommendation*: Keep `server.js` as the canonical entry point, or set `"type": "module"` in `package.json` if standardizing entirely on ES Modules.

### 2. Model Modularization
- `models/User.js` and `models/Message.js` are present in the `models/` directory, while `server.js` historically defined schemas inline.
- *Recommendation*: Re-export models from `models/` using CommonJS to maintain modularity across routes.

### 3. Unified Chat Route
- Currently, conversation history uses `/api/messages/:user1/:user2`. For standardized REST security, fetching messages via `/api/messages/:userId` using the authenticated `req.user.username` ensures that users cannot inspect conversations they are not part of.

### 4. Message Delivery to Offline Users
- Because messages are saved directly to MongoDB before socket emission, offline users will reliably receive all past messages as soon as they open the chat upon logging back in.

---

## Prerequisites & Installation

### Prerequisites
- **Node.js**: Version 16.x or higher installed ([nodejs.org](https://nodejs.org/)).
- **MongoDB**: Community Server installed and running locally on port `27017` ([mongodb.com](https://www.mongodb.com/try/download/community)).

### Installation Steps

1. **Clone or Open the Repository**:
   ```bash
   cd "E:\My collage project\real-time-messaging-platform"
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

---

## Configuration (.env)

Ensure a `.env` file exists in the root directory with the following variables:

```ini
MONGO_URI=mongodb://127.0.0.1:27017/realtime-chat
JWT_SECRET=yourSecretKey
PORT=3000
```

- `MONGO_URI`: Connection string to your local or cloud MongoDB database.
- `JWT_SECRET`: Secret key used for cryptographic signing of JSON Web Tokens.
- `PORT`: Network port for Express server and Socket.IO (default: 3000).

---

## Running the Application

### Option 1: Standard Node Script
```bash
npm start
```
Runs `node server.js` on `http://localhost:3000`.

### Option 2: Development Mode (Auto-reload)
```bash
npm run dev
```
Utilizes `nodemon` to watch server files for changes and restart automatically.

### Option 3: Windows Batch Script
Double-click `start.bat` in the project root, or execute:
```cmd
start.bat
```
This batch script navigates to the project directory, starts the server in a command window, and opens `http://localhost:3000` in your default web browser.

---

## Testing & Verification Guide

Follow this step-by-step checklist to test the complete end-to-end messaging flow:

1. **Start MongoDB & Server**:
   - Ensure MongoDB is running locally (`net start MongoDB` or running `mongod`).
   - Run `npm start`. Confirm output:
     ```
     MongoDB connected
     Server running on port 3000
     ```

2. **Register First User (User A)**:
   - Open browser at `http://localhost:3000`.
   - Click "Register", enter username `Alice` and password `password123`, submit.
   - Log in as `Alice`.

3. **Register Second User (User B)**:
   - Open an incognito browser window at `http://localhost:3000`.
   - Register as `Bob` with password `password123`.
   - Log in as `Bob`.

4. **Verify Presence & User Discovery**:
   - Under `Alice`'s window, verify that `Bob` appears in the users list.
   - Under `Bob`'s window, verify that `Alice` appears in the users list.

5. **Send Real-Time Message**:
   - In `Alice`'s window, click on `Bob`.
   - Type `"Hello Bob, this is a real-time test!"` and hit **Enter** or click **Send**.
   - Verify that the message appears immediately on the right side of `Alice`'s screen.
   - In `Bob`'s window, select `Alice`. Verify that the message is received and rendered in real time.

6. **Offline Persistence Test**:
   - Close `Bob`'s incognito window.
   - In `Alice`'s window, send: `"Are you offline? Read this when you return."`
   - Restart the Node.js server to test persistence.
   - Re-open `http://localhost:3000`, log in as `Bob`, and open `Alice`'s chat.
   - **Result**: All previously sent messages from `Alice` load from MongoDB in chronological order.

---

## Future Enhancements & Roadmap

- **WhatsApp Web Modern UI**: Modern dark/light green theme, chat wallpaper doodles, and avatar initials.
- **Group Chats & Channels**: Creation of public rooms and multi-user chat groups.
- **Media Attachments**: Support for image, audio recording, and document file sharing.
- **Read Receipts & Delivery Indicators**: Real-time single-check (sent), double-check (delivered), and blue double-check (read) indicators.
- **Typing Indicator**: Real-time `"User is typing..."` notifications via Socket.IO events.
- **Biometric Security Integration**: Leverage the pre-loaded `face-api.js` library for facial authentication or emotion-based chat reactions.

---

## License

This project is open-source under the ISC License.
