/* global hexo */
"use strict";

// 按文件内容生成版本号，用于给静态资源加缓存指纹。
// GitHub Pages 对带 query 的资源返回 immutable/max-age=1y，
// 沿用主题版本号会让改动后的脚本永远命中旧缓存，所以这里改用内容哈希。
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

hexo.extend.helper.register("stellar_file_version", function(relativePath) {
  const clean = String(relativePath || "").replace(/^\/+/, "").split("?")[0];
  if (!clean) return "";
  const file = path.join(hexo.theme_dir, "source", clean);
  try {
    return createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 10);
  } catch (e) {
    return String(Date.now()).slice(-10);
  }
});
