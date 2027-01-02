# Simple Chat

Try it here - [Open the live demo](https://simplechat-live.onrender.com/)

Simple Chat is a one-to-one messaging app. Find someone by name or email, start a conversation, and pick up where you left off on your phone or desktop.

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