# Social Imperialism Smart Memory & Blueprint Brain

**Status:** Live  
**Audit accuracy rule:** Must comply with [AUDIT_ACCURACY_RULE.md](./AUDIT_ACCURACY_RULE.md). Run `npm run audit:accuracy` and `npm run test:sovereign-scan` after changes.

## Dedicated Resources (Social Imperialism Only)
- **Integrated Index:** `social-imperialism` (`llama-text-embed-v2`, fieldMap `chunk_text`, reranker `bge-reranker-v2-m3`)
- **Per-Brand Namespace Isolation:** `brand_<projectId>` (brand profile, guidelines, Content Library, Prompt Vault, AI replies, published/scheduled posts) and `selfheal_<projectId>` (self-heal fixes & lessons)
- **Blueprint Assistant:** `social-imperialism-brain` (all project `.md` guidebooks synced via the Imperial Blueprint Brain sync script)

## Capabilities

| Capability | Backend / Core | Web UI |
|------------|----------------|--------|
| Live status & counts | `get-pinecone-status` (`packages/core/src/pineconeMemory.js`) | Integrations → Connections (`PineconeMemoryPanel`) |
| One-click & auto brand sync | `sync-pinecone-brand-memory` + debounced auto-sync in `packages/core/src/index.js` | Integrations, Content Library |
| Semantic search by meaning | `search-pinecone-memory` | Integrations, Content Library, Prompt Vault ("Find by Idea") |
| Post freshness / duplicate guard | `check-pinecone-duplicate` | Content Hub → Quick Post ("Check Freshness") |
| Blueprint Q&A with citations | `ask-pinecone-brain` | Integrations panel + Imperialism Brain Live Support |
| Brand-grounded AI Replies & Q&A | `buildBrandMemoryContext` in `draft-post-reply` & `composeAnswer` | Browse Posts, AI Replies, Quora Ops |
| Self-Heal fix recall | `recordSelfHealMemory`, `findSimilarSelfHealFixes` in `selfHealEngine.js` | Self-Heal daily audits |
| Desktop IPC parity | `registerPineconeHandlers` in `apps/desktop/index.js` | Electron app |

## Sync Script
- `npm run pinecone:sync-brain` (`deploy/sync-pinecone-brain.js`) — incremental hash-checked upload of all project `.md` files to `social-imperialism-brain`.
