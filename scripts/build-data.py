#!/usr/bin/env python3
"""
build-data.py — 从 wiki/ 生成前端所需的 JSON 数据文件

参照 ~/buffet/code/web/scripts/build-data.py 架构，适配命理知识库。
"""

import json
import os
import re
import shutil
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # code/web/
PROJECT_DIR = BASE_DIR.parent.parent                # baziMingli/
WIKI_DIR = PROJECT_DIR / "wiki"
PUBLIC_DATA = BASE_DIR / "public" / "data"

# 页面类型 → 分类名映射
TYPE_TO_CATEGORY = {
    "classic": "经典典籍",
    "concept": "命理概念",
    "person": "命理人物",
    "school": "命理学派",
    "insight": "交叉分析",
    "index": "索引",
}

# 语义色（用于前端图谱）
TYPE_COLORS = {
    "concept": "#8B5CF6",   # 紫
    "classic": "#C5603A",   # 砖红
    "person": "#D4A017",    # 金
    "school": "#4A9E6E",    # 绿
    "insight": "#5B8DB8",   # 蓝
}

def parse_frontmatter(text: str) -> tuple[dict, str]:
    """解析 YAML frontmatter。不依赖 gray-matter，直接字符串分割。"""
    fm = {}
    body = text
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) >= 3:
            fm_text = parts[1].strip()
            body = parts[2].strip()
            for line in fm_text.split("\n"):
                line = line.strip()
                if ":" in line:
                    key, _, val = line.partition(":")
                    key = key.strip()
                    val = val.strip().strip('"').strip("'")
                    # 处理列表
                    if val.startswith("[") and val.endswith("]"):
                        val = [v.strip().strip('"').strip("'") for v in val[1:-1].split(",") if v.strip()]
                    fm[key] = val
    return fm, body


def extract_wikilinks(text: str) -> list[str]:
    """从文本中提取所有 [[双向链接]] 的目标"""
    return re.findall(r'\[\[([^\]]+)\]\]', text)


def calculate_neighbors(all_pages: dict, current_title: str) -> list[str]:
    """从图谱中计算当前页面的邻居列表"""
    neighbors = []
    for page_title, page_data in all_pages.items():
        if page_title == current_title:
            continue
        page_links = page_data.get("links", [])
        if current_title in page_links:
            neighbors.append(page_title)
    return neighbors


def build():
    print("🔨 build-data.py — 命理知识库数据构建")
    print(f"   WIKI_DIR: {WIKI_DIR}")
    print(f"   OUTPUT:   {PUBLIC_DATA}")

    PUBLIC_DATA.mkdir(parents=True, exist_ok=True)
    (PUBLIC_DATA / "pages").mkdir(exist_ok=True)
    (PUBLIC_DATA / "raw").mkdir(exist_ok=True)

    wiki_index = []
    nodes = []
    edges = []
    edge_set = set()
    search_index = []
    title_set = set()
    node_id_map = {}  # title → node_id

    # 扫描 wiki/ 下所有 .md 文件
    md_files = sorted(WIKI_DIR.rglob("*.md"))

    for fpath in md_files:
        rel = fpath.relative_to(WIKI_DIR)
        parts = rel.parts

        if parts[0] in ("SCHEMA.md", "README.md", "index.md", "log.md"):
            continue
        if len(parts) < 2:
            continue

        category = parts[0]  # concepts, classics, people, schools, insights
        filename = parts[-1]
        slug = filename.replace(".md", "")

        text = fpath.read_text(encoding="utf-8")
        fm, body = parse_frontmatter(text)

        title = fm.get("title", slug)
        page_type = fm.get("type", category.rstrip("s"))
        date_str = str(fm.get("date", ""))
        source = fm.get("source", "")
        tags = fm.get("tags", [])
        if isinstance(tags, str):
            tags = [tags]

        # 正文摘要（前200字）
        body_clean = re.sub(r'[#*\[\]>\-`|]', '', body)
        body_clean = re.sub(r'\s+', ' ', body_clean).strip()
        summary = body_clean[:200]

        # 提取 [[双向链接]]
        links = extract_wikilinks(body)
        unique_links = list(dict.fromkeys(links))  # 去重保序

        # 计算邻居（需要两遍，这里先用 links）
        neighbors = []

        entry = {
            "title": title,
            "type": page_type,
            "category": category,
            "slug": slug,
            "path": f"wiki/{rel}",
            "date": date_str,
            "source": source,
            "tags": tags,
            "summary": summary,
            "links": unique_links,
            "category_name": TYPE_TO_CATEGORY.get(page_type, category),
        }
        wiki_index.append(entry)

        # 搜索索引
        search_index.append({
            "title": title,
            "type": page_type,
            "category": category,
            "slug": slug,
            "path": f"/page/{category}/{slug}",
            "summary": summary,
            "tags": tags,
            "links": unique_links,
        })

        # 图谱节点
        node_id = f"{category}/{slug}"
        node_id_map[title] = node_id
        nodes.append({
            "id": node_id,
            "title": title,
            "type": page_type,
            "category": category,
            "color": TYPE_COLORS.get(page_type, "#999"),
            "path": f"/page/{category}/{slug}",
        })

        # 标记已有 title
        title_set.add(title)

        # 复制 pages 到 public/data/pages/
        dest = PUBLIC_DATA / "pages" / filename
        dest.write_text(text, encoding="utf-8")

    # 第二遍：计算边（基于 [[链接]]）
    for entry in wiki_index:
        source_title = entry["title"]
        source_id = node_id_map.get(source_title, "")
        for link_target in entry.get("links", []):
            if link_target in node_id_map and link_target != source_title:
                target_id = node_id_map[link_target]
                edge_key = tuple(sorted([source_id, target_id]))
                if edge_key not in edge_set:
                    edge_set.add(edge_key)
                    edges.append({
                        "source": source_id,
                        "target": target_id,
                    })

    # 补充计算邻居
    all_pages_map = {e["title"]: e for e in wiki_index}
    for entry in wiki_index:
        entry["neighbors"] = calculate_neighbors(all_pages_map, entry["title"])

    # 写 JSON
    graph = {"nodes": nodes, "edges": edges}

    (PUBLIC_DATA / "wiki-index.json").write_text(
        json.dumps(wiki_index, ensure_ascii=False, indent=2), encoding="utf-8")
    (PUBLIC_DATA / "graph.json").write_text(
        json.dumps(graph, ensure_ascii=False, indent=2), encoding="utf-8")
    (PUBLIC_DATA / "search-index.json").write_text(
        json.dumps(search_index, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n✅ 完成！")
    print(f"   页面总数: {len(wiki_index)}")
    print(f"   图谱节点: {len(nodes)}")
    print(f"   图谱边数: {len(edges)}")
    print(f"   输出目录: {PUBLIC_DATA}")

    # 按分类统计
    from collections import Counter
    cat_counts = Counter(e["category"] for e in wiki_index)
    for cat, count in sorted(cat_counts.items()):
        print(f"     {cat}: {count}")


if __name__ == "__main__":
    build()
