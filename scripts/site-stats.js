/**
 * 构建期生成 public/site-stats.json —— 侧栏「网站信息」小组件的数据源。
 *
 * 本文件由 blog 仓 .gitea/workflows/demo.yaml 同步到 /root/hexo/scripts/，
 * 再经 /root/hexo 的 git push -f 进入 GitHub Actions 构建。
 * 数据直接取自 Hexo locals（site.posts），不读取任何 JSON 构建产物。
 *
 * 字数口径复刻 hexo-generator-json-content 的 minify()：
 *   stripHTML(post.content).trim().replace(/\s+/g, ' ') 后去空白，
 *   按 JS String.length（UTF-16 码元）计数，与线上 1,247,486 字一致。
 * future:false 由 post.published 过滤未发布文章。
 *
 * 容错：任一环节异常则返回空 generator，不阻断 hexo g 与 gh-pages 部署；
 * 此时 widget 由 sitemap / HTML 内嵌快照兜底。
 */
"use strict";

const { stripHTML } = require("hexo-util");

const SINCE = "2019-07-10";

function minify(str) {
  return stripHTML(str || "").trim().replace(/\s+/g, " ");
}

function cstDate(iso) {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function nowCst() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 19) + "+08:00";
}

hexo.extend.generator.register("site-stats", function (site) {
  try {
    const posts = site.posts.filter((p) => p.published);
    let words = 0;
    let latest = "";

    posts.forEach((p) => {
      words += minify(p.content).replace(/\s/g, "").length;
      const d = p.updated || p.date;
      if (!d) return;
      const iso = typeof d.toISOString === "function" ? d.toISOString() : new Date(d).toISOString();
      if (iso > latest) latest = iso;
    });

    const stats = {
      posts: posts.length,
      words,
      updated: latest ? cstDate(latest) : "",
      categories: site.categories.length,
      tags: site.tags.length,
      since: SINCE,
      generated_at: nowCst(),
      source: "hexo locals (site.posts)",
      word_count_rule: "utf16-units, strip-js-whitespace, stripHTML(post.content)",
    };

    console.log("site-stats:", JSON.stringify(stats));
    return { path: "site-stats.json", data: JSON.stringify(stats, null, 2) + "\n" };
  } catch (error) {
    console.log("site-stats: 生成失败，跳过:", error.message);
    return {};
  }
});
