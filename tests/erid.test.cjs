// Use the same stdlib HTML parser approach as the catalog's Node fixtures.
// This handles unquoted attributes, entities and > inside quoted values.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const test = require('node:test');
const root = path.resolve(__dirname, '..');
const parser = `import json,sys
from html.parser import HTMLParser
class Tags(HTMLParser):
 def __init__(self):
  super().__init__(convert_charrefs=True); self.tags=[]
 def handle_starttag(self,tag,attrs): self.tags.append([tag,attrs])
result=[]
for source in json.load(sys.stdin):
 p=Tags(); p.feed(source); result.append(p.tags)
print(json.dumps(result))`;
function parseTags(sources) {
  return JSON.parse(execFileSync(process.env.SITE_PYTHON || 'python3', ['-c',parser], {
    input:JSON.stringify(sources),encoding:'utf8',maxBuffer:32*1024*1024
  }));
}
function assertNoRetiredAds(html, tags = parseTags([html])[0]) {
  for (const [tag, attrs] of tags) {
    const attribute = name => attrs.find(([key]) => key === name)?.[1] || '';
    const classes = attribute('class').split(/\s+/);
    assert.ok(!classes.includes('ad-disclosure') && !classes.includes('night-ad-top'));
    assert.ok(!(tag === 'section' && classes.includes('cta')));
    assert.ok(!attrs.some(([name]) => ['data-partner','data-night-ad-top'].includes(name)));
    if (tag === 'a') assert.doesNotMatch(attribute('href'), /theivansergeev\.com\/(?:koncentrat|zapis)(?:\/|\?|$)/i);
  }
  assert.doesNotMatch(html, /2Vtz(?:qwfc8iA|qvBca1C|qvk2p6q|quqo4SZ|qviiWtm)/);
}
const pages = ['index.html',...fs.readdirSync(path.join(root,'claude-ai')).map(x=>`claude-ai/${x}/index.html`).filter(x=>fs.existsSync(path.join(root,x))), 'claude-ai/runway-iz-claude/podklyuchenie.html','scripts/shablon_glavnoy.html','scripts/shablon_stati.html'].filter(x=>fs.existsSync(path.join(root,x)));
const sources=pages.map(file=>fs.readFileSync(path.join(root,file),'utf8'));
const parsed=parseTags(sources);
for (const [i,file] of pages.entries()) test(`${file}: retired ads remain absent`,()=>assertNoRetiredAds(sources[i],parsed[i]));
test('The guard rejects both retired blocks without relying on an ERID',()=>{
  for (const source of ['<section class="cta"><h2>Что можно делать с нейросетями?</h2></section>','<section class=cta></section>','<section title=">" class="c&#116;a"></section>','<p class="ad-disclosure">Реклама</p>','<div class="night-ad-top"></div>','<a data-partner="zapis">Открыть</a>']) assert.throws(()=>assertNoRetiredAds(source));
  assert.doesNotThrow(()=>assertNoRetiredAds('<p class="cta-question">Обычный текст</p><a href="https://theivansergeev.com/">Автор источника</a>'));
});
