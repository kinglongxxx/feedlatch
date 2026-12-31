# FeedLatch Offline

**One HTML file checks two supplier snapshots without a server or account.** Download `feedlatch-offline.html` from the release, save it locally and open the file in a current desktop browser. You can disconnect before opening it. Browser preview panes in email and file managers sometimes disable JavaScript.

## Try it

1. Choose **Risky sample**. The built-in example shows six issues across ten approved rows and eight incoming rows. **Corrected sample** passes. **Repeated feed** warns that mapped data stayed the same.
2. Select **My files** and choose the last approved snapshot and a new export. Confirm the SKU, quantity and optional price columns. Select **Skip price** on both sides for an inventory-only comparison.
3. Check the thresholds, then select **Compare files**. Resolve holds before importing anywhere. Review any new items. A clear result only covers the configured checks.
4. Choose **Export issues CSV** to save findings when available. The CSV contains item data. Import SKU columns as text to preserve leading zeroes. Use **Reset** to clear the selections and report.

Use complete UTF-8 snapshots for one location with unique column names and one record per SKU. Commas, tabs and semicolons are supported. Each file is limited to 5 MiB, 50,000 data records and 512 columns. The checker retains up to 5,000 issues for display and export. Totals cover all rows. See the [engine documentation](../README.md) for parsing details.

Files are read in this tab. The offline tool has no telemetry, external runtime dependencies or automatic network requests. Its content security policy restricts scripts and styles to the two embedded blocks and disallows network connections. The optional footer button opens the paid kit website in a new tab only when you activate it. Downloaded reports remain wherever your browser saves them.

## Build and verify

With Node.js 20+ and the repository checked out, run these commands from its root.

```sh
node portable/build.mjs
node --test portable/portable.test.mjs
```

The build reads `../engine.mjs` and the synthetic CSVs under `../fixtures/` relative to this directory. It embeds the engine, sample data, `ui.js` and `ui.css` in `template.html` and writes `portable/feedlatch-offline.html`. The output is deterministic and includes the MIT notice. Publish or share only that HTML file for standalone use. No package installation is needed.

The tests run the generated JavaScript in a local Node VM with a small DOM event harness. They check reproducibility, content policy, local file reads, sample switching, manual mapping, thresholds, stale reads, escaping, output and pagination. The harness does not test browser layout or the browser’s native download controls.

For a manual release check, disable networking, open the generated HTML, try all three samples and verify the six findings in the risky sample. Export it. Select the local baseline and approved update from the fixtures, then confirm **Checks passed**. Change one mapping to ensure the previous verdict clears. Check keyboard navigation and a narrow viewport. Re-enable networking only if you choose to visit the footer link.
