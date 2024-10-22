# Privacy

## What leaves the tab

Nothing about the PDF you load, the question you ask, or the model's answer is sent anywhere. The only outbound requests are:

1. HTTP GET for the model weight files on first visit (from huggingface.co or a static CDN, depending on how you configure the model id). Cached in OPFS after that.
2. HTTP GET for the pdf.js worker script bundled in `public/`. Same-origin.

There is no analytics, no telemetry, no error reporter. If you want any of that, add it yourself.

## Why this matters

Regulated content (patient records, legal filings, financial statements) often cannot be uploaded to a hosted LLM API for compliance reasons. The tradeoff is quality: an int4 3.8B-param model on a laptop is not going to match a hosted frontier model. What it gets you is data residency by construction.

## Threat model this app addresses

- The browser tab is trusted.
- The user's device is trusted.
- The network is untrusted.
- The model vendor is untrusted.

If any of those assumptions do not hold for your setup, the local-only story is not enough.

## Threat model this app does NOT address

- A compromised extension that reads the page can read anything the page reads.
- Weight files downloaded on first visit can be tampered with by whoever hosts them. Pin the model to a specific revision hash if that matters.
- OPFS is per-origin. Loading a PDF then visiting a different site is fine; loading a PDF then re-visiting the same origin later leaves the model cache in place, but not the PDF content.
