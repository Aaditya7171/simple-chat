# Simple Chat

[Open the live demo](https://simplechat-live.onrender.com/)

Simple Chat is a one-to-one messaging app. Find someone by name or email, start a conversation, and pick up where you left off on your phone or desktop.

## Try it with a friend

Create two accounts in separate browser profiles, or use a regular window and a private one. Registered users can see each other's names and email addresses, so use test details for the demo.

1. Sign out of the second account. From the first account, open **People**, find the other person, and send a message. It should show **Sent**.
2. Sign back in to the second account and stay on the chat list. The message should change to **Delivered**.
3. Open the conversation and bring the message into view. The sender should see **Read**.

Each chat shows how many incoming messages you haven't read. The count drops as messages come into view. You can also see when someone is online or typing, pick an emoji beside the message box, and load older messages without losing your place.

If a send stays **Unconfirmed**, choose **Retry**. The app reuses the message ID to prevent duplicates.

## Run locally

You'll need Node.js 24, npm, and either a local MongoDB instance or a MongoDB Atlas cluster.

```sh
git clone https://github.com/Aaditya7171/simple-chat.git
cd simple-chat
cd backend
npm i
cp .env.example .env
```

In `backend/.env`, keep the default `MONGODB_URI` for local MongoDB or replace it with your Atlas connection string. Set `JWT_SECRET` to the output of this command.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Start the backend in the same terminal.

```sh
npm run dev
```

Open a second terminal in the `simple-chat` folder and start the frontend.

```sh
cd frontend
npm i
npm run dev
```

Open [localhost:5173](http://localhost:5173). Vite forwards API and Socket.IO requests to the backend on port 5000.

## Tests

Run the tests from the `backend` folder.

```sh
npm test
```

The integration tests use a temporary MongoDB instance. The first run downloads a MongoDB binary. Tests cover sessions, chat permissions, message history, retries, presence, receipts, and rate limits.

## How it works

React and Tailwind CSS power the interface. Express handles accounts, user search, and chat history. Socket.IO carries live messages, typing indicators, presence, and receipts. MongoDB stores users, conversations, and messages through Mongoose.

On Render, one Node.js service serves the Vite build from `frontend/dist` and handles both API and socket traffic. Presence is tracked in memory.

## What's next

Refine the chat interface and let senders delete their own messages.
