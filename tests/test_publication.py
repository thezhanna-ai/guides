"""Проверка всех страниц публикационной ветки без запуска браузера."""
import base64
import json
import re
import subprocess
import unittest
from urllib.parse import parse_qs, unquote, urlsplit

from test_site import ImageDocument, ROOT


class PublicationTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry = json.loads((ROOT / "data/statyi.json").read_text())["statyi"]
        cls.covers = json.loads((ROOT / "data/OBLOZHKI.json").read_text())
        # 29 оформленных статей, главная и три черновика проверяются отдельно
        cls.pages = [ROOT / "index.html", ROOT / "politika/index.html"] + [
            ROOT / "claude-ai" / article["slug"] / "index.html"
            for article in cls.registry
        ]
        cls.docs = {page: ImageDocument(page.read_text()) for page in cls.pages}

    def local_target(self, page, url):
        parsed = urlsplit(url)
        if parsed.netloc and parsed.netloc != "pronovoe.com":
            return None
        if parsed.scheme and parsed.scheme not in {"http", "https"}:
            return None
        path = unquote(parsed.path)
        target = (ROOT / path.lstrip("/") if path.startswith("/") else page.parent / path) if path else page
        target = target.resolve()
        self.assertTrue(target.is_relative_to(ROOT.resolve()), url)
        return target / "index.html" if target.is_dir() else target

    def test_scope_includes_all_29_covers_home_and_draft(self):
        ready = {a["slug"] for a in self.registry if a["status"] in {"live", "gotova"} and not a.get("seriya")}
        self.assertTrue(ready)
        optional_without_cover = {a["slug"] for a in self.registry
                                  if a.get("oblozhka") is False and a["slug"] not in self.covers}
        self.assertEqual(set(self.covers), (ready | {a["slug"] for a in self.registry
                                                  if a.get("seriya") == "Промпты для картинок в ChatGPT" or a.get("oblozhka")}) - optional_without_cover)
        self.assertEqual(len(self.pages), 2 + len(self.registry))
        self.assertEqual(len(set(self.pages)), len(self.pages))

    def test_every_live_article_has_an_image_cover_in_catalog_and_article(self):
        from bs4 import BeautifulSoup
        home = BeautifulSoup((ROOT / 'index.html').read_text(), 'html.parser')
        for article in self.registry:
            if article['status'] != 'live':
                continue
            slug = article['slug']
            with self.subTest(slug=slug):
                self.assertTrue(slug in self.covers, 'Живая статья без обложки: ' + slug)
                cover = self.covers[slug]
                self.assertTrue((ROOT / cover['image']).is_file())
                card = home.select_one(f'.guide-link[href="claude-ai/{slug}/"]')
                self.assertIsNotNone(card.select_one('img.guide-cover'))
                self.assertIsNone(card.select_one('.guide-placeholder'))
                page = BeautifulSoup((ROOT / f'claude-ai/{slug}/index.html').read_text(), 'html.parser')
                reading = json.loads((ROOT / 'data/reading-images.json').read_text())['images'].get(cover['image'], {})
                paths = {ROOT / cover['image'], ROOT / reading.get('native_reading_path', cover['image'])}
                actual = [self.local_target(ROOT / f'claude-ai/{slug}/index.html', n.get('src', '')) for n in page.select('img[src]')]
                if slug in {'sbor-tem-s-rynka', 'chatgpt-work-codex'}:
                    self.assertEqual(sum(target in paths for target in actual), 1, 'Нужна одна обложка в статье')

    def test_all_internal_links_and_cross_page_fragments_exist(self):
        for page, doc in self.docs.items():
            for link in doc.root.all(tag="a"):
                with self.subTest(page=str(page.relative_to(ROOT)), href=link.attrs.get("href")):
                    href = link.attrs.get("href", "")
                    self.assertTrue(href.strip(), "Пустая ссылка")
                    target = self.local_target(page, href)
                    if target is None:
                        continue
                    self.assertTrue(target.is_file(), href)
                    fragment = unquote(urlsplit(href).fragment)
                    if fragment:
                        destination = self.docs.get(target) or ImageDocument(target.read_text())
                        self.assertIn(fragment, {n.attrs.get("id") for n in destination.root.all()}, href)

    def test_every_image_has_a_file_or_valid_embedded_data_and_scene_alt(self):
        for page, doc in self.docs.items():
            for image in doc.root.all(tag="img"):
                src = image.attrs.get("src", "")
                with self.subTest(page=str(page.relative_to(ROOT)), src=src[:100]):
                    if not src:
                        # Пустой img существует только в viewer, который копирует src и alt
                        parent = image.parent
                        while parent and "viewer" not in parent.attrs.get("class", "").split():
                            parent = parent.parent
                        self.assertIsNotNone(parent, "Изображение без src вне увеличителя")
                        continue
                    alt = image.attrs.get("alt", "").strip()
                    self.assertTrue(alt)
                    self.assertNotRegex(alt.lower(), r"^(image|screenshot|картинка|скриншот|обложка)\s*\d*$")
                    if src.startswith("data:"):
                        header, payload = src.split(",", 1)
                        self.assertIn(";base64", header)
                        self.assertTrue(base64.b64decode(payload, validate=True))
                    else:
                        target = self.local_target(page, src)
                        self.assertIsNotNone(target, "Внешняя картинка требует отдельной проверки")
                        self.assertTrue(target.is_file(), src)
                        self.assertGreater(target.stat().st_size, 0)

    def test_video_files_posters_and_local_resources_exist(self):
        for page, doc in self.docs.items():
            for node in doc.root.all():
                keys = {"video": ("src", "poster"), "source": ("src",), "script": ("src",), "link": ("href",)}.get(node.tag, ())
                for key in keys:
                    if node.attrs.get(key):
                        target = self.local_target(page, node.attrs[key])
                        if target is not None:
                            with self.subTest(page=str(page.relative_to(ROOT)), resource=node.attrs[key]):
                                self.assertTrue(target.is_file())
                                self.assertGreater(target.stat().st_size, 0)

    def test_copy_and_zoom_buttons_have_existing_content_targets(self):
        for page, doc in self.docs.items():
            nodes = doc.root.all()
            ids = {n.attrs.get("id"): n for n in nodes if n.attrs.get("id")}
            for button in doc.root.all(tag="button"):
                classes = set(button.attrs.get("class", "").split())
                with self.subTest(page=str(page.relative_to(ROOT)), button=button.attrs):
                    target = button.attrs.get("data-copy-target") or button.attrs.get("data-copy")
                    if target:
                        self.assertIn(target, ids)
                        self.assertTrue(ids[target].text_content().strip())
                    elif classes & {"copy", "copy-button"}:
                        candidates = button.parent.all(tag="pre") + button.parent.all(tag="code") + button.parent.all(klass="txt")
                        self.assertTrue(any(n.text_content().strip() for n in candidates))
                    elif 'data-cookie-settings' in button.attrs:
                        self.assertEqual(button.text_content(), 'Настройки аналитики')
                        self.assertIn('cookie-banner', ids)
                    elif button.attrs.get('id') in {'cookie-accept', 'cookie-decline'}:
                        self.assertIn('cookie-banner', ids)
                        self.assertTrue(button.text_content().strip())
                    elif "zoom" in classes:
                        self.assertEqual(len(button.parent.all(tag="img")), 1)
                    elif "viewer-size" in classes:
                        viewer = button.parent
                        while viewer and "viewer" not in viewer.attrs.get("class", "").split():
                            viewer = viewer.parent
                        self.assertIsNotNone(viewer)
                        self.assertEqual(button.attrs.get("aria-pressed"), "false")
                        self.assertTrue(button.text_content().strip())
                    elif "checklist-copy" in classes:
                        expected = 7 if page.parent.name == "prompt-master-uluchshitel-promptov" else 3
                        self.assertEqual(len(button.parent.parent.all(tag="li")), expected)
                    elif "tag-btn" in classes:
                        options = {option.attrs.get("value") for option in doc.root.all(tag="option")}
                        self.assertIn(button.attrs.get("data-filter"), options)
                        self.assertIn(button.attrs.get("aria-pressed"), {"true", "false"})
                        self.assertTrue(button.text_content().strip())
                    else:
                        self.assertTrue(classes & {"theme-toggle", "viewer-close", "search-go"}, "Неизвестный тип кнопки")

    def test_retired_partner_ctas_are_absent(self):
        from no_ads import assert_no_ads
        for page in ROOT.glob('claude-ai/*/index.html'):
            with self.subTest(page=page.parent.name):
                assert_no_ads(self, page.read_text())

    def test_svyaz_has_no_retired_cta_and_no_foreign_author_in_text(self):
        from no_ads import assert_no_ads
        from bs4 import BeautifulSoup
        source = (ROOT / 'claude-ai/chatgpt-composio-prilozheniya/index.html').read_text()
        assert_no_ads(self, source)
        page = BeautifulSoup(source, 'html.parser')
        self.assertNotRegex(str(page.select_one('main')).lower(),
                            r'иван|theivansergeev|источник-ролик')
        self.assertFalse(any('noindex' in n.get('content', '').lower()
                             for n in page.select('meta[name=robots]')))

    def test_all_inline_javascript_parses_in_node(self):
        scripts = []
        for page in self.pages:
            for attrs, body in re.findall(r"<script\b([^>]*)>(.*?)</script>", page.read_text(), re.S | re.I):
                if "application/ld+json" in attrs:
                    json.loads(body)
                elif "src=" not in attrs:
                    scripts.append({"filename": str(page.relative_to(ROOT)), "body": body})
        result = subprocess.run([
            "node", "-e",
            "const vm=require('node:vm'),fs=require('node:fs');"
            "for(const s of JSON.parse(fs.readFileSync(0,'utf8')))new vm.Script(s.body,{filename:s.filename});"
        ], input=json.dumps(scripts), text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
