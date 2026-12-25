"""The dialog for an own building, as the browser tests use it."""

DIALOG = '#drawingDialog'


def ready(p):
    p.wait_for_function("""() => {
        const dialog = document.querySelector('#drawingDialog')
        return dialog.classList.contains('editing') && !dialog.classList.contains('reading')
    }""")


def picture(p, file):
    p.set_input_files('#drawingFile', file)
    ready(p)


def step(p, name):
    p.locator(f'#drawingSteps [data-step={name}]').click()


def model(p):
    return p.evaluate('() => AtlasDrawing.model')


def views(p, night=False):
    """The four directions, as they are saved."""
    return p.evaluate('night => AtlasTurntable.views(AtlasDrawing.visible(AtlasDrawing.model), night)', night)


def centre(target, x=.5, y=.5):
    box = target.bounding_box()
    # The stage paints itself anew, the element may just have been replaced.
    while not box:
        target.page.wait_for_timeout(20)
        box = target.bounding_box()
    return [box['x'] + box['width'] * x, box['y'] + box['height'] * y]


def bare(p, below=0):
    """The place on the wall at night that is farthest from anything to press."""
    return p.evaluate("""below => {
        const box = e => e.getBoundingClientRect(), stage = document.querySelector('#drawingStage')
        const wall = stage.querySelector('.wall'), w = box(wall), taken = [...stage.querySelectorAll('.pane,[data-grab=lamp] .bulb')].map(box)
        let best = [0, 0, 0]
        for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) {
            const x = w.x + w.width * i / 40, y = w.y + w.height * (below + (1 - below) * j / 40)
            if (document.elementFromPoint(x, y) !== wall) continue
            const free = Math.min(x - w.x, y - w.y, w.right - x, w.bottom - y, ...taken.map(r => Math.hypot(Math.max(r.x - x, 0, x - r.right), Math.max(r.y - y, 0, y - r.bottom))))
            if (free > best[2]) best = [x, y, free]
        }
        return best.slice(0, 2)
    }""", below)


def drag(p, start, end, steps=8):
    p.mouse.move(*start)
    p.mouse.down()
    p.mouse.move(*end, steps=steps)
    p.mouse.up()
    # The picture finds its place again before the next gesture.
    p.wait_for_timeout(300)


def handle(p, grab, more=''):
    """The knob of a handle on the picture, not the line it belongs to."""
    return p.locator(f'#drawingStage g[data-grab={grab}]{more}').first


def pull(p, grab, dx=0, dy=0, more=''):
    at = centre(handle(p, grab, more))
    drag(p, at, [at[0] + dx, at[1] + dy])


def details(p, name):
    """Open what a step keeps behind 자세히."""
    box = p.locator('#drawing' + name)
    if box.get_attribute('open') is None:
        box.locator('summary').click()


def field(p, name, value):
    control = p.locator('#drawing' + name)
    control.fill(str(value))
    control.blur()
    return control


def save(p, kind):
    """A file from 내보내기: its name and its bytes."""
    p.click('#drawingExport')
    with p.expect_download() as download:
        p.click('#drawing' + kind)
    return download.value.suggested_filename, download.value.path().read_bytes()
