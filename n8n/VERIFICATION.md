# Workflow verification

Verified on 31 December 2026 using only the supplied synthetic snapshots.

| Runtime | Execution | Cases |
| --- | --- | ---: |
| n8n CLI 2.49.9, Node 24.24.0 | Imported with the official CLI and ran the workflow by ID | 6/6 |
| n8n CLI 2.50.23, Node 24.24.0 | Imported with the official CLI and ran the workflow by ID | 6/6 |
| n8n 3.7.9 component versions, Node 26.15.1 | Local WorkflowExecute harness with local task transport adapter | 6/6 |

For the CLI tests, each isolated SQLite database contained six inactive workflows. One used the exported file, and the other five changed only the name and the scenario field. The CLI needed a JavaScript task broker, so the test allowed the selected loopback port only. It also reported the optional Python runner was unavailable. The workflow uses JavaScript.

The [3.7.9 release](https://github.com/n8n-io/n8n/releases/tag/n8n%403.7.9) uses [n8n-core 3.7.5](https://github.com/n8n-io/n8n/blob/n8n%403.7.9/packages/core/package.json), [n8n-workflow 3.7.3](https://github.com/n8n-io/n8n/blob/n8n%403.7.9/packages/workflow/package.json), [n8n-nodes-base 3.7.6](https://github.com/n8n-io/n8n/blob/n8n%403.7.9/packages/nodes-base/package.json) and [@n8n/task-runner 3.7.5](https://github.com/n8n-io/n8n/blob/n8n%403.7.9/packages/%40n8n/task-runner/package.json). The component test loaded these npm packages, registered the six node types, passed the exported graph to WorkflowExecute and ran the JavaScript task runner in a separate local process. A local adapter supplied task data in place of its WebSocket broker. The engine and the n8n nodes produced the results. This check covered execution and binary output. It did not cover a full 3.x Docker installation or its UI.

All six scenarios reached the expected branch and produced the exact same file bytes in each runtime. The default `files` sample generated the following outputs.

| Binary file | Bytes | SHA-256 |
| --- | ---: | --- |
| feedlatch-inspection.json | 1707 | `ca9fa8847925eeb515482655db50c1d0e913e4f5508617aed2b2d7f7ab7471e9` |
| feedlatch-issues.csv | 691 | `fcfd905964e814587e28146fed79d3742788a1ff020f8431931de27ffe7e4547` |

To reproduce the independent tests from the repository root, use Node 20+.

```sh
node n8n/build.mjs
node --test n8n/workflow.test.mjs
```

These tests verify the exported graph, embedded Code node, comparison results and file contents without a running n8n instance. To check a specific installed n8n version, import the JSON into an isolated test instance and run the six scenarios in the README. Download the files from the executed output nodes. The n8n [import guide](https://docs.n8n.io/workflows/export-import/), [Code node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.code/), [If node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.if/) and [Convert to File node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.converttofile/) describe the relevant built-in features.
