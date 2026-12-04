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

## Administrator-only activation

The dedicated, manually registered public PKCE client is restricted to administrators in the consent screen and MCP endpoint. The Supabase custom access token hook `public.aistage_mcp_access_token_hook` must be enabled before authorizing ChatGPT. It preserves ordinary login claims, rejects non-admin token issuance for the dedicated client, and adds the signed `mcp_resource` claim. Its SQL tests and execute privileges were checked in the target project. Native Supabase OAuth tokens carry the signed-in administrator's existing database privileges; this is a trusted private integration, not a public or narrowly scoped token broker. Do not enable it for other users without further security review. Authenticate and test the real connection before relying on it for production creative work.

## Assets Shop discovery

The same authenticated creative connector exposes `list_assets_shop_categories`, `search_assets_shop` and `get_assets_shop_item`. These read the published catalog and active category labels, and report the signed-in buyer's active standard license status without modifying licensing, billing, publication or ownership. Search results remain catalog previews only. Item detail also returns usable standard image references when the signed-in user owns the published rights-confirmed asset or holds an active unexpired license. The catalog stores standard image references in featured_image and preview_images (including the original Vault image for Vault publications); no separate digital-download file is exposed. The attach_ai_pilot_character_reference tool appends a selected authorized Shop or owned Vault image to a draft AI Pilot character using its current revision, preserving previous images and rejecting duplicates, published versions and unauthorized access. No purchase, download delivery or generation is performed.


## Studio catalog administration and publication

Authenticated administrators can list and read their own and platform-owned (ownerless) catalog listings, and update editorial fields with optimistic revision checks, even on published listings. The connector cannot reassign ownership, modify prices, change rights declarations, alter licenses or edit another seller's listing. Ownerless standard published references are reusable only when the existing Storage ownership RPC verifies each exact image as owned by the signed-in administrator. Commercial ownership remains unchanged.

Use get_shop_publication_options to obtain the active taxonomy and credit sale prices. For new Vault publications use publish_vault_asset_to_shop, which calls the existing submit_vault_asset_to_shop_complete transaction and requires explicit confirmation of listing, price and rights. For existing eligible administrator drafts/review listings use publish_studio_shop_item with the latest revision and current sale price. Neither action is an automatic publication. All generation approvals and existing billing/provider pathways remain intact. Image, character-sheet and video generation and FotoPlay attachment can now resolve authorized Shop references by asset ID and image index as well as Vault references.
