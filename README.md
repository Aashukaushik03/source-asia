# Source Asia — Backend Assignment

Built with **Node.js + Express**. In-memory storage. No external database.

> AI tools used: Claude (Anthropic) — for code structure, documentation, and test scaffolding.

---

## Quick Start

```bash
# Install dependencies
npm install

# Start the server (default port 3000)
npm start

# Development mode with auto-reload
npm run dev
```

Server starts at: `http://localhost:3000`

Change port via environment variable:
```bash
PORT=8080 npm start
```

---

## Part 1 — Rate-Limited API

### Rate Limiting Approach

**Fixed 1-minute window** per `user_id`.

- Window starts on the user's **first request**.
- Resets 60 seconds after the window started.
- Maximum **5 accepted requests per window**.
- Subsequent requests in the same window return `429`.
- Concurrency safety is achieved via a **per-user async lock** (a simple JS-level mutex). Concurrent requests for the same `user_id` are serialized so the counter never over-counts.

---

### Endpoints

#### `POST /request`

Accepts a request for a given user.

**Status code on success:** `201 Created`  
_(Chosen because a new rate-limit record is created or updated; it signals the request was ingested, not just received.)_

**Request body:**
```json
{
  "user_id": "alice",
  "payload": { "any": "json value here" }
}
```

**Success response (201):**
```json
{
  "status": "accepted",
  "message": "Request accepted successfully",
  "user_id": "alice",
  "accepted_in_current_window": 1,
  "remaining_in_window": 4
}
```

**Rate limited (429):**
```json
{
  "error": "Too Many Requests",
  "message": "Rate limit exceeded. Maximum 5 requests per user per 1-minute window.",
  "user_id": "alice",
  "accepted_in_current_window": 5,
  "remaining_in_window": 0
}
```

**Invalid input (400):**
```json
{
  "error": "Bad Request",
  "message": "Field 'user_id' is required and must be a non-empty string"
}
```

---

#### `GET /stats`

Returns per-user statistics.

**Response schema:**
```json
{
  "stats": {
    "alice": {
      "accepted_in_current_window": 3,
      "rejected_total": 2,
      "window_resets_in_seconds": 42
    },
    "bob": {
      "accepted_in_current_window": 0,
      "rejected_total": 0,
      "window_resets_in_seconds": 0
    }
  },
  "total_users_tracked": 2
}
```

**Field notes:**
- `accepted_in_current_window` — requests accepted in the active 1-minute window (resets to 0 when window expires)
- `rejected_total` — **cumulative** count of rejections across all windows since server start
- `window_resets_in_seconds` — seconds until the current window resets (0 if window already expired)

---

### curl Examples — Part 1

```bash
# Valid request
curl -X POST http://localhost:3000/request \
  -H "Content-Type: application/json" \
  -d '{"user_id": "alice", "payload": {"order": 123}}'

# Trigger rate limiting (run 6 times quickly)
for i in {1..6}; do
  curl -s -X POST http://localhost:3000/request \
    -H "Content-Type: application/json" \
    -d '{"user_id": "bob", "payload": '$i'}' | jq .status
done

# Get stats
curl http://localhost:3000/stats

# Invalid — missing user_id
curl -X POST http://localhost:3000/request \
  -H "Content-Type: application/json" \
  -d '{"payload": "hello"}'

# Invalid — empty user_id
curl -X POST http://localhost:3000/request \
  -H "Content-Type: application/json" \
  -d '{"user_id": "", "payload": "hello"}'
```

---

### Production Limitations (Part 1)

| Limitation | Detail |
|---|---|
| **Single instance only** | Rate limit state lives in-memory. Running multiple Node.js instances means each has its own counter — a user could make 5×N requests across N instances. Fix: use Redis with atomic `INCR` + `EXPIRE`. |
| **Restart loses state** | All windows and counters reset on server restart. Fix: persist to Redis or a DB. |
| **JS lock is in-process only** | The per-user async lock prevents race conditions within one process but offers no cross-process protection. Fix: distributed lock via Redis `SET NX PX`. |
| **Memory growth** | `userWindows` map grows unbounded over time. Fix: add a background job to evict entries whose windows have expired. |

---

## Part 2 — Product Catalog

### Data Model

Two separate in-memory maps:

```
products:     Map<id, ProductCore>
productMedia: Map<id, { imageUrls[], videoUrls[] }>
skuIndex:     Map<sku, id>
```

**ProductCore** (lightweight):
```
{ id, name, sku, image_count, video_count, thumbnail_url, created_at }
```

**Why the split?**

`GET /products` (list) reads **only `products` map** — it never touches `productMedia`. This means listing 20 products out of 1,000 (each with 10 images) loads exactly **20 core objects**, not 10,000 image URLs.

`GET /products/:id` (detail) merges both maps for the single requested product.

---

### Endpoints

#### `POST /products`

**Request body:**
```json
{
  "name": "Widget A",
  "sku": "SKU-001",
  "image_urls": [
    "https://cdn.example.com/products/sku-001/img-1.jpg",
    "https://cdn.example.com/products/sku-001/img-2.jpg"
  ],
  "video_urls": [
    "https://cdn.example.com/products/sku-001/demo.mp4"
  ]
}
```

**Success (201):** Returns the full created product including all media URLs and the assigned `id`.

**Duplicate SKU: `409 Conflict`**  
_(409 is preferred over 400 because the request itself is valid JSON — the conflict is a business rule, not a malformed request.)_

---

#### `GET /products`

List endpoint. Returns lightweight product cards — **no `image_urls` or `video_urls` arrays**.

**Query parameters:**

| Param | Default | Max | Description |
|---|---|---|---|
| `limit` | 20 | 100 | Number of products per page |
| `offset` | 0 | — | Number of products to skip |

**Response:**
```json
{
  "total": 42,
  "limit": 20,
  "offset": 0,
  "has_more": true,
  "products": [
    {
      "id": "uuid",
      "name": "Widget A",
      "sku": "SKU-001",
      "image_count": 2,
      "video_count": 1,
      "thumbnail_url": "https://cdn.example.com/products/sku-001/img-1.jpg",
      "created_at": "2024-01-01T00:00:00.000Z"
    }
  ]
}
```

---

#### `GET /products/:id`

Returns full product with all media.

```json
{
  "product": {
    "id": "uuid",
    "name": "Widget A",
    "sku": "SKU-001",
    "image_count": 2,
    "video_count": 1,
    "thumbnail_url": "https://cdn.example.com/...",
    "created_at": "2024-01-01T00:00:00.000Z",
    "image_urls": ["https://...", "https://..."],
    "video_urls": ["https://..."]
  }
}
```

**Unknown id → `404 Not Found`**

---

#### `POST /products/:id/media`

Append media to an existing product.

**Request body** (at least one array required and non-empty):
```json
{
  "image_urls": ["https://cdn.example.com/products/sku-001/img-3.jpg"],
  "video_urls": []
}
```

**Success (200):** Returns updated full product.  
**Unknown id → 404**  
**Empty body (no URLs) → 400**

---

### Validation Rules

| Rule | Detail |
|---|---|
| `name` and `sku` | Required, non-empty strings |
| URL protocol | Must be `http://` or `https://` |
| URL max length | 2048 characters |
| URLs per array per request | Max **20** |
| Duplicate SKU | Rejected with 409 |
| `image_urls` / `video_urls` type | Must be arrays if provided |

---

### curl Examples — Part 2

```bash
# Create a product
curl -X POST http://localhost:3000/products \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Widget A",
    "sku": "SKU-001",
    "image_urls": [
      "https://cdn.example.com/products/sku-001/img-1.jpg",
      "https://cdn.example.com/products/sku-001/img-2.jpg"
    ],
    "video_urls": ["https://cdn.example.com/products/sku-001/demo.mp4"]
  }'

# List products (default pagination)
curl "http://localhost:3000/products"

# List with pagination
curl "http://localhost:3000/products?limit=5&offset=10"

# Get product detail (replace UUID)
curl http://localhost:3000/products/<id>

# Add media to product
curl -X POST http://localhost:3000/products/<id>/media \
  -H "Content-Type: application/json" \
  -d '{"image_urls": ["https://cdn.example.com/products/sku-001/img-3.jpg"]}'

# Duplicate SKU — returns 409
curl -X POST http://localhost:3000/products \
  -H "Content-Type: application/json" \
  -d '{"name": "Widget B", "sku": "SKU-001"}'

# Invalid URL — returns 400
curl -X POST http://localhost:3000/products \
  -H "Content-Type: application/json" \
  -d '{"name": "Widget C", "sku": "SKU-999", "image_urls": ["not-a-url"]}'
```

---

### Seed Script (optional, for performance testing)

```bash
# Create 50 products quickly
for i in $(seq 1 50); do
  curl -s -X POST http://localhost:3000/products \
    -H "Content-Type: application/json" \
    -d "{
      \"name\": \"Product $i\",
      \"sku\": \"SKU-$(printf '%04d' $i)\",
      \"image_urls\": [
        \"https://cdn.example.com/products/sku-$i/img-1.jpg\",
        \"https://cdn.example.com/products/sku-$i/img-2.jpg\"
      ]
    }" > /dev/null
done
echo "Done seeding 50 products"
```

---

### Production Architecture (PostgreSQL + CDN)

With a real production setup:

**Storage:**
- Products table: `(id, name, sku, created_at)` with unique index on `sku`
- Media table: `(id, product_id, type ENUM('image','video'), url, position)` — separate table, foreign key to products
- List query: `SELECT p.id, p.name, p.sku, COUNT(m) ... GROUP BY p.id` — never fetches URL strings
- Detail query: `JOIN` with media table for single product

**CDN:**
- URLs stored as-is (pointing to CDN)
- `thumbnail_url` would be the CDN URL of the first image, with resizing params (e.g. `?w=300&h=300&fit=crop`)
- For uploads: pre-signed S3/GCS URLs; client uploads directly, then POSTs the resulting URL to our API

**What would change:**
- Pagination via cursor (keyset) instead of offset for large datasets
- Full-text search index on `name` and `sku`
- Redis cache for popular product detail pages

---

## Running Tests

```bash
# Start server in one terminal
npm start

# Run tests in another terminal
npm test
```

Tests cover: valid/invalid inputs, rate limiting, concurrency (10 parallel requests), pagination, media append, 404/409 cases.

---

## Project Structure

```
source-asia-backend/
├── src/
│   ├── index.js                    # Express app entry point
│   ├── routes/
│   │   ├── rateLimiter.js          # POST /request, GET /stats
│   │   └── products.js             # Product CRUD endpoints
│   ├── store/
│   │   ├── rateLimiterStore.js     # In-memory rate limit state + locking
│   │   └── productStore.js         # In-memory product + media storage
│   └── validators/
│       └── urlValidator.js         # URL validation logic
├── tests/
│   └── test.js                     # Automated tests
├── package.json
└── README.md
```
