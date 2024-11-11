# Privacy

## What is intended to leave the tab

By design, nothing about the PDF you load, the question you ask, or the model's answer would be sent anywhere. The only outbound requests would be:

1. HTTP GET for the model weight files on first visit (from huggingface.co or a static CDN, depending on how the model id is configured).
2. Fetching the pdf.js worker script, served same-origin via a Vite asset import.

There is no analytics, no telemetry, no error reporter. If you want any of that, add it yourself.

## Why this matters

Regulated content (patient records, legal filings, financial statements) often cannot be uploaded to a hosted LLM API for compliance reasons. The tradeoff is quality: an int4 3.8B-param model on a laptop is not going to match a hosted frontier model. What it gets you is data residency by construction.

## Threat model this design addresses

- The browser tab is trusted.
- The user's device is trusted.
- The network is untrusted.
- The model vendor is untrusted.

If any of those assumptions do not hold for your setup, the local-only story is not enough.

## Threat model this design does NOT address

- A compromised extension that reads the page can read anything the page reads.
- Weight files downloaded on first visit can be tampered with by whoever hosts them. Pin the model to a specific revision hash if that matters.
