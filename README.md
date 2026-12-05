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
| jsonwebtoken | 9.x |
| bcryptjs | 3.x |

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
| npm run create-admin -- --phone 9876543210 --name "Your Name" --age 30 | Creates an admin, or makes an existing user an admin |
| npm test | Runs the tests. The login flow tests use a separate aithon_test database and are skipped when MONGODB_URI is not set |

## Environment variables

Copy .env.example to .env. Never commit the real .env file.

| Name | Required | Default | Notes |
| --- | --- | --- | --- |
| NODE_ENV | no | development | Set to production on Render |
| PORT | no | 5000 | Render sets this automatically |
| CORS_ORIGIN | no | * | Comma separated origins, or * for all. https://hackathon.noukha.in is always allowed |
| MONGODB_URI | no | (empty) | MongoDB connection string. Secret. Empty = run without a database |
| MONGODB_DB_NAME | no | aithon | Database name inside the cluster |
| JWT_ACCESS_SECRET | for login | (empty) | Secret. Long random string. Without it /auth answers 503 |
| JWT_REFRESH_SECRET | for login | (empty) | Secret. Different long random string |
| JWT_ACCESS_EXPIRES_IN | no | 15m | Access token lifetime |
| JWT_REFRESH_EXPIRES_IN | no | 7d | Refresh token lifetime |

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

### Auth (login)

All auth routes need the database. They answer 503 if MongoDB or the JWT secrets are missing.
Successful register and login return:

```json
{
  "status": "ok",
  "data": {
    "user": { "id": "...", "name": "Asha", "phone": "+919876543210", "age": 25, "role": "user", "createdAt": "..." },
    "access_token": "...",
    "refresh_token": "..."
  }
}
```

| Method and path | Body | Notes |
| --- | --- | --- |
| POST /auth/otp/request | phone | 200. Step 1 of login and sign up ("OTP sent") |
| POST /auth/register | name, phone, age, otp | 201. 401 wrong OTP. 409 if the phone number already has an account |
| POST /auth/login | phone, otp | 200. 401 wrong OTP. 404 if the number has no account (sign up first) |
| POST /auth/refresh | refresh_token | 200 with a new access_token and refresh_token |
| POST /auth/logout | (none) | Needs the access token. Cancels all refresh tokens of the user |
| GET /auth/me | (none) | Needs the access token. Returns the user |

Sign up rules:

- phone: Indian mobile number, 10 digits starting with 6, 7, 8 or 9. These all mean the same number: 9876543210, +919876543210, 919876543210, 09876543210, "+91 98765 43210". It is always saved and returned as +919876543210, and login accepts any of these forms. The demo number 1234567890 is also accepted.
- age: whole number from 13 to 120 (25 or "25").
- name: 1 to 100 characters.
- otp: **simulated**. There is no SMS provider yet, so the OTP is always **1234** for every number (env OTP_DEV_CODE; set it to an empty value to turn OTP login off, then the auth routes answer 503). Fine for the demo with synthetic data; anyone who knows a number can log in as that user.

Demo login (after npm run seed:demo): phone **1234567890**, OTP **1234**. It has the patient Raghavan S and an empty care session.

Example:

```json
POST /auth/otp/request
{ "phone": "9876543210" }

POST /auth/register
{ "name": "Asha", "phone": "9876543210", "age": 25, "otp": "1234" }

POST /auth/login
{ "phone": "9876543210", "otp": "1234" }
```

Send the access token as a header: Authorization: Bearer ACCESS_TOKEN.
When it expires (15 minutes) the API answers 401; call /auth/refresh to get a new pair.

### Admin

Needs an access token of a user whose role is "admin" (401 without a token, 403 for normal users).
New sign ups are always role "user". Make an admin with npm run create-admin.

| Method and path | Notes |
| --- | --- |
| GET /admin/users | Newest 100 users and the total count |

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
