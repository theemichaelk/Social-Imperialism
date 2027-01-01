# Feature Blueprint: Antigravity CLI (`agy`) Primary Engine & 21-Command CLI (`si`)

Social Imperialism uses **Antigravity CLI (`agy`)** directly as its primary local text AI engine and pairs it with the **Social Imperialism CLI (`si`)** and `/api/cli` HTTP endpoint—replacing all legacy MCP servers with clean, direct CLI workflows.

## Architecture

1. **Primary Local Text Engine (`packages/core/src/antigravityCliEngine.js`)**
   - Invokes signed-in Antigravity CLI non-interactively:
     ```bash
     agy --print --output-format json --model auto --effort low "<prompt>"
     ```
   - Protects local hosts with a concurrency semaphore (max 3 simultaneous runs), 90-second timeout, and automatic circuit breaker.
   - Automatically routes multimodal/cloud workloads (Nano Banana images, Notebook multi-speaker audio TTS, Vision, Fal AI Flux, or cloud servers without `agy` on PATH) to Gemini REST API → OpenRouter → Fal AI.

2. **21-Command Social Imperialism CLI (`packages/cli/bin/si.js` & `packages/cli/commandRegistry.js`)**
   - Connects by default to `https://socialimperialism.com` (overridable via `SI_API_URL` or `--api-url`).
   - Supports persistent token sign-in (`si login --email ... --password ...`), health/discovery (`si status`, `si commands`), and all 21 workspace automation commands:
     - Brand & Campaigns: `si brand extract`, `si brand layouts`, `si campaign generate`
     - Notebook Creative Studio: `si notebook infographic`, `si notebook audio`
     - Video Studio & Autonomous Media Director: `si video url-to-ad`, `si video create`, `si video outliers`, `si video originality`, `si video blueprint`, `si video crew`
     - Publishing & Inbox: `si schedule`, `si planner list`, `si inbox list`, `si inbox reply`
     - Analytics & Growth: `si analytics`, `si report`, `si leads sweep`, `si leads analyze`, `si seo run`, `si brain ask`

3. **HTTP CLI Discovery & Runner (`apps/api/src/routes/cli.js`)**
   - `GET /api/cli`: Returns live `agy` installation/version status plus all 21 CLI commands and copy-ready quick-start snippets.
   - `POST /api/cli/run`: Authenticated JSON command executor supporting all 21 workspace CLI commands plus `agy_prompt` direct Antigravity CLI execution.

4. **UI Integration**
   - `/integrations`: `ImperialCliSetupPanel` displays live Antigravity CLI (`agy`) & `si` CLI status, copy-ready login/headless commands, and all 21 commands.
   - `/settings`: `DeveloperAutomationPanel` provides signed HMAC-SHA256 webhooks, OpenAPI 3.1 (`/api/openapi.json`), and Antigravity CLI / `si` CLI quick-start commands.
