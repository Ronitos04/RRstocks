/**
 * Lists the models your Groq key can access, so you can verify the
 * GROQ_VISION_MODEL / GROQ_TEXT_MODEL defaults are still live.
 *
 *   npm run check:models
 */
import { readFileSync, existsSync } from "node:fs";

let key = process.env.GROQ_API_KEY;
if (!key && existsSync(".env.local")) {
  const match = readFileSync(".env.local", "utf8").match(/^GROQ_API_KEY=(.+)$/m);
  key = match?.[1]?.trim();
}
if (!key) {
  console.error("Set GROQ_API_KEY (env or .env.local) first.");
  process.exit(1);
}

const res = await fetch("https://api.groq.com/openai/v1/models", {
  headers: { Authorization: `Bearer ${key}` },
});
if (!res.ok) {
  console.error(`Groq responded ${res.status}: ${await res.text()}`);
  process.exit(1);
}
const { data } = await res.json();
console.log("Models available to your key:\n");
for (const m of data.sort((a, b) => a.id.localeCompare(b.id))) {
  console.log(`  ${m.id}`);
}
console.log(
  "\nVision default: meta-llama/llama-4-scout-17b-16e-instruct" +
    "\nText default:   llama-3.3-70b-versatile" +
    "\nIf either is missing above, set GROQ_VISION_MODEL / GROQ_TEXT_MODEL in .env.local."
);
