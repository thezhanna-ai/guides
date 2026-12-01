"""Current site policy: no retired commercial creatives since 30 November."""
from bs4 import BeautifulSoup


def assert_no_ads(case, source):
    page = BeautifulSoup(source, 'html.parser')
    case.assertFalse(page.select('section.cta,.ad-disclosure,.night-ad-top,[data-night-ad-top],a[data-partner]'))
    for link in page.select('a[href]'):
        case.assertNotRegex(link['href'], r'theivansergeev\.com/(?:koncentrat|zapis)(?:/|\?|$)')
    case.assertNotRegex(source, r'2Vtz(?:qwfc8iA|qvBca1C|qvk2p6q|quqo4SZ|qviiWtm)')
