# Deployment

This repo has two deployment targets:

- Vercel deploys the Vite client only.
- Railway deploys the Express, Prisma, and Socket.IO server.

Do not deploy `server/` as a Vercel project. The backend starts a long-running
HTTP server with Socket.IO in `server/src/index.ts`, which is a Railway/Docker
process. Vercel serverless functions do not run that process model.

## Vercel Client

Use the repo root as the Vercel project root.

Required Vercel settings:

- Install command: `pnpm install --frozen-lockfile`
- Build command: `pnpm --filter client build`
- Output directory: `dist`

Required Vercel environment variables:

```sh
VITE_SOCKET_URL=https://your-railway-api.example.com
```

The root `vercel.json` is configured for this client-only deployment. The client
build mirrors `client/dist` to root `dist` so Vercel can publish the app from the
repo root. HTTP API calls go through the Vercel `/api/*` rewrite to Railway, so
`VITE_API_URL` can be left unset. If you do set it in Vercel, use `/api`, not the
Railway URL. Keep `VITE_SOCKET_URL` pointed at Railway because Socket.IO needs
the long-running server directly.

## Railway Server

Deploy the server from the repo root with the existing `railway.json`.

Required Railway environment variables:

```sh
DATABASE_URL=postgresql://...
JWT_ACCESS_SECRET=<strong-random-secret>
JWT_REFRESH_SECRET=<strong-random-secret>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
BCRYPT_SALT_ROUNDS=12
NODE_ENV=production
CLIENT_URL=https://your-vercel-app.example.com
CORS_ALLOWED_ORIGINS=https://your-vercel-app.example.com
```

Optional Railway environment variables:

```sh
REFRESH_TOKEN_COOKIE_PATH=/
```

In production the server defaults the refresh cookie path to `/`, which lets
browser refresh requests work through Vercel `/api/auth/refresh`.

The Railway start command is `pnpm run start:deploy`, which runs Prisma
migrations before starting the server. Railway checks `/ready`, so the service
will not become healthy until the database has the auth tables needed by login
and registration.

## Login And Registration Checklist

If login or registration fails after deployment:

1. Open the Railway API `/ready` endpoint. It must return `{ "status": "ready" }`.
2. If `/ready` returns missing schema, redeploy Railway so `prisma migrate deploy`
   runs against the production `DATABASE_URL`.
3. Confirm Vercel `/api/ready` reaches the Railway API through the rewrite.
4. Confirm Vercel `VITE_API_URL` is unset or `/api`, and `VITE_SOCKET_URL`
   points to the Railway API.
5. Confirm Railway `CLIENT_URL` and `CORS_ALLOWED_ORIGINS` exactly match the
   Vercel frontend origin.
6. Redeploy Vercel after changing any `VITE_*` variables because they are baked
   into the client at build time.
