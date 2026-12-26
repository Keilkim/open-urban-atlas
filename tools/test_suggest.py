"""The short name, the box for suggestions and the address of the source, wide and on a phone. No mail program is opened."""
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TO = 'draftup@naver.com'


def check(browser, source, width, height):
    p = browser.new_page(viewport=dict(width=width, height=height))
    p.set_default_timeout(5000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.goto((ROOT / source).as_uri(), timeout=40000)
    p.wait_for_function("window.ATLAS&&document.querySelector('#save')")
    p.evaluate("""()=>{
      window.went=[];window.copied=[]
      document.addEventListener('click',e=>{
        const a=e.target.closest?.('a[href^="mailto:"]')
        if(!a)return
        if(!e.defaultPrevented)window.went.push(a.href)
        e.preventDefault()
      })
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied.push(t)}},configurable:true})
    }""")
    assert p.title().startswith('OUA · Open Urban Atlas')
    logo = p.get_by_role('img', name='OUA · Open Urban Atlas')
    assert logo.is_visible() and logo.locator('svg').is_visible()
    box = p.locator('.topbar nav').bounding_box()
    name = logo.bounding_box()
    assert name['x']+name['width'] <= box['x'] and box['x']+box['width'] <= width, (name, box)

    p.click('#more')
    p.click('#suggest')
    assert p.is_visible('#suggestMenu') and p.evaluate("document.activeElement.id") == 'suggestText'
    inside = p.locator('#suggestMenu').bounding_box()
    assert inside['x'] >= 0 and inside['x']+inside['width'] <= width and inside['y']+inside['height'] <= height, inside
    # Nothing goes out without a word in it.
    for button in ('#suggestMail', '#suggestCopy'):
        p.click(button)
        assert '적어 주세요' in p.inner_text('#suggestNote')
    assert p.evaluate('[went.length,copied.length]') == [0, 0]
    text = '횡단보도 줄무늬가 이상해요.\n고쳐 주세요 & 고마워요 #1'
    p.fill('#suggestText', text)
    p.click('#suggestMail')
    link = urlsplit(p.evaluate('went.pop()'))
    assert (link.scheme, link.path, parse_qs(link.query)) == ('mailto', TO, dict(subject=['[OUA 건의]'], body=[text])), link
    assert p.evaluate('copied.length') == 0 and TO in p.inner_text('#suggestNote')
    # A long one would be cut by some mail programs. It is copied, the mail says where it goes.
    long = '가나다라마바사 ' * 120
    p.fill('#suggestText', long)
    p.click('#suggestMail')
    p.wait_for_function('copied.length')
    assert p.evaluate('copied.pop()') == long.strip() and len(p.evaluate('went.at(-1)')) < 1900
    assert '붙여 넣' in parse_qs(urlsplit(p.evaluate('went.pop()')).query)['body'][0]
    p.wait_for_function("document.querySelector('#suggestNote').textContent.includes('복사해 두었어요')")
    p.click('#suggestCopy')
    p.wait_for_function('copied.length')
    assert p.evaluate('copied.pop()') == long.strip()+'\n\n받는 사람: '+TO
    # Closed by mistake, the text is still there.
    p.keyboard.press('Escape')
    assert p.is_hidden('#suggestMenu')
    p.click('#more')
    p.click('#suggest')
    assert p.input_value('#suggestText') == long
    p.click('#suggestMenu [data-close]')
    p.click('#more')
    p.click('#help')
    code = p.locator('#helpMenu .maker a', has_text='소스 코드')
    assert code.get_attribute('href') == 'https://github.com/Keilkim/open-urban-atlas' and 'noopener' in code.get_attribute('rel')
    assert not errors, errors
    p.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel='chrome')
        for source in ('index.html', 'Open-Urban-Atlas.html'):
            for size in ((1366, 850), (390, 844), (320, 568)):
                check(chrome, source, *size)
        chrome.close()
    print('PASS: name, suggestions by mail and by copy, source address, in three widths')
