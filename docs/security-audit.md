# StyleByFire code quality and security review

Reviewed December 17, 2026. This review covers the local application, browser code, Node server, command-line helpers, tests and tracked-file exclusions. It assumes a trusted computer, a single local server and a user-controlled media directory.

## Findings and fixes

| Area | Finding | Change |
| --- | --- | --- |
| Paid generation | Demo and additional accounts could charge the installation's image key. | The server checks ownership before generation and marks the paid provider unavailable for those accounts. |
| Account changes | Late responses could affect the next account. A failed registry write could leave a new session active in memory. | Browser requests check the initiating account. Registry updates take effect after the file is saved. Expired sign-in attempts are pruned and the tracking table is bounded. |
| Wardrobe saves | An older tab could overwrite a newer wardrobe. | The browser sends a revision with saves, restores and inventory refreshes. The server checks it inside the write queue. A conflict returns HTTP 412 and keeps the newer disk copy. Export any local edits before reloading. |
| Disk writes | Repeated saves reused a temporary filename. | Account and mannequin records use a shared flush-and-rename helper with a unique temporary file and cleanup on failure. |
| Imported data | Item identifiers could change generated markup or break selectors. Duplicate look IDs and inherited color keys could pass validation. | IDs are escaped for HTML and CSS contexts. Validation checks identifiers, references, palette membership and record shapes. |
| Linked media | A redirected directory could cross the expected file boundary. The inventory scanner read oversized photos into memory and reused destination names based on the source path. | Media helpers reject path escapes and linked components. Import checks size first, detects file format from content, and stores new photos by content hash without overwriting other files. |
| Mannequin photos | Saved hashes were unused when reading images. | The server verifies saved image size, SHA-256 and type before serving or sending photos. The assistant helper verifies references before returning paths. Restore a mismatched file from a trusted backup. |
| HTTP and imports | Some parsing and file errors exposed input or local paths. The shutdown route accepted ordinary local browser requests. | Request parsing and error handling return safer messages. The server checks browser request context and restricts shutdown to the launcher request format. Web metadata attribute parsing now bounds name length. |
| GitHub backup | The checked branch, staged files or commit could change before upload. | Sync rechecks the account, repository, branch and commit, compares the committed tree with the inspected tree and pushes a specific commit. Outgoing history checks include deletions and disable rename detection. |
| Photo memory and recovery | Import URLs and decoded photos could accumulate. Restore could retain unrelated selection or undo data. | The cache holds up to 16 entries and excludes temporary URLs. Photo imports and restores release temporary URLs and check dimensions. Restore clears obsolete bulk actions and waits for pending saves. |

## Verification

- All 221 Node tests passed on Windows with Node 24.18.0, including 10 new regression tests. Temporary servers use disposable data and do not inherit the installation's image key or library path.
- All 79 JavaScript files in the root, app, scripts and tests passed syntax checks. The Git whitespace check passed. A targeted check of tracked paths and common key signatures found no matching private data files or credentials.
- The in-app browser loaded a disposable wardrobe, saved a favorite across reload, and opened, magnified and closed both mannequin views. No browser console errors appeared in that check. Existing local wardrobe documents passed validation without being written.
- The review also covered loopback binding, password and cookie handling, wardrobe rules, weekly planning, care reminders, web import URL and download restrictions, audio streaming, provider handoff and launch scripts.

## Remaining limits

- Keep the app on loopback and create the owner account first. A person or process with access to your OS files can read the local data and change both a photo and its metadata. File checks do not defend against a hostile administrator or concurrent replacement of directories by another process.
- Use a single server per data directory. Clients that omit the revision header remain compatible but cannot detect stale writes. Changes are never merged automatically. A failed multi-photo import can leave unreferenced files in the media folder.
- Wardrobe exports contain private notes and photos. Keep them private. Back up the account data and linked media together to preserve mannequin records and images. Review private repository access before syncing.
- The tests used mocked image providers, synthetic retailer responses and local Git remotes. They did not exercise paid generation, live GitHub uploads, physical touchscreen gestures or every browser. This is a point-in-time code review and regression test pass. It does not certify the operating system, Git configuration, installed runtimes or external services.
