/**
 * Basic automated tests for both parts.
 * Run: node tests/test.js
 * (Server must be running on localhost:3000)
 */

const BASE = "http://localhost:3000";

let passed = 0;
let failed = 0;

async function req(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, body: json };
}

function assert(label, condition, info = "") {
  if (condition) {
    console.log(`  ✅ ${label}`);
    passed++;
  } else {
    console.error(`  ❌ ${label}${info ? " — " + info : ""}`);
    failed++;
  }
}

// ─────────────────────────────────────────────────────────────
// PART 1: Rate Limiter Tests
// ─────────────────────────────────────────────────────────────
async function testRateLimiter() {
  console.log("\n── Part 1: Rate Limiter ──────────────────────────────");

  // Test 1: Valid request
  const r1 = await req("POST", "/request", { user_id: "test-user-1", payload: { data: "hello" } });
  assert("Valid request returns 201", r1.status === 201, JSON.stringify(r1.body));

  // Test 2: 5 accepted requests allowed
  for (let i = 2; i <= 5; i++) {
    await req("POST", "/request", { user_id: "test-user-1", payload: i });
  }
  const r5 = await req("POST", "/request", { user_id: "test-user-1", payload: "6th" });
  assert("6th request returns 429", r5.status === 429, JSON.stringify(r5.body));

  // Test 3: Missing user_id
  const r6 = await req("POST", "/request", { payload: "hello" });
  assert("Missing user_id returns 400", r6.status === 400);

  // Test 4: Empty user_id
  const r7 = await req("POST", "/request", { user_id: "", payload: "hello" });
  assert("Empty user_id returns 400", r7.status === 400);

  // Test 5: Missing payload
  const r8 = await req("POST", "/request", { user_id: "test-user-2" });
  assert("Missing payload returns 400", r8.status === 400);

  // Test 6: Different user not affected
  const r9 = await req("POST", "/request", { user_id: "other-user", payload: "hi" });
  assert("Different user_id not rate limited", r9.status === 201);

  // Test 7: Stats
  const stats = await req("GET", "/stats");
  assert("GET /stats returns 200", stats.status === 200);
  assert("Stats includes test-user-1", !!stats.body.stats["test-user-1"]);
  assert(
    "test-user-1 has at least 1 rejected",
    stats.body.stats["test-user-1"].rejected_total >= 1,
    JSON.stringify(stats.body.stats["test-user-1"])
  );

  // Test 8: Concurrency test — 10 parallel requests, only 5 should succeed
  console.log("\n  [Concurrency test — 10 parallel requests for same user]");
  const concurrentUser = "concurrent-user";
  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      req("POST", "/request", { user_id: concurrentUser, payload: "concurrent" })
    )
  );
  const acceptedCount = results.filter((r) => r.status === 201).length;
  const rejectedCount = results.filter((r) => r.status === 429).length;
  assert(
    `Exactly 5 accepted out of 10 concurrent requests`,
    acceptedCount === 5,
    `accepted=${acceptedCount}, rejected=${rejectedCount}`
  );
  assert(
    `Exactly 5 rejected out of 10 concurrent requests`,
    rejectedCount === 5,
    `accepted=${acceptedCount}, rejected=${rejectedCount}`
  );
}

// ─────────────────────────────────────────────────────────────
// PART 2: Product Catalog Tests
// ─────────────────────────────────────────────────────────────
async function testProducts() {
  console.log("\n── Part 2: Product Catalog ───────────────────────────");

  // Use a unique suffix per run to avoid conflicts with leftover server state
  const run = Date.now();

  // Create a product
  const p1 = await req("POST", "/products", {
    name: "Widget A",
    sku: `SKU-${run}-001`,
    image_urls: [
      "https://cdn.example.com/products/sku-001/img-1.jpg",
      "https://cdn.example.com/products/sku-001/img-2.jpg",
    ],
    video_urls: ["https://cdn.example.com/products/sku-001/demo.mp4"],
  });
  assert("POST /products returns 201", p1.status === 201, JSON.stringify(p1.body));
  const productId = p1.body?.product?.id;
  assert("Response includes product id", !!productId);

  // Duplicate SKU
  const p2 = await req("POST", "/products", { name: "Widget B", sku: `SKU-${run}-001` });
  assert("Duplicate SKU returns 409", p2.status === 409);

  // Missing name
  const p3 = await req("POST", "/products", { sku: `SKU-${run}-002` });
  assert("Missing name returns 400", p3.status === 400);

  // Invalid URL
  const p4 = await req("POST", "/products", {
    name: "Widget C",
    sku: `SKU-${run}-003`,
    image_urls: ["not-a-valid-url"],
  });
  assert("Invalid URL returns 400", p4.status === 400);

  // Exceeding max URLs
  const tooManyUrls = Array.from(
    { length: 21 },
    (_, i) => `https://cdn.example.com/img-${i}.jpg`
  );
  const p5 = await req("POST", "/products", {
    name: "Widget D",
    sku: `SKU-${run}-004`,
    image_urls: tooManyUrls,
  });
  assert("More than 20 URLs returns 400", p5.status === 400);

  // GET /products list (lightweight)
  const list = await req("GET", "/products");
  assert("GET /products returns 200", list.status === 200);
  assert("List does not include image_urls array", !list.body.products[0]?.image_urls);
  assert("List includes image_count", list.body.products[0]?.image_count !== undefined);

  // GET /products with pagination
  const paged = await req("GET", "/products?limit=1&offset=0");
  assert("Pagination limit=1 returns 1 product", paged.body.products.length === 1);
  assert("has_more is present", paged.body.has_more !== undefined);

  // GET /products/:id (full detail)
  const detail = await req("GET", `/products/${productId}`);
  assert("GET /products/:id returns 200", detail.status === 200);
  assert("Detail includes image_urls", Array.isArray(detail.body.product?.image_urls));
  assert("Detail includes video_urls", Array.isArray(detail.body.product?.video_urls));
  assert("Detail has correct image count", detail.body.product?.image_urls.length === 2);

  // GET /products/:id — not found
  const notFound = await req("GET", "/products/nonexistent-id");
  assert("Unknown product id returns 404", notFound.status === 404);

  // POST /products/:id/media
  const media = await req("POST", `/products/${productId}/media`, {
    image_urls: ["https://cdn.example.com/products/sku-001/img-3.jpg"],
  });
  assert("POST /products/:id/media returns 200", media.status === 200);
  assert(
    "Media appended correctly",
    media.body.product?.image_urls.length === 3,
    JSON.stringify(media.body.product?.image_urls)
  );

  // POST /products/:id/media — empty body
  const emptyMedia = await req("POST", `/products/${productId}/media`, {});
  assert("Empty media body returns 400", emptyMedia.status === 400);

  // POST /products/:id/media — unknown id
  const noProduct = await req("POST", "/products/bad-id/media", {
    image_urls: ["https://cdn.example.com/img.jpg"],
  });
  assert("Media on unknown product returns 404", noProduct.status === 404);
}

// ─────────────────────────────────────────────────────────────
// Run all tests
// ─────────────────────────────────────────────────────────────
(async () => {
  console.log("🧪 Running tests against http://localhost:3000 ...");
  try {
    await testRateLimiter();
    await testProducts();
  } catch (err) {
    console.error("\n💥 Test runner error:", err.message);
    console.error("   Is the server running? Try: npm start");
    process.exit(1);
  }

  console.log(`\n${"─".repeat(50)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
  else console.log("🎉 All tests passed!");
})();