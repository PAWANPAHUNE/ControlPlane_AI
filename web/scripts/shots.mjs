// Drives the real UI in headless Chromium: e-mail-code sign-in (dev-echo), one
// demo question, every view, mobile layout. Saves PNGs for review.
//   node scripts/shots.mjs <outdir> [site] [query]
import { chromium } from "playwright";
import fs from "node:fs";

const [out = "shots", site = "http://localhost:3000", query = "What is the notice period for resignation at KESPL?"] =
  process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(`${site}/login`, { waitUntil: "networkidle" });
await page.screenshot({ path: `${out}/01-login.png` });

await page.fill("#email", `shots.${Date.now()}@example.com`);
await page.click("text=Send me a sign-in code");
const status = await page.locator("[role=status]").textContent({ timeout: 20000 });
const code = /dev code: (\d{6})/.exec(status ?? "")?.[1];
if (!code) throw new Error(`no dev code in: ${status}`);
await page.fill("#code", code);
await page.screenshot({ path: `${out}/02-login-code.png` });
await page.click("text=Verify and sign in");
await page.waitForURL(`${site}/`, { timeout: 30000 });
await page.waitForSelector("text=Ask anything the knowledge bases cover", { timeout: 120000 });
await page.screenshot({ path: `${out}/03-app-empty.png` });

await page.fill("textarea[aria-label='Your question']", query);
await page.keyboard.press("Enter");
await page.waitForSelector(".signal-step.is-now", { timeout: 20000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/04-chat-live.png` });
await page.waitForSelector(".stamp", { timeout: 90000 });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/05-chat-done.png` });

for (const v of ["Dashboard", "Workflow", "Evidence"]) {
  await page.click(`nav >> text=${v}`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/06-${v.toLowerCase()}.png`, fullPage: true });
}
await page.click("nav >> text=Chat");

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/07-mobile-chat.png` });
await page.click("[aria-label='Toggle conversations']");
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/08-mobile-nav.png` });

console.log(JSON.stringify({ ok: true, consoleErrors: errors }, null, 2));
await browser.close();
