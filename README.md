# Aithon Backend

Backend REST API for Aithon, built with Node.js and Express.

## Tech stack

| Item | Version |
| --- | --- |
| Node.js | >= 20 (built on v24) |
| Express | 5.x |
| cors | 2.x |
| dotenv | 18.x |
| mongoose | 9.x |

Module system: CommonJS.

## Project structure

```
aithon-backend/
├── src/
│   ├── server.js                    # starts the HTTP listener
│   ├── app.js                       # express app, middleware, routes
│   ├── config/
│   │   └── env.js                   # reads and defaults env vars
│   ├── routes/
│   │   ├── index.js                 # mounts all feature routes
│   │   └── health.routes.js
│   ├── controllers/
│   │   └── health.controller.js
│   └── middleware/
│       ├── notFound.js              # turns unmatched routes into 404
│       └── errorHandler.js          # single place that formats errors
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Run locally

```bash
git clone https://github.com/noukha-technologies/aithon-backend.git
cd aithon-backend
npm install
cp .env.example .env
npm run dev
```

The server starts on http://localhost:5000

| Script | What it does |
| --- | --- |
| npm start | Runs the server once (used by Render) |
| npm run dev | Runs with Node's built-in --watch, restarts on file save |

## Environment variables

Copy .env.example to .env. Never commit the real .env file.

| Name | Required | Default | Notes |
| --- | --- | --- | --- |
| NODE_ENV | no | development | Set to production on Render |
| PORT | no | 5000 | Render sets this automatically |
| CORS_ORIGIN | no | * | Comma separated origins, or * for all. https://hackathon.noukha.in is always allowed |
| MONGODB_URI | no | (empty) | MongoDB connection string. Secret. Empty = run without a database |
| MONGODB_DB_NAME | no | aithon | Database name inside the cluster |

## API

### Health check

```
GET /health
```

Response 200:

```json
{
  "status": "ok",
  "message": "Aithon Backend is running",
  "database": "connected"
}
```

database is one of: connected, connecting, disconnected, not_configured.

### Demo ping

Used by the admin panel to check it can reach the backend.

```
GET /demo/ping
```

Response 200:

```json
{
  "status": "ok",
  "message": "Hello from Aithon Backend",
  "serverTime": "2026-12-04T10:00:00.000Z",
  "uptimeSeconds": 42
}
```

### Root

```
GET /
```

Response 200:

```json
{
  "name": "aithon-backend",
  "status": "ok",
  "docs": "/health"
}
```

### Error format

Any unmatched route or thrown error returns:

```json
{
  "status": "error",
  "message": "Route not found: GET /nope"
}
```

Stack traces are included only when NODE_ENV is not production.

## Adding a new endpoint

1. Add a controller in src/controllers/
2. Add a router in src/routes/
3. Mount it in src/routes/index.js

## Deployment

Hosted on Render (free plan).

| Setting | Value |
| --- | --- |
| Runtime | Node |
| Branch | develop |
| Build command | npm install |
| Start command | npm start |

Public URL: _to be filled after the first deploy_

Note on the Render free plan: the service sleeps after about 15 minutes with no
traffic. The next request wakes it, which can take roughly 30 to 60 seconds.
After that it responds normally.

## Connecting a frontend or mobile app

Point the client at the public base URL and call the endpoints under it.

```js
const BASE_URL = 'https://<your-service>.onrender.com';

const res = await fetch(`${BASE_URL}/health`);
const data = await res.json();
```

If the browser blocks the call with a CORS error, set CORS_ORIGIN on Render to
your frontend origin, for example https://myapp.vercel.app, and redeploy.
