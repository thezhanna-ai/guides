"""Проверка завершённого размещения на сайте и в шаблонах."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


class RetiredAdsTest(unittest.TestCase):
    def test_site_and_templates_exclude_retired_creatives(self):
        pages = [ROOT / "index.html", *(ROOT / "claude-ai").rglob("*.html"),
                 *(ROOT / "scripts").glob("*.html")]
        for page in pages:
            with self.subTest(page=page):
                html = page.read_text()
                for marker in ("2Vtzqwfc8iA", "2VtzqvBca1C", "<!-- night-ad-top:start -->"):
                    self.assertNotIn(marker, html)


if __name__ == "__main__":
    unittest.main()
