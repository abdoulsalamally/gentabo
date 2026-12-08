# Gentabo frontend

This repository contains the Vite/React frontend only.

## Deploy to Vercel

Set the project root to the repository root and use:

- Framework preset: Vite
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_URL=https://<your-dokploy-api-domain>`

The API must allow the Vercel production origin in its `CORS_ORIGINS` setting.
`vercel.json` rewrites client-side routes to `index.html`.

For local development, run `npm install` and `npm run dev`. The Vite dev server
proxies `/api` requests to `http://127.0.0.1:8000`.
