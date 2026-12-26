"""Produce a self-contained local editor. Never bundle a survey or user evidence."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import zlib

ROOT = Path(__file__).resolve().parents[1]

# Synchronous startup under file://. Z_FIXED restricts raw DEFLATE to the
# stored and fixed-code blocks in RFC 1951, so no dynamic trees are needed.
READER = """
function readData(encoded,size) {
  const src=atob(encoded),out=new Uint8Array(size),reverse=new Uint8Array(256);
  for(let i=1;i<256;i++)reverse[i]=(reverse[i>>1]>>1)|((i&1)<<7);
  let bit=0,pos=0,last;
  function take(n) {
    const i=bit>>3,shift=bit&7;
    if(i>=src.length)throw Error('Truncated atlas data');
    bit+=n;
    const word=src.charCodeAt(i)|(src.charCodeAt(i+1)<<8)|(src.charCodeAt(i+2)<<16);
    return (word>>shift)&((1<<n)-1);
  }
  // Lengths and distances use groups of four and two codes respectively.
  function expand(code,bits) {
    const step=1<<bits,extra=(code>>bits)-1;
    return extra<=0?code:((step+code%step)<<extra)+take(extra);
  }
  do {
    last=take(1);
    const type=take(2);
    if(type===0) {
      bit=(bit+7)&~7;
      const length=take(16);
      if((length^take(16))!==65535)throw Error('Invalid atlas block');
      for(let i=0;i<length;i++)out[pos++]=take(8);
      continue;
    }
    if(type!==1)throw Error('Expected fixed atlas codes');
    for(;;) {
      // Read eight bits, then give one back or take one more for 7/9-bit codes.
      const v=reverse[take(8)];
      if(v>=48&&v<192){out[pos++]=v-48;continue;}
      if(v>=200){out[pos++]=144+2*(v-200)+take(1);continue;}
      if(v<48)bit--;
      const symbol=v<48?256+(v>>1):280+v-192;
      if(symbol===256)break;
      const length=symbol===285?258:3+expand(symbol-257,2);
      const distance=1+expand(reverse[take(5)]>>3,1);
      for(let i=0;i<length;i++){out[pos]=out[pos-distance];pos++;}
    }
  } while(!last);
  if(pos!==size)throw Error('Invalid atlas data size');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out));
}
"""


def pack_data(code):
    # Only the generated JSON assignments are packed. Never evaluate decoded JS.
    lines = ['(()=>{', READER]
    for line in code.strip().split('\n'):
        assignment = re.fullmatch(r'window\.([A-Z_]+)=(\{.*\});', line)
        if not assignment:
            raise ValueError('Expected a generated JSON assignment')
        name, payload = assignment.groups()
        json.loads(payload)
        raw = payload.encode('utf-8')
        stream = zlib.compressobj(9, zlib.DEFLATED, -15, 9, zlib.Z_FIXED)
        encoded = base64.b64encode(stream.compress(raw) + stream.flush()).decode('ascii')
        lines.append(f'window.{name}=readData("{encoded}",{len(raw)});')
    return '\n'.join([*lines, '})();\n'])


def project_text(path):
    file = ROOT / path
    if file.resolve() != file or not file.is_file():
        raise ValueError('Expected a regular project file: ' + path)
    return file.read_text(encoding='utf-8')


def script_body(path):
    code = project_text(path)
    if '</script' in code.lower():
        raise ValueError('Unexpected script end in '+path)
    if path in ('app/catalog.js', 'app/views.js', 'app/outlines.js'):
        code = pack_data(code)
    if path == 'app/views.js':
        code += """
// Resolve project-relative SVG files from the same in-memory artwork when this file travels alone.
for (const [code,views] of Object.entries(window.VIEWS)) {
  for (const [key,body] of Object.entries(views)) {
    const v=window.ATLAS.items[code].views[key];
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+v.bounds.join(' ')+'">'+body+'</svg>';
    v.url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  }
}
"""
    return code


def build(diagnostics=False):
    source = project_text('index.html').replace('<script src="app/localdiagnostics.js"></script>', '')
    if diagnostics:
        # The normal portable file and the website never load the recorder.
        source = source.replace('</head>', '  <link rel="stylesheet" href="app/tracepanel.css">\n</head>', 1)
        source = source.replace('OUA · Open Urban Atlas 도시 편집기</title>', 'Open Urban Atlas · 개인 진단용</title>', 1)
        modules = ('traceframe', 'tracechecks', 'traceevents', 'tracecache', 'tracepanel')
        extra = ''.join(f'<script src="app/{name}.js"></script>' for name in modules)
        source = source.replace('<script src="app/catalog.js">', extra + '\n<script src="app/catalog.js">', 1)
    scripts = re.compile(r'<script src="(app/[a-z]+\.js)"></script>')
    styles = re.compile(r'<link rel="stylesheet" href="(app/[a-z]+\.css)">')
    if re.search(r'<script\b', scripts.sub('', source), re.I):
        raise ValueError('Expected only project script references')
    hashes = []

    def inline_script(match):
        # Pin exactly what the browser reads after packing, never arbitrary
        # inline code found while scanning the completed HTML.
        code = script_body(match[1])
        digest = hashlib.sha256(code.encode('utf-8')).digest()
        hashes.append("'sha256-" + base64.b64encode(digest).decode('ascii') + "'")
        return '<script>' + code + '</script>'

    def inline_style(match):
        css = project_text(match[1])
        if '</style' in css.lower() or '<script' in css.lower():
            raise ValueError('Unexpected markup in ' + match[1])
        return '<style>' + css + '</style>'

    output = scripts.sub(inline_script, styles.sub(inline_style, source))
    if not hashes or 'src="app/' in output or 'href="app/' in output:
        raise ValueError('Incomplete portable bundle')
    # SVG previews and dynamically generated palettes use inline styling.
    # Images come from in-memory drawings or user-selected local files.
    policy = ("default-src 'none'; base-uri 'none'; form-action 'none'; "
              "connect-src 'none'; worker-src 'none'; object-src 'none'; "
              "img-src data: blob:; style-src 'unsafe-inline'; "
              "script-src-attr 'none'; script-src " + ' '.join(hashes))
    charset = '<meta charset="utf-8">'
    if output.count(charset) != 1:
        raise ValueError('Missing or ambiguous charset declaration')
    return output.replace(charset, charset +
                          '\n  <meta name="referrer" content="no-referrer">' +
                          f'\n  <meta http-equiv="Content-Security-Policy" content="{policy}">', 1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT/'Open-Urban-Atlas.html')
    parser.add_argument('--diagnostics', action='store_true',
                        help='Personal file only. Start the visible, local interaction recorder on open.')
    args = parser.parse_args()
    args.output.write_text(build(diagnostics=args.diagnostics), encoding='utf-8')
