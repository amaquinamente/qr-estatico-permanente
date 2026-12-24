# Problem Anchor — qr-estatico-permanente

## 1. Founding Ecosystem Problem

Brazilian professionals, freelancers, and small businesses printing QR codes on physical materials (menus, signage, packaging, business cards, and Wi-Fi displays) face recurring failures caused by free-branded dynamic QR services that insert intermediary redirects, advertising overlays, or post-print expiration and scan caps—while existing freeware and open-source alternatives either lack Brazilian Portuguese, require untrusted desktop installation, or expose developer-only interfaces unsuitable for non-technical end users. Without a permanent, offline-capable static generator with verifiable direct payloads and physical print-safety checks, businesses risk rendering printed materials unusable after distribution.

## 2. Ecosystem Role and Value Contribution

This repository delivers an open-source, zero-cost, offline-first Brazilian Portuguese web application that encodes static non-PIX destinations directly into printable QR matrices compliant with the open ISO/IEC 18004 standard—eliminating intermediary redirects, tracking, advertisements, and account walls while letting users inspect the exact encoded string and verify contrast, quiet zone, and physical module dimensions before printing.

## 3. Binary Real-World Efficacy Proof

- Every exported code decodes independently back to the exact user-supplied static destination string with zero intermediary redirect domains, trackers, or third-party wrappers.
- The application operates offline after initial load with zero external network requests, zero user accounts, and zero runtime monetary cost.
- Contrast polarity, minimum four-module quiet zone, and physical module size checks block or flag unprintable configurations before export.
- Brazilian Portuguese end users can generate print-ready vector and high-resolution outputs across the five supported static modes without installing native desktop software.

## 4. Sovereign Identity Boundaries

- Remain strictly a client-side, zero-cost, privacy-preserving static non-PIX QR code generator in Brazilian Portuguese.
- Never introduce payment or PIX custody, intermediary redirects, dynamic link tracking, analytics telemetry, advertisements, user accounts, or server-side storage of user payloads.
- Never expand into thermal shipping-label cropping or CSV SKU batch-printing workflows, which belong to separate dedicated tools.
