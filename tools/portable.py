"""Produce a self-contained local editor. Never bundle a survey or user evidence."""
import argparse
import base64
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


def inline(match):
    path = match.group(1)
    code = (ROOT/path).read_text(encoding='utf-8')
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
    if '</script' in code.lower():
        raise ValueError('Unexpected script end in '+path)
    return '<script>'+code+'</script>'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT/'Open-Urban-Atlas.html')
    args = parser.parse_args()
    source = (ROOT/'index.html').read_text(encoding='utf-8')
    source = re.sub(r'<link rel="stylesheet" href="(app/[a-z]+\.css)">',
                    lambda match: '<style>' + (ROOT / match[1]).read_text(encoding='utf-8') + '</style>', source)
    output = re.sub(r'<script src="(app/[a-z]+\.js)"></script>',inline,source)
    assert 'src="app/' not in output and 'href="app/' not in output
    args.output.write_text(output,encoding='utf-8')
