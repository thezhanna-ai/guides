"""Regression: retired advertising must never return through a build or template."""
import importlib.util
import unittest
from pathlib import Path
from no_ads import assert_no_ads
ROOT = Path(__file__).resolve().parents[1]

class AdvertisingRetirementTest(unittest.TestCase):
    def test_published_pages_and_templates_have_no_retired_advertising(self):
        pages = [ROOT/'index.html', *ROOT.glob('claude-ai/*/index.html'),
                 ROOT/'claude-ai/runway-iz-claude/podklyuchenie.html',
                 *ROOT.glob('scripts/shablon_*.html')]
        for page in pages:
            with self.subTest(page=str(page.relative_to(ROOT))):
                assert_no_ads(self, page.read_text())

    def test_build_keeps_the_homepage_ad_free(self):
        spec = importlib.util.spec_from_file_location('no_ads_generator', ROOT/'scripts/sobrat_glavnuyu.py')
        g = importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
        built = g.sobrat_stranicu()
        assert_no_ads(self, built)
        self.assertEqual(built,(ROOT/'index.html').read_text())

    def test_guard_rejects_reintroduced_ads_but_allows_source_attribution(self):
        examples = ['<section class="cta"><h2>Что можно делать с нейросетями, если не знаешь кода?</h2></section>', '<p class="ad-disclosure">Реклама</p>', '<div class="night-ad-top"></div>',
                    '<a data-partner="zapis" href="#">Анкета</a>',
                    '<a href="https://theivansergeev.com/koncentrat/?gcpc=16fff">Открыть</a>',
                    '<script>const retired = "2Vtzqwfc8iA"</script>']
        for source in examples:
            with self.subTest(source=source), self.assertRaises(AssertionError):
                assert_no_ads(self,source)
        assert_no_ads(self,'<a href="https://theivansergeev.com/">Автор исходной инструкции</a>')
