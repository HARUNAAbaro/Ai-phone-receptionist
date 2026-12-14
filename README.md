# Voice-First AI NPC

A production-oriented, real-time fictional character platform built with Twilio Voice/Media Streams, OpenAI Realtime, PostgreSQL/Prisma, Express/TypeScript, and React.

## Experience

The included character, Mara Vale, keeper of the fictional Midnight Archive, demonstrates:

- Natural real-time telephone conversation
- Interruption-aware OpenAI Realtime voice
- Returning-caller recognition
- Long-term factual and preference memory
- Stranger, acquaintance, friend, and trusted companion relationships
- Branching stories across calls
- Dynamic emotional state tools
- Configurable voice, pacing, personality, restrictions, and memory retention
- Multiple-character database and API support
- Post-call summaries and memory extraction
- Call, engagement, story, memory, and character analytics

Calls remain clearly framed as fictional AI-character roleplay. Mara must not present fictional events as real-world facts.

## Architecture

- `server/src/media.ts`: Twilio g711 audio to OpenAI Realtime WebSocket bridge
- `server/src/character.ts`: character context, personality instructions, memories, relationships, emotion, and story tools
- `server/src/routes.ts`: Twilio webhooks and admin APIs
- `server/prisma/schema.prisma`: characters, callers, memories, stories, nodes, progress, calls, and audit data
- `client/src/main.tsx`: character and story administration dashboard

## Credentials

Create `.env` from `.env.example` and supply:

| Variable | Service |
|---|---|
| `OPENAI_API_KEY` | OpenAI Realtime and summaries |
| `TWILIO_ACCOUNT_SID` | Twilio |
| `TWILIO_AUTH_TOKEN` | Twilio webhook validation |
| `TWILIO_PHONE_NUMBER` | Twilio outbound/SMS number |
| `DATABASE_URL` | PostgreSQL or Supabase |
| `PUBLIC_BASE_URL` | Public HTTPS deployment URL |
| `ADMIN_API_KEY` | Dashboard/API authentication |

## Local setup

```bash
npm install
docker compose up -d postgres
cp .env.example .env
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Set `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/phone_receptionist` for the included Compose database.

## Twilio configuration

Configure the Twilio telephone number with:

- Voice webhook: `POST https://<public-host>/twilio/voice/incoming`
- Status callback: `POST https://<public-host>/twilio/voice/status`

The Media Stream connects to `wss://<host>/twilio/media`.

To route inbound calls to a character, use `https://<public-host>/twilio/voice/incoming?character=<character-slug>`.

## Character API

Authenticated endpoints use `x-admin-api-key: $ADMIN_API_KEY`.

- `GET /api/characters`
- `POST /api/characters`
- `PATCH /api/characters/:id`
- `GET /api/characters/:id/memories`
- `GET /api/characters/:id/callers`
- `GET /api/stories?characterId=:id`
- `POST /api/stories`
- `POST /api/stories/:id/nodes`
- `GET /api/dashboard`
- `GET /api/calls`

## Memory and privacy

Memories are character/caller scoped and can expire. The post-call extractor stores only 0-3 explicitly volunteered durable facts. Configure `memoryRetentionDays`, `maxMemories`, and character restrictions. Caller consent and local recording laws must be reviewed before enabling call recording.

## Testing

```bash
npm test
npm run build
```

## Deployment

Build and deploy behind HTTPS with WebSocket support:

```bash
npm run db:migrate
npm run build
npm start
```

Use a managed PostgreSQL/Supabase database, secret manager, persistent logs, and at least one TLS-terminating reverse proxy in production.
