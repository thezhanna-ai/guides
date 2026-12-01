"""The contents list is an independent, keyboard-reachable native scroller."""
import importlib.util
import json
from pathlib import Path
import unittest
from bs4 import BeautifulSoup

ROOT=Path(__file__).resolve().parents[1]
class TocScrollTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec=importlib.util.spec_from_file_location('toc_builder',ROOT/'scripts/sobrat_glavnuyu.py')
        cls.g=importlib.util.module_from_spec(spec);spec.loader.exec_module(cls.g)

    def test_quality_updates_serialized_and_marked_pages_in_place(self):
        for block in ['<style id="guide-quality">old</style>',
                      '<!-- quality:start --><style id="guide-quality">old</style><!-- quality:end -->',
                      '<link rel="stylesheet" href="../../assets/quality.css">']:
            source='<head>'+block+'<style id="article">keep</style></head><nav class="toc"><a href="#s">Section</a></nav>'
            with self.subTest(block=block):
                built=self.g.dobavit_quality(source)
                page=BeautifulSoup(built,'html.parser')
                self.assertEqual(len(page.select('#guide-quality')),1)
                self.assertIn('overscroll-behavior-y: contain',page.select_one('#guide-quality').get_text())
                self.assertEqual(page.select_one('.toc').get('tabindex'),'0')
                self.assertIn('<style id="article">keep</style>',built)
                self.assertEqual(self.g.dobavit_quality(built),built)

    def test_all_published_contents_receive_the_common_scroller(self):
        articles=json.loads((ROOT/'data/statyi.json').read_text())['statyi']
        for row in articles:
            if row['status']!='live':continue
            source=(ROOT/'claude-ai'/row['slug']/'index.html').read_text()
            page=BeautifulSoup(source,'html.parser')
            with self.subTest(slug=row['slug']):
                self.assertEqual(page.select_one('.toc').get('tabindex'),'0')
                self.assertIn('overscroll-behavior-y: contain',page.select_one('#guide-quality').get_text())
                self.assertNotIn('let expectedToc = null;',source)
