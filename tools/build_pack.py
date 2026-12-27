"""Rebuild the 2D draft pack, recipes, metadata and offline catalogue. Python 3 + Node.js."""
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess
from xml.etree import ElementTree

ROOT=Path(__file__).resolve().parents[1]
VERSION='0.1.0'
DIRECTIONS=['45','135','225','315']
# Designed dimensions, never field measurements. Keys come from data/attributes.csv.
DESIGN={
    'road.straight':([7200,7200,160],[2,'asphalt']),
    'sidewalk.paving':([3000,3000,150],['concrete','running_bond','x']),
    'sidewalk.tactile.dot':([600,600,40],['concrete',2]),
    'sidewalk.tactile.line':([600,600,40],['concrete','y']),
    'curb.straight.high':([1200,300,150],['granite',150]),
    'curb.straight.low':([1200,300,25],['granite',25]),
    'curb.transition.left':([1200,300,150],['granite','left']),
    'curb.transition.right':([1200,300,150],['granite','right']),
    'curb.ramp':([1800,1500,150],['partial',1800,'concrete']),
    'crossing.zebra':([3000,7200,5],[9,'x']),
    'traffic_control.marking.stop_line':([3000,300,5],[300,'x']),
    'traffic_control.signal.pole':([760,380,4322],['ground',1]),
    'traffic_control.signal.head':([444,325,880],['pedestrian',2]),
    'drainage.inlet':([770,480,44],['point','grate']),
    'drainage.trench':([1800,300,44],['grate',300]),
    'drainage.manhole':([724,724,21],['round','steel']),
    'street_furniture.bollard':([284,284,912],['steel','cylindrical']),
    'street_furniture.streetlight':([404,2050,5641],[1,'ground']),
    'utility.pole':([1850,410,6350],['concrete',['box','bracket']]),
    'landscape.tree':([3200,3200,4706],['round',None]),
    'building.commercial':([8000,6000,9200],[3,'flat']),
    'building.villa':([7600,6000,11600],[4,'flat']),
    'transit.bus_stop.sign':([600,200,2600],['pole','rectangular']),
    'transit.bus_stop.shelter':([4500,1600,2700],[3,'flat','glass']),
    'vehicle.car':([4300,1800,1480],['sedan','pos_x']),
    'vehicle.bus':([9600,2450,3150],['city_bus','pos_x']),
    'vehicle.taxi':([4500,1800,1600],['sedan','pos_x']),
}
MODULES={code:'city' if code.startswith('building.') else 'mobility' if code.startswith(('vehicle.','transit.')) else 'avenue' if code=='landscape.tree' else 'street' for code in DESIGN}
for module in ('traffic','more-city','more-ground','more-mobility','avenue','metro','sidewalk','construction','landmark','people','mountain'):
    extra=json.loads((ROOT/'art'/(module+'.json')).read_text())
    assert not set(extra).intersection(DESIGN)
    MODULES.update({code:module for code in extra})
    DESIGN.update(extra)

RECIPE_PARAMS={
    'road.intersection.four_way':{'armCount':4,'laneCounts':[2]*4},
    'road.intersection.three_way':{'armCount':3,'laneCounts':[2]*3,'layout':'t'},
    'road.intersection.irregular':{'armCount':4,'laneCounts':[2]*4,'layout':'offset'},
    'road.intersection.roundabout':{'armCount':4,'laneCounts':[2]*4,'radiusMm':2100},
    'crossing.assembly':{'approachTypes':['partial','partial'],'crossingWidthMm':3000},
    'crossing.refuge':{'approachTypes':['partial','partial'],'widthMm':1800},
    'traffic_control.signal.assembly':{'target':'pedestrian','armCount':1,'attachmentTypes':['head','button','audible','display']},
    'transit.bus_stop.assembly':{'serviceType':'bus','attachmentTypes':['sign','display','roof','bench']},
    'people.accompanied_child':{'direction':'pos_x','spacingMm':470},
    'people.children':{'direction':'pos_x','spacingMm':520},
    'people.family3':{'direction':'pos_x','spacingMm':470},
    'people.family4':{'direction':'pos_x','spacingMm':470}
}
REPEAT={'curb.straight.high','curb.straight.low','road.straight','sidewalk.paving',
        'drainage.trench','sidewalk.tactile.line','sidewalk.tactile.dot','landscape.green_strip',
        'street_furniture.construction_fence','street_furniture.fence','street_furniture.bike_rack',
        'landscape.hedge','road.lane.bike','drainage.gutter','drainage.grate'}

def table(name):
    with (ROOT/'data'/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))

def sha(data):
    return hashlib.sha256(data).hexdigest()

def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    if not isinstance(data,str):
        data=json.dumps(data,indent=2,ensure_ascii=False)+'\n'
    path.write_bytes(data.encode('utf-8'))
    return sha(path.read_bytes())

def anchors(code,w,d,signal_reach):
    points={'origin':[0,0,0]}
    if code in REPEAT or code.startswith('curb.transition') or code=='street_furniture.construction_gate':
        points.update(start=[-w//2,0,0],end=[w//2,0,0])
    if code=='curb.ramp':
        points.update(sidewalkCenter=[0,-750,150],roadCenter=[0,750,25])
    if code=='traffic_control.signal.pole':
        points['head']=[signal_reach,0,3800]
    if code=='traffic_control.signal.head':
        points['mount']=[0,0,880]
    if code=='street_furniture.shade':
        points.update(post=[-2350,0,0],canopy=[0,0,3120])
    if code=='transit.subway_elevator':
        points.update(threshold=[0,-1550,300],rampTop=[0,50,300],rampBase=[0,4050,0])
    if code=='transit.subway_stairs':
        points.update(entry=[0,3300,0],firstStep=[0,2100,0])
    return points

def build():
    baked=json.loads(subprocess.check_output(['node',str(ROOT/'art'/'bake.js')],cwd=ROOT))
    atlas={name:table(name) for name in ('taxonomy','attributes','sources','pilot')}
    tax={r['code']:r for r in atlas['taxonomy']}
    attrs={r['key']:r for r in atlas['attributes']}
    pilot={r['code']:r for r in atlas['pilot']}
    assert set(DESIGN)==set(baked['artwork'])=={code for code in tax if tax[code]['kind']=='asset'}
    items={}
    for code,views in baked['artwork'].items():
        ident='KR-DRAFT-'+code.replace('.','-').upper()+'-0001'
        folder=ROOT/'assets'/ident/VERSION
        dims,values=DESIGN[code]
        keys=tax[code]['required_attributes'].split('|')
        assert len(values)==len(keys)
        labels={}
        for key,v in zip(keys,values):
            if attrs[key]['type'].startswith('enum') and v is not None:
                assert all(a in attrs[key]['values_or_range'].split('|') for a in (v if isinstance(v,list) else [v])), (key,v)
            labels[key]={'value':v,'status':'unknown' if v is None else 'known',
                         'basis':'unknown' if v is None else 'designed'}
        w,d,h=dims
        meta=dict(assetId=ident,version=VERSION,taxonomyVersion=VERSION,categoryCode=code,
                  nameKo=tax[code]['name_ko'],state='draft',verification='concept' if code.startswith('people.') else 'unverified',
                  published=False,evidenceIds=[],lineageGroupId='LINEAGE-'+ident,rotationPolicy='fourWay',
                  design=dict(unit='mm',basis='designed',dimensions=dims,attributes=labels),
                  footprint=[[-w//2,-d//2],[w//2,-d//2],[w//2,d//2],[-w//2,d//2]],
                  anchors=anchors(code,w,d,baked['signalReach']),stretchPolicy={'mode':'tile','axis':'x','stepMm':w,'min':1,'max':12} if code in REPEAT else {'mode':'fixed'},
                  plannedProductionId=pilot.get(code,{}).get('production_id'),productionId='A02',
                  sourceModule='art/'+MODULES[code]+'.js',
                  photoProtocol=tax[code]['photo_protocol'],views={},semanticRoles=[])
        if code=='traffic_control.signal.pole':meta['footprint']=[[-186,-186],[186,-186],[186,186],[-186,186]]
        if code=='street_furniture.shade':meta['footprint']=[[-2550,-2250],[2250,-2250],[2250,2250],[-2550,2250]]
        if code.startswith(('curb.straight.', 'curb.transition.')):
            meta['edgeSignatures']=dict(zip(('start','end'),{
                'curb.transition.left':['high','low'],'curb.transition.right':['low','high'],
                'curb.straight.low':['low','low'],'curb.straight.high':['high','high']}[code]))
        files={}
        roles=set()
        for direction in DIRECTIONS:
            v=views[direction]
            svg=v['svg']
            ElementTree.fromstring(svg)
            roles.update(re.findall('data-(?:fill|stroke)="([a-zA-Z]+)"',svg))
            path='views/'+direction.zfill(3)+'.svg'
            files[path]=write(folder/path,svg)
            meta['views'][direction]={'file':path,'bounds':v['bounds'],'sha256':files[path]}
        meta['semanticRoles']=sorted(roles)
        files['asset.json']=write(folder/'asset.json',meta)
        files['LICENSES.json']=write(folder/'LICENSES.json',dict(
            source='original-procedural-drawing',contentLicense=None,rightsReview='pending',privacyReview='pending',
            aiUse={k:'unknown' for k in ['training','embedding','rag','generationReference','redistribution']}))
        meta['sha256']=write(folder/'checksums.sha256',''.join(f'{digest}  {path}\n' for path,digest in sorted(files.items())))
        for v in meta['views'].values():
            v['url']=str((folder/v['file']).relative_to(ROOT))
        items[code]=meta
    for raw in baked['defs']:
        code=raw['code']
        ident='RC-KR-DRAFT-'+code.replace('.','-').upper()
        deps={entry['code'] for entry in raw['parts']}
        if code=='road.intersection.four_way':
            deps.add('crossing.assembly')
        recipe_attrs=RECIPE_PARAMS[code]
        controls=code in ('road.intersection.four_way','crossing.assembly')
        labels={k:{'value':v,'status':'known','basis':'designed'} for k,v in recipe_attrs.items()}
        meta=dict(recipeId=ident,version=VERSION,categoryCode=code,nameKo=tax[code]['name_ko'],
                  taxonomyVersion=VERSION,design={'unit':'mm','basis':'designed','attributes':labels},evidenceIds=[],
                  state='draft',verification='concept' if code.startswith('people.') else 'unverified',published=False,
                  inputs={'widthMm':3000,'signals':True} if controls else {},widthChoicesMm=raw['widthChoicesMm'] if controls else [],
                  dependencies={c:items[c]['sha256'] for c in sorted(deps)},
                  generator='app/recipes.js',generatorSha256=sha((ROOT/'app/recipes.js').read_bytes()))
        path=ROOT/'recipes'/ident/VERSION/'recipe.json'
        meta['sha256']=write(path,dict(**meta,parts=raw['parts'],relations=raw['relations']))
        items[code]=meta
    assert set(items)==set(tax)
    scene=dict(sceneId='SC-KR-DEMO-01',schemaVersion=VERSION,rendererVersion=VERSION,seed=824115,view=45,
               objects=baked['scene'],publication={'status':'draft'},style=baked['colors'])
    for obj in scene['objects']:
        m=items[obj['code']]
        obj.update(version=VERSION,sha256=m['sha256'])
    write(ROOT/'scenes'/'intersection.json',scene)
    atlas.update(items=items,scene=scene,colors=baked['colors'])
    bodies={code:{v:entry['svg'].split('>',1)[1].rsplit('</svg>',1)[0] for v,entry in views.items()}
            for code,views in baked['artwork'].items()}
    write(ROOT/'app'/'views.js','window.VIEWS='+json.dumps(bodies,ensure_ascii=False,separators=(',',':'))+';\n')
    write(ROOT/'app'/'catalog.js','window.ATLAS='+json.dumps(atlas,ensure_ascii=False,separators=(',',':'))+';\n')
    with (ROOT/'data'/'draft-members.csv').open('w',encoding='utf-8',newline='') as f:
        w=csv.writer(f,lineterminator='\n')
        w.writerow(next(csv.reader((ROOT/'templates'/'set-members.csv').read_text().splitlines())))
        for index,(code,item) in enumerate(items.items()):
            w.writerow(['SET-CONCEPT' if item['verification']=='concept' else 'SET-KR-DRAFT',VERSION,'work',tax[code]['kind'],
                        item.get('assetId') or item['recipeId'],VERSION,item['sha256'],code,'true',index+1,'pending'])
    print(len(items),'draft records,',len(DESIGN)*4,'projected SVG files')

if __name__=='__main__':
    build()
