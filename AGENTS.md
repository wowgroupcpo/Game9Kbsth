# Agent guidance for GAME9K

## Product and engineering constraints

- Read `docs/GAME9K_DESIGN_SYSTEM.md` before changing the web interface.
- Preserve existing routes, API contracts, authentication, authorization, data access and safeguarding controls.
- Do not invent metrics, reviews, testimonials, partner logos, ratings, game art or learning outcomes.
- Do not expose internal build references or enable a game launch without the trusted runtime contract and exact origin policy.
- Do not introduce finance, wallet, token-granting or reward-execution functionality.

## Frontend design

The user-provided [hallmark-designai](https://github.com/khanhlx6/hallmark-designai) repository is the design reference. Apply its Game9K design principles in the existing Next.js application rather than copying a demo site or replacing the route architecture.

- Use the named colour and font tokens in `apps/web/src/app/globals.css`; do not add one-off colour literals or font declarations.
- Keep a clear hierarchy, intentional layout variation and a single dominant idea per screen. Avoid generic hero-plus-feature-card templates, decorative gradients, emoji icons and nested cards.
- Use sentence-case labels and honest product language.
- Every interactive control needs a visible `:focus-visible` state.
- Respect `prefers-reduced-motion`; do not use `transition: all`.
- Verify responsive layouts at 320, 375, 414, 768, 1024, 1280, 1440 and 1920 CSS pixels. Prevent horizontal scrolling and wrapping of short action labels.
- Use real product content and real imagery only. A missing proof point is omitted, not fabricated.
- Prefer additive, in-place changes. Never delete routes, production files or component trees without explicit approval.

## Validation

For web changes, run the repository CI checks, TypeScript validation and production build. Review keyboard focus, reduced motion, mobile layout and API-backed empty/error states before requesting merge.
