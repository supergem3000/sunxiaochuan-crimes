# 川罪录

孙笑川都干了哪些坏事？

一个基于 GitHub Actions + GitHub Copilot CLI + GitHub Pages 自动采集热搜、筛选整理并持续更新的静态展示站。

- **在线查看**：https://supergem3000.github.io/sunxiaochuan-crimes/

## 工作原理

整个项目零服务器、零后端，完全靠三条 GitHub Actions 流水线驱动：

1. **热搜采集**（`.github/workflows/fetch-news.yml`）
   - 每小时运行 `scripts/fetch_news.py`，抓取百度实时热搜榜前 50 条，按北京时间最近 3 个自然日去重并写入 `data/news/YYYY-MM-DD.json`。
2. **罪证生成与索引构建**（`.github/workflows/generate-crimes.yml`）
   - 每 4 小时运行 `scripts/generate_crimes.py`，调用 GitHub Copilot CLI 对近两天未处理的热搜进行筛选与一句话改写，写入 `data/crimes/YYYY-MM-DD.json`，并在 `data/processed/YYYY-MM-DD.json` 记录已处理标题以避免重复消耗额度。
   - 紧接着运行 `scripts/build_index.py`，生成精简日期索引 `data/manifest.json`（仅记录总数、更新时间与每日条数，不复制正文）。
3. **自动部署展示页**（`.github/workflows/deploy-pages.yml`）
   - 在前端文件变更或 `generate-crimes.yml` 运行成功后自动触发，将 `index.html`、`assets/`、`data/manifest.json` 和 `data/crimes/` 打包发布至 GitHub Pages。
