"""Apartment groups keep individual edits across view changes and round trips."""
from pathlib import Path
from xml.etree import ElementTree
import json
import sys

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check(browser, source):
    page = browser.new_page(viewport=dict(width=1440, height=880), offline=True, accept_downloads=True)
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    click, mouse = page.click, page.mouse

    def point(x, y, z=0, plan=False):
        return page.locator('#compoundMap' if plan else '#world').evaluate("""(n,[x,y,z,plan])=>{
          const p=plan?new DOMPoint(x,y):new DOMPoint((x-y)*.8660254,(x+y)/2-z)
          const q=p.matrixTransform(n.getScreenCTM())
          return [Math.round(q.x),Math.round(q.y)]
        }""", [x, y, z, plan])

    def field(key, value):
        selector = '#compound' + key
        page.fill(selector, str(value))
        page.press(selector, 'Enter')

    def save(kind='json'):
        click('#save')
        with page.expect_download() as dl:
            click('#' + kind + 'Out')
        return dl.value.path().read_bytes()

    def options():
        objects = json.loads(save())['objects']
        assert len(objects) == 1
        return objects[0]['options']

    def drag(a, b):
        mouse.move(*point(*a, plan=True))
        mouse.down()
        mouse.move(*point(*b, plan=True), steps=5)
        mouse.up()

    try:
        page.goto((ROOT / source).as_uri(), timeout=35000)
        click('#blank')
        page.fill('#query', '아파트 단지')
        click('#tiles [data-code="building.apartment"]')
        mouse.click(*point(0, 0))
        click('#finishPick')
        assert page.is_visible('#editCompound')
        assert page.locator('#libraryArt [data-part="tree"] use[href*="landscape-tree"]').count() >= 6
        original = options()
        mouse.dblclick(*point(-12000, -4000, 2000))
        page.wait_for_selector('#compoundDialog[open]')
        # A number beyond the limits goes to the nearest one and says so. The
        # keyboard stays in the field, and sizes read with one decimal.
        field('Floors', 99)
        assert page.input_value('#compoundFloors') == '24' and page.inner_text('#compoundHint') == '층수는 24층까지예요.'
        field('Floors', '')
        assert page.input_value('#compoundFloors') == '24'
        field('Floors', 16)
        assert page.evaluate('document.activeElement.id') == 'compoundFloors'
        shown = [page.input_value('#compound' + key) for key in ('Width', 'Depth', 'X', 'Y')]
        assert all(len(value.partition('.')[2]) <= 1 for value in shown), shown
        # What finds no room goes as far as there is some, in one step.
        wide, at = float(shown[0]), float(shown[2])
        for name, was, far, low in (('Width', wide, 999, wide), ('X', at, 999, at)):
            field(name, far)
            now = float(page.input_value('#compound' + name))
            assert low < now < 60 and page.inner_text('#compoundHint').endswith(f'{now:g} m로 맞췄어요.'), (name, now, page.inner_text('#compoundHint'))
            click('#compoundUndo')
            assert float(page.input_value('#compound' + name)) == was
        click('#compoundPlan')
        drag((-13500, -2880), (-14500, -3880))
        assert float(page.input_value('#compoundX')) < -14
        assert page.input_value('#compoundFloors') == '16'
        # A blocked drop cannot overwrite the last valid geometry.
        drag((-14500, -3880), (13500, -2880))
        assert '겹쳐' in page.inner_text('#compoundHint')
        assert float(page.input_value('#compoundX')) < -14
        click('#compoundMap [data-member="f0"]')
        page.select_option('#compoundSpecies', 'landscape.cherry')
        field('Height', 4.9)
        click('#compoundRemove')
        click('#compoundUndo')
        assert page.input_value('#compoundSpecies') == 'landscape.cherry'
        page.select_option('#compoundAddKind', 'street_furniture.bench')
        click('#compoundAdd')
        mouse.click(*point(15000, 8800, plan=True))
        click('#compoundRotate')
        click('#compoundPerspective')
        for _ in range(4):
            click('#compoundView')
            assert page.locator('#compoundMap [data-code="street_furniture.bench"] use').count() == 1
        click('#compoundApply')
        saved = options()
        plan = saved['compound']
        assert plan['blocks'][0]['floors'] == 16 and 'floors' not in plan['blocks'][1]
        assert plan['blocks'][0]['x'] < -14000
        assert plan['fixtures'][0]['heightMm'] == 4900 and plan['fixtures'][0]['code'] == 'landscape.cherry'
        assert plan['fixtures'][-1]['code'] == 'street_furniture.bench' and plan['fixtures'][-1]['rotation'] == 90
        click('#undo')
        assert options() == original
        click('#redo')
        assert options() == saved
        data = save()
        click('#blank')
        page.set_input_files('#sceneFile', dict(name='complex.json', mimeType='application/json', buffer=data))
        page.wait_for_selector('#draw .unit')
        assert options() == saved
        for sky in ('day', 'night'):
            click(f'#lightPanel [data-sky="{sky}"]')
            # The paved court used to cover the project's shadow layer.
            assert page.evaluate("""() => {
              const floor=document.querySelector('#draw use[href$="-ground"]')
              const roof=document.querySelector('#draw use[href$="-solids"]')
              const shade=document.querySelector('#draw [data-shadow="sun"] path')
              return floor.compareDocumentPosition(shade)&4 && shade.compareDocumentPosition(roof)&4 &&
                shade.getAttribute('d').split('M').length>30
            }""")
        assert page.locator('#draw [fill="url(#shopPool)"]').count() == 2
        for angle in (135, 225, 315, 45):
            click('#chooseView')
            click(f'#paletteDirections [data-angle="{angle}"]')
            svg = ElementTree.fromstring(save('svg'))
            ids = {'#' + el.attrib['id'] for el in svg.iter() if 'id' in el.attrib}
            assert all(el.attrib['href'] in ids for el in svg.iter() if 'href' in el.attrib)
            assert any('landscape-cherry' in ref for ref in ids)
        mouse.click(*point(-14500, -3900, 6000))
        click('#editCompound')
        click('#compoundReset')
        click('#compoundCancel')
        assert options() == saved
        click('#editCompound')
        click('#compoundReset')
        click('#compoundApply')
        assert options() == original
        assert not errors, errors
        print('PASS', source, 'compound edit, move, collisions, catalogue trees, rotation, undo, reload and SVG refs')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(channel='chrome') as chrome:
            for path in sys.argv[1:] or ['index.html', 'Open-Urban-Atlas.html']:
                check(chrome, path)
