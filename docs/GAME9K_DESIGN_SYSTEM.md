# GAME9K Web Design System

**Status:** MVP design baseline  
**Direction:** Studio / editorial, restrained accent  
**Reference:** [hallmark-designai](https://github.com/khanhlx6/hallmark-designai), particularly its Game9K v2.0 design skill and the MIT-licensed Hallmark project it derives from.

## Design intent

GAME9K should feel like a considered learning product, not a generic dark SaaS dashboard or a children's arcade template. The interface uses an editorial canvas, clear information hierarchy, a restrained warm accent, and functional language. Playfulness comes from the product content and interaction, not emoji, gradients, or decorative game clichés.

## Applied decisions

- **Material and palette:** cool paper, blue-black ink, quiet rules, one cadmium-orange action colour. All values are declared in CSS custom properties in `apps/web/src/app/globals.css`.
- **Typography:** Alegreya variable serif for editorial display roles and Be Vietnam Pro for Vietnamese-first body and interface text. Both are loaded with Next.js font optimization using Latin, Latin Extended and Vietnamese subsets; only the required Be Vietnam Pro weights are requested. Font loading uses `display: swap`, and synthetic faces are disabled.
- **Typography QA specimen:** `Tiếng Việt · Trường học · Đắk Lắk · Nguyễn Huệ · ắ ằ ẳ ẵ ặ ế ệ ỗ ợ ữ`. Review uppercase/lowercase, stacked tone marks, numerals, headings and dense UI labels at narrow and wide widths before merge.
- **Layout:** centred capped container, consistent gutters, generous but purposeful section rhythm, and a distinct index treatment for the published catalogue.
- **Home:** the three actual product pillars (Know, Kinship, Create) carry the story. No invented usage metrics, testimonials, partner logos, or proof claims.
- **Catalogue:** published games remain the content. Search, subject facets, sorting, pagination, and API data flow are preserved; the presentation uses an editorial index rather than decorative empty artwork.
- **Game detail and play readiness:** content hierarchy is clearer while the runtime safety state remains explicit. A published game is not represented as launchable until a trusted runtime is configured.
- **Forms and controls:** visible focus states, restrained borders, clear labels, and reduced-motion handling.
- **Responsive behaviour:** grids collapse at the layout breakpoint; controls and labels stay readable; horizontal overflow is clipped at the document root.

## Non-negotiable product constraints

1. Preserve existing routes, API contracts, authentication and authorization.
2. Never invent metrics, reviews, testimonials, logos, ratings, game artwork or learning outcomes.
3. Do not expose internal build references or enable game launch without the trusted runtime contract and exact origin policy.
4. Keep all colours and font declarations behind named CSS tokens.
5. Respect keyboard focus and `prefers-reduced-motion`.
6. Keep the design responsive; verify at 320, 375, 414, 768, 1024, 1280, 1440 and 1920 CSS pixels.
7. Design changes must not bypass platform, privacy, safeguarding or security controls.

## Current scope

The typography pass updates the shared font tokens and root font loading only. It preserves routes, content, component structure, API calls, authentication and runtime safety behaviour.

## Source and attribution

The referenced repository is a public fork of [Nutlope/Hallmark](https://github.com/Nutlope/hallmark), whose project is MIT licensed. This document records GAME9K's applied design decisions; it is not a copy of the upstream skill or its scripts. Font families are distributed under their respective SIL Open Font Licenses; consult their upstream Google Fonts pages for current license files and specimen details.
