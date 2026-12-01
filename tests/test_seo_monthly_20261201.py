"""Regressions confirmed by the December audit; retired ads must stay absent."""
import json,re,unittest,importlib.util
from pathlib import Path
from bs4 import BeautifulSoup
ROOT=Path(__file__).resolve().parents[1]
class MonthlySeoAudit(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.pages=[ROOT/'claude-ai'/r['slug']/'index.html' for r in json.loads((ROOT/'data/statyi.json').read_text())['statyi'] if r['status']=='live' and not r.get('noindex_reason')]
 def test_no_toc_targets_removed_advertising_sections(self):
  for p in self.pages:
   s=BeautifulSoup(p.read_text(),'html.parser');ids={x['id'] for x in s.select('[id]')}
   for a in s.select('a[href^="#"]'):
    if len(a['href'])>1:
     with self.subTest(page=p.parent.name,href=a['href']):self.assertIn(a['href'][1:],ids)
 def test_all_article_authors_agree(self):
  for p in self.pages:
   s=BeautifulSoup(p.read_text(),'html.parser');primary=next(x for x in json.loads(s.select_one('#seo-schema').get_text())['@graph'] if x.get('@type')=='Article')
   for n in s.select('script[type="application/ld+json"]'):
    obj=json.loads(n.get_text())
    for item in obj.get('@graph',[obj]):
     if item.get('@type')=='Article' and item.get('author'):
      with self.subTest(page=p.parent.name):self.assertEqual(item['author'],primary['author'])
 def test_intro_punctuation_and_static_image_dimensions(self):
  spec=importlib.util.spec_from_file_location('monthly_generator',ROOT/'scripts/sobrat_glavnuyu.py');g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
  for p in self.pages:
   raw=p.read_text();s=BeautifulSoup(raw,'html.parser')
   with self.subTest(page=p.parent.name):self.assertRegex(g.seo_plain(g.seo_intro(raw)[2]),r'[.!?…][»”"\']?$')
   for im in s.select('img[src]'):
    if im.get('src'):
     with self.subTest(page=p.parent.name,image=im['src']):self.assertTrue(im.get('width') and im.get('height'))
 def test_critical_background_preserves_image_and_ad_free_rendering(self):
  import base64
  raw=(ROOT/'index.html').read_text()
  payload=re.search(r'--hero-background: url\("data:image/webp;base64,([^"\)]+)"\)',raw)
  self.assertIsNotNone(payload)
  self.assertEqual(base64.b64decode(payload[1]),(ROOT/'assets/glavnaya/hero-fon.webp').read_bytes())
  self.assertEqual(raw.count('background: var(--hero-background)'),2)
  for p in [ROOT/'index.html',ROOT/'scripts/shablon_glavnoy.html']:
   self.assertFalse(BeautifulSoup(p.read_text(),'html.parser').select('.night-ad-top,.ad-disclosure'))
