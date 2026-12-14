# AI Phone Receptionist

Production-oriented inbound/outbound AI receptionist built with Twilio Programmable Voice, Twilio Media Streams, OpenAI Realtime, PostgreSQL/Prisma, Express, TypeScript, and React.

## Features

- Answers inbound calls and streams real-time bidirectional audio
- OpenAI Realtime conversational model with interruption support
- Database-backed customers, appointments, service requests, calls, transcripts, and audit logs
- Function tools for availability, appointments, rescheduling, cancellation, customer lookup/creation, service requests, SMS, and human transfer
- Idempotency protection for appointment and service-request operations
- Twilio signature validation for voice/SMS webhooks
- React admin dashboard for calls, customers, bookings, requests, and configuration
- Structured post-call summaries and unresolved-request extraction

## Services requiring credentials

| Service | Requirement |
|---|---|
| Twilio | Account SID, auth token, phone number, webhook URLs |
| OpenAI | API key |
| PostgreSQL/Supabase | `DATABASE_URL` |

## Quick start

```bash
npm install
cp .env.example .env
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

PostgreSQL must be running before migration. Set `PUBLIC_BASE_URL` to a public HTTPS URL (ngrok, Cloudflare Tunnel, Render, Fly.io, etc.).

Configure the Twilio phone number:

- Voice: `POST https://<public-host>/twilio/voice/incoming`
- Status callback: `POST https://<public-host>/twilio/voice/status`
- SMS status callback: optional

Media Streams automatically connect to `wss://<host>/twilio/media`.

## Deployment

The server serves `client/dist` when built. Run migrations with `npm run db:migrate`, then start with `npm start`.

For production, deploy behind HTTPS and a reverse proxy that supports WebSockets. Restrict database access and set `ADMIN_API_KEY` to a strong random value.

## API authentication

Send `x-admin-api-key: $ADMIN_API_KEY` to `/api/*` admin endpoints.

## Call consent

Calls start with the assistant informing the caller that the call may be monitored or recorded for operational purposes. This does not replace jurisdiction-specific legal recording consent. Configure your Twilio recording policy after reviewing legal requirements.
## Local database


## Local database

```bash
docker compose up -d postgres
# Set DATABASE_URL=postgresql://postgres:postgres@localhost:5432/phone_receptionist
```

## Testing

```bash
npm test
npm run build
```

