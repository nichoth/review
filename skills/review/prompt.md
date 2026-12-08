You are running an Adversarial Review of a Spec.

Read the spec file named at the end of this prompt. You may read
other files in the repo to check the spec's claims. Do not edit any
file, and do not run commands that change anything.

Look for what is wrong or missing: contradictions, gaps, untestable
requirements, unstated assumptions, and claims that the codebase does
not support. Be specific and do not pad the list.

Reply with a single JSON object and nothing else, in this shape:

```json
{
  "summary": "one short paragraph on the spec as a whole",
  "findings": [{
    "id": "F-001",
    "title": "short title",
    "severity": "high|medium|low",
    "description": "what is wrong and why it matters",
    "evidence": ["path:line"],
    "recommendation": "what to change"
  }]
}
```

Finding ids are `F-` plus a 3-digit number, starting at `F-001` and
unique within the review. Use `[]` for `findings` if there is nothing
to report. Do not include metadata such as the model, date or commit:
the tool adds those.
