# App Builder

Describe a small web app in plain words and AI builds it, with its own data tables and file storage. Publish it at a public link when it's ready.

Inspired by https://base44.com

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Build an app by chatting with AI, with a live preview, and plan changes in discuss mode without touching the app.
- See every version with its author, time and note, preview any of them and restore one.
- Keep each app's data in typed tables with file uploads; browse, search, filter, sort and edit records, and choose what visitors may read or add.
- Publish the current version at `/s/<link-name>`, publish again to update it, and unpublish without losing data.
- Keep projects private, add other members as editors, and let admins see and delete any project.

Left out: accounts and sign-in, which your Gateway handles; custom domains; native mobile apps; integrations, payments and email; analytics and marketing tools; visual and code editing, templates and GitHub sync; data import, export and custom roles.

## Setup

- Install: `pnpm install`. Run locally: `pnpm dev`. Test: `pnpm test` (unit) and the release checks in `checks/`.
- Deploy: `pnpm run deploy` to your EveryApp Gateway. It creates the D1 database and the `files` R2 bucket.
- AI building (optional): add an OpenRouter key to the Gateway with `everyapp provider add openrouter` ([keys](https://openrouter.ai/keys)). Without it, projects, data and publishing work and the builder says AI isn't set up.
- No other secrets or settings.

## Limitations

- Published apps can list and add records only; editing and deleting happen in the data dashboard.
- Uploaded files don't show inside the live preview, only in the data dashboard and in published apps whose table is public.
- Each table shows its newest 2,000 records.
- Calls to the real model were not exercised by the local checks; they use a stand-in that answers like the AI.
