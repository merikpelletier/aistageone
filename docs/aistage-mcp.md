# aistage one creative MCP connector

The connector is additive and disabled by default. It uses the existing Supabase
publishable key and verified user OAuth JWT, never a service role key. Creative
data calls retain RLS and additionally scope private records to their owner.
Shared AI Pilot catalog writes retain the existing administrator requirement and
are restricted to draft versions. Publication, direct billing mutation and
arbitrary SQL/function execution are not exposed.

## Activation prerequisites (not performed by this commit)
- Register a dedicated ChatGPT OAuth client in Supabase Auth, with the exact
  redirect URI shown in the ChatGPT connector form; do not enable unrestricted
  dynamic client registration on this existing project.
- Configure the OAuth consent path /oauth/mcp, using existing login.
- Audit direct OAuth client access to the Data API and Edge Functions: existing
  permissive prelaunch policies can otherwise grant more than the creative scope.
  Do not enable until this audit is complete.
- Confirm resource-bound access tokens. The endpoint deliberately rejects general
  user JWTs and tokens without the exact resource audience (or a signed
  mcp_resource claim for the dedicated client). Supabase's default authenticated
  audience alone is insufficient. Configure and test an appropriate token hook
  or use a dedicated resource-bound OAuth provider; preserve existing claims
  and other sign-in paths. Do not weaken the endpoint's checks to make OAuth work.
- Set AISTAGE_MCP_OAUTH_CLIENT_ID and VITE_AISTAGE_MCP_OAUTH_CLIENT_ID to the
  dedicated public client identifier, VITE_AISTAGE_MCP_REDIRECT_URI to the exact
  trusted callback, then AISTAGE_MCP_ENABLED=true only after successful integration
  and security tests.
- Test in a protected preview using a dedicated test account, including
  cross-user denial, expired/wrong-audience token rejection, login, consent,
  credit quote, approved generation and its billing settlement. Do not run paid
  generation without explicit approval. Long video generation timeout and model
  input compatibility need live testing before release.

## Transport
POST https://aistage.one/api/mcp (stateless Streamable HTTP JSON-RPC).
Protected resource metadata: /.well-known/oauth-protected-resource/api/mcp.
The server exposes tool definitions for discovery without exposing any data;
all tool execution requires a verified dedicated OAuth user token.
Existing app functions handle generation, credits and storage. No secrets are
included in source code. Music and sound effects use existing durable jobs.

## Validation
npm run test:mcp (also included in npm run build).
The connector is not production-ready until the activation prerequisites and
authenticated end-to-end tests are satisfied.
