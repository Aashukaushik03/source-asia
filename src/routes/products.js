const express = require("express");
const router = express.Router();
const {
  createProduct,
  skuExists,
  listProducts,
  getProductById,
  appendMedia,
} = require("../store/productStore");
const { validateUrlArray } = require("../validators/urlValidator");

/**
 * POST /products
 *
 * Body: { name, sku, image_urls?, video_urls? }
 * Success: 201 Created with full product
 * Duplicate SKU: 409 Conflict
 * Validation failure: 400 Bad Request
 */
router.post("/", (req, res) => {
  const { name, sku, image_urls = [], video_urls = [] } = req.body;

  // Validate required fields
  if (!name || typeof name !== "string" || name.trim() === "") {
    return res.status(400).json({
      error: "Bad Request",
      message: "Field 'name' is required and must be a non-empty string",
    });
  }

  if (!sku || typeof sku !== "string" || sku.trim() === "") {
    return res.status(400).json({
      error: "Bad Request",
      message: "Field 'sku' is required and must be a non-empty string",
    });
  }

  // Check duplicate SKU
  if (skuExists(sku.trim())) {
    return res.status(409).json({
      error: "Conflict",
      message: `A product with SKU '${sku.trim()}' already exists`,
    });
  }

  // Validate image_urls
  if (image_urls.length > 0) {
    const imgValidation = validateUrlArray(image_urls, "image_urls");
    if (!imgValidation.valid) {
      return res.status(400).json({ error: "Bad Request", message: imgValidation.error });
    }
  } else if (!Array.isArray(image_urls)) {
    return res.status(400).json({ error: "Bad Request", message: "image_urls must be an array" });
  }

  // Validate video_urls
  if (video_urls.length > 0) {
    const vidValidation = validateUrlArray(video_urls, "video_urls");
    if (!vidValidation.valid) {
      return res.status(400).json({ error: "Bad Request", message: vidValidation.error });
    }
  } else if (!Array.isArray(video_urls)) {
    return res.status(400).json({ error: "Bad Request", message: "video_urls must be an array" });
  }

  const product = createProduct({
    name: name.trim(),
    sku: sku.trim(),
    image_urls,
    video_urls,
  });

  return res.status(201).json({ product });
});

/**
 * GET /products
 *
 * Query params: limit (default 20, max 100), offset (default 0)
 * Returns lightweight list — NO image_urls/video_urls arrays.
 * Only: id, name, sku, image_count, video_count, thumbnail_url, created_at
 */
router.get("/", (req, res) => {
  let limit = parseInt(req.query.limit) || 20;
  let offset = parseInt(req.query.offset) || 0;

  // Enforce max limit
  if (limit > 100) limit = 100;
  if (limit < 1) limit = 1;
  if (offset < 0) offset = 0;

  const result = listProducts({ limit, offset });

  return res.status(200).json({
    total: result.total,
    limit: result.limit,
    offset: result.offset,
    has_more: offset + limit < result.total,
    products: result.products,
  });
});

/**
 * GET /products/:id
 *
 * Returns full product with all image_urls and video_urls.
 * 404 if not found.
 */
router.get("/:id", (req, res) => {
  const product = getProductById(req.params.id);

  if (!product) {
    return res.status(404).json({
      error: "Not Found",
      message: `Product with id '${req.params.id}' does not exist`,
    });
  }

  return res.status(200).json({ product });
});

/**
 * POST /products/:id/media
 *
 * Body: { image_urls?, video_urls? }
 * At least one of the arrays must be present and non-empty.
 * Appends URLs to the existing product.
 * 404 if product not found.
 * 400 if no valid URLs provided.
 */
router.post("/:id/media", (req, res) => {
  const { image_urls = [], video_urls = [] } = req.body;

  // At least one array must have content
  if (
    (!Array.isArray(image_urls) || image_urls.length === 0) &&
    (!Array.isArray(video_urls) || video_urls.length === 0)
  ) {
    return res.status(400).json({
      error: "Bad Request",
      message:
        "At least one of 'image_urls' or 'video_urls' must be provided and non-empty",
    });
  }

  // Validate image_urls
  if (Array.isArray(image_urls) && image_urls.length > 0) {
    const imgValidation = validateUrlArray(image_urls, "image_urls");
    if (!imgValidation.valid) {
      return res.status(400).json({ error: "Bad Request", message: imgValidation.error });
    }
  }

  // Validate video_urls
  if (Array.isArray(video_urls) && video_urls.length > 0) {
    const vidValidation = validateUrlArray(video_urls, "video_urls");
    if (!vidValidation.valid) {
      return res.status(400).json({ error: "Bad Request", message: vidValidation.error });
    }
  }

  const product = appendMedia(req.params.id, { image_urls, video_urls });

  if (!product) {
    return res.status(404).json({
      error: "Not Found",
      message: `Product with id '${req.params.id}' does not exist`,
    });
  }

  return res.status(200).json({
    message: "Media appended successfully",
    product,
  });
});

module.exports = router;
