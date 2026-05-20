/**
 * Product Catalog Store
 *
 * Data model (in-memory):
 *
 * products: Map<id, ProductCore>
 *   ProductCore = { id, name, sku, imageCount, videoCount, thumbnailUrl, createdAt }
 *
 * productMedia: Map<id, { imageUrls: string[], videoUrls: string[] }>
 *
 * skuIndex: Map<sku, id>  — for fast duplicate SKU checks
 *
 * Why split?
 *   GET /products (list) only reads ProductCore — never touches productMedia.
 *   GET /products/:id (detail) reads both.
 *   This means listing 1,000 products with 10 images each never loads
 *   the 10,000 image URLs. Only the detail endpoint does.
 */

const { v4: uuidv4 } = require("uuid");

const products = new Map();      // id -> ProductCore
const productMedia = new Map();  // id -> { imageUrls, videoUrls }
const skuIndex = new Map();      // sku -> id

/**
 * Create a new product.
 * Returns the full product object (core + media).
 */
function createProduct({ name, sku, image_urls = [], video_urls = [] }) {
  const id = uuidv4();
  const createdAt = new Date().toISOString();

  const core = {
    id,
    name,
    sku,
    image_count: image_urls.length,
    video_count: video_urls.length,
    thumbnail_url: image_urls[0] || null,
    created_at: createdAt,
  };

  const media = {
    image_urls: [...image_urls],
    video_urls: [...video_urls],
  };

  products.set(id, core);
  productMedia.set(id, media);
  skuIndex.set(sku, id);

  return { ...core, image_urls: media.image_urls, video_urls: media.video_urls };
}

/**
 * Check if a SKU already exists.
 */
function skuExists(sku) {
  return skuIndex.has(sku);
}

/**
 * Get paginated list of products (lightweight — no media arrays).
 * Supports limit/offset pagination.
 */
function listProducts({ limit = 20, offset = 0 }) {
  const allCores = Array.from(products.values());
  const total = allCores.length;

  // Sort by createdAt descending (newest first)
  allCores.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const page = allCores.slice(offset, offset + limit);

  return { total, limit, offset, products: page };
}

/**
 * Get full product by ID (core + media).
 * Returns null if not found.
 */
function getProductById(id) {
  const core = products.get(id);
  if (!core) return null;

  const media = productMedia.get(id);
  return { ...core, image_urls: media.image_urls, video_urls: media.video_urls };
}

/**
 * Append new media URLs to an existing product.
 * Returns updated full product or null if not found.
 */
function appendMedia(id, { image_urls = [], video_urls = [] }) {
  const core = products.get(id);
  if (!core) return null;

  const media = productMedia.get(id);

  media.image_urls.push(...image_urls);
  media.video_urls.push(...video_urls);

  // Update counts and thumbnail on core
  core.image_count = media.image_urls.length;
  core.video_count = media.video_urls.length;
  if (!core.thumbnail_url && media.image_urls.length > 0) {
    core.thumbnail_url = media.image_urls[0];
  }

  return { ...core, image_urls: media.image_urls, video_urls: media.video_urls };
}

module.exports = { createProduct, skuExists, listProducts, getProductById, appendMedia };
