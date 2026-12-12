import { defineEveryApp } from "@every-app/sdk";

export default defineEveryApp({
  id: "app-builder",
  name: "App Builder",
  description:
    "Describe a small web app in plain words, let AI build it with its own data tables, and publish it at a public link.",
  icon: "/icon.svg",
  resources: {
    d1: ["DB"],
    r2: ["files"],
  },
  // Published apps, their data API and their files are open to anyone with
  // the link; each route checks the project is published and what the
  // table allows.
  public: [
    { path: "/s/:slug" },
    { path: "/s/:slug/api/:table", methods: ["GET", "POST"] },
    { path: "/s/:slug/files/:fileId" },
  ],
  providers: [
    {
      id: "openrouter",
      why: "Writes and changes the apps people describe in the chat.",
      docs: "https://openrouter.ai/keys",
    },
  ],
  features: {
    builder: {
      name: "AI building",
      why: "Building apps by chat. Without it, projects, data and publishing still work.",
      providers: ["openrouter"],
    },
  },
});
