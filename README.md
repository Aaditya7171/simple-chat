# Simple Chat

Simple Chat is a one-to-one messaging app. Find someone by name or email, start a conversation, and pick up where you left off on your phone or desktop.

Try it here - [Open the live demo](https://simplechat-live.onrender.com/)

## Features

### Mandatory features

- Register, sign in, stay signed in after a refresh, and sign out.
- Browse **People**, search by name or email, and view profiles and online status.
- Start or resume a one-to-one chat. Recent conversations show the latest message and timestamp.
- Exchange text messages in real time with typing indicators and **Sent**, **Delivered**, and **Read** receipts.
- View saved messages on desktop or mobile. Press Enter to send or Shift+Enter to add a line break.

### Completed bonus features

- Message deletion for yourself or everyone.
- Emoji picker.
- Per-chat unread message counters.

### Additional improvements

- Infinite scrolling, message grouping, and per-chat drafts.
- Jump-to-latest button and scroll position preservation.
- Reconnection recovery and duplicate-free retries.
- Conversation access checks and rate limiting.

## Testing the live demo

1. Open the [live demo](https://simplechat-live.onrender.com/) in regular and incognito windows.
2. Create two accounts using different test email addresses.
3. Go to **People**, search for the other user, and select **Open chat**.
4. Exchange messages to test real-time delivery, read receipts, typing indicators, and unread counts.
5. Refresh either window to verify that chat history is preserved.

## Run locally

You'll need Node.js 24, npm, and either a local MongoDB instance or a MongoDB Atlas cluster.

```sh
git clone https://github.com/Aaditya7171/simple-chat.git
cd simple-chat
npm ci --prefix backend
npm ci --prefix frontend
cp backend/.env.example backend/.env
```

In `backend/.env`, keep the default `MONGODB_URI` for local MongoDB or replace it with your Atlas connection string. Set `JWT_SECRET` to the output of this command.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

From the repository root, start the backend and frontend in separate terminals.

```sh
npm run dev --prefix backend
```

```sh
npm run dev --prefix frontend
```

Open [localhost:5173](http://localhost:5173). Vite forwards API and Socket.IO requests to the backend on port 5000.

## Tests

```sh
npm test --prefix backend
```

The integration tests use a temporary MongoDB instance. The first run downloads a MongoDB binary. Tests cover sessions, chat permissions, message history, retries, presence, receipts, and rate limits.