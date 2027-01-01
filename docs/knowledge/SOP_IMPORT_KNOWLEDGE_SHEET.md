# SOP: Import a Knowledge Sheet

1. In Sheet Automation, open Knowledge Pack Import and choose a .xlsx, .docx or .csv file (max 5 MB, no macros).
2. Review the dry-run diff: matches, differences and which value is stricter.
3. An organization admin approves or rejects the proposal. Approval is explicit.
4. Run `node scripts/sync-knowledge-docs.js --check` and `node scripts/sync-thee-michael.js --check` to confirm docs and manifest are in sync.

CLI preview: `si knowledge import <file> --dry-run`.
