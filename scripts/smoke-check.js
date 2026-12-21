import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_PORT = process.env.SMOKE_PORT || "5638";
const explicitBaseUrl = process.env.SMOKE_BASE_URL;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function check(name, baseUrl, routePath, expectedStatuses, options = {}) {
  const response = await fetch(`${baseUrl}${routePath}`, options);
  const bodyText = await response.text();
  const ok = expectedStatuses.includes(response.status);

  console.log(`${ok ? "PASS" : "FAIL"} ${name} -> ${response.status}`);
  if (!ok) {
    console.log(bodyText.slice(0, 500));
    throw new Error(`${name} expected ${expectedStatuses.join(", ")} but got ${response.status}`);
  }

  return { status: response.status, bodyText };
}

async function waitForServer(baseUrl, timeoutMs) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.status === 200 || response.status === 503) {
        return;
      }
    } catch {}

    await sleep(500);
  }

  throw new Error(`Timed out waiting for ${baseUrl}`);
}


function assertPage(condition, message) {
  if (!condition) throw new Error(message);
}

function readTag(html, regex) {
  return html.match(regex)?.[1]?.trim();
}

export async function runPublicPageChecks(baseUrl) {
  const { bodyText: sitemap } = await check("sitemap", baseUrl, "/sitemap.xml", [200]);
  const locations = Array.from(sitemap.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g), (match) => match[1].trim());
  assertPage(locations.length > 0, "No public pages found in sitemap");
  const headings = new Map();
  const titles = new Map();
  const paths = new Set();

  for (const location of locations) {
    const url = new URL(location);
    const route = url.pathname;
    assertPage(url.origin === "https://pptvinstall.com" && !url.search && !url.hash,
      "Invalid public sitemap URL: " + location);
    assertPage(!paths.has(route), "Duplicate sitemap path: " + route);
    paths.add(route);
    const { bodyText: html } = await check("public page " + route, baseUrl, route, [200]);
    const headingTags = Array.from(html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi));
    const heading = headingTags[0]?.[1]?.trim();
    const title = readTag(html, /<title>([\s\S]*?)<\/title>/i);
    const canonical = readTag(html, /<link\s+rel="canonical"\s+href="([^"]+)"/i);
    const robots = readTag(html, /<meta\s+name="robots"\s+content="([^"]+)"/i);
    assertPage(headingTags.length === 1 && heading, route + " must have one main heading");
    assertPage(title, route + " must have a page title");
    assertPage(!headings.has(heading), route + " repeats the heading of " + headings.get(heading));
    assertPage(!titles.has(title), route + " repeats the title of " + titles.get(title));
    assertPage(canonical === location, route + " has the wrong canonical URL");
    assertPage(robots && /(?:^|,\s*)index(?:,|$)/i.test(robots) && !/noindex/i.test(robots),
      route + " is not indexable");
    assertPage(/<script\s+type="module"/i.test(html), route + " is missing its app script");
    headings.set(heading, route);
    titles.set(title, route);
  }

  for (const required of ["/", "/quote", "/booking", "/areas/decatur"]) {
    assertPage(paths.has(required), required + " is missing from the sitemap");
  }

  const missing = await fetch(baseUrl + "/__site_check_missing_page__");
  const missingHtml = await missing.text();
  assertPage(missing.status === 404 && /noindex/i.test(missing.headers.get("X-Robots-Tag") || ""),
    "An unknown page must return 404 and noindex");
  assertPage(!/<h1\b/i.test(missingHtml), "Unknown page should not repeat public page content");

  const privateRoute = await fetch(baseUrl + "/q/site-check-placeholder-not-a-real-token");
  await privateRoute.text();
  assertPage(privateRoute.status === 200 &&
    /noindex/i.test(privateRoute.headers.get("X-Robots-Tag") || "") &&
    /no-store/i.test(privateRoute.headers.get("Cache-Control") || ""),
    "Private quote shell must stay out of search and caches");

  const missingAsset = await fetch(baseUrl + "/assets/site-check-missing.js");
  await missingAsset.text();
  assertPage(missingAsset.status === 404 && !/text\/html/i.test(missingAsset.headers.get("Content-Type") || ""),
    "Missing app assets must not return the HTML shell");

  console.log("Public page checks passed: " + paths.size + " unique sitemap pages.");
}

async function runChecks(baseUrl) {
  console.log(`Smoke base URL: ${baseUrl}`);

  await check("health", baseUrl, "/api/health", [200, 503]);
  await check("ready", baseUrl, "/api/ready", [200, 503]);

  await runPublicPageChecks(baseUrl);

  const promotions = await check("promotions", baseUrl, "/api/promotions", [200]);
  JSON.parse(promotions.bodyText);

  await check("contact validation", baseUrl, "/api/contact", [400], {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });

  await check("booking validation", baseUrl, "/api/bookings", [400], {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
}

async function withManagedServer(run) {
  const serverPath = path.resolve(__dirname, "..", "dist", "index.js");
  const env = {
    ...process.env,
    NODE_ENV: "production",
    PORT: DEFAULT_PORT,
  };

  const child = spawn(process.execPath, [serverPath], {
    cwd: path.resolve(__dirname, ".."),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => {
    stdout += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    const baseUrl = `http://127.0.0.1:${DEFAULT_PORT}`;
    await waitForServer(baseUrl, 15000);
    await run(baseUrl);
  } finally {
    child.kill("SIGTERM");
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      sleep(3000).then(() => {
        if (!child.killed) {
          child.kill("SIGKILL");
        }
      }),
    ]);

    if (stderr.trim()) {
      console.log(stderr.trim());
    } else if (stdout.trim()) {
      console.log(stdout.trim());
    }
  }
}

async function main() {
  if (process.argv.includes("--pages-only")) {
    if (explicitBaseUrl) await runPublicPageChecks(explicitBaseUrl);
    else await withManagedServer(runPublicPageChecks);
    return;
  }
  if (explicitBaseUrl) {
    await runChecks(explicitBaseUrl);
    console.log("Smoke checks passed.");
    return;
  }

  await withManagedServer(async (baseUrl) => {
    await runChecks(baseUrl);
    console.log("Smoke checks passed.");
  });
}

main().catch((error) => {
  console.error("Smoke checks failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
