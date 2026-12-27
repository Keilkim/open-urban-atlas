// Shared between the offline editor and the reproducible bundle builder.
(function(global){
'use strict'
const crossing='crossing.assembly',junction='road.intersection.four_way'
// Short side brackets, shared with the pole artwork and mounted fittings.
const signalReach=540
// Called for every corner of every part, so it builds nothing but its result.
function rot([x,y,z=0],r){
 const turns=((r/90)%4+4)%4
 return turns===0?[x,y,z]:turns===1?[-y,x,z]:turns===2?[-x,-y,z]:turns===3?[y,-x,z]:undefined
}
const create=(id,code,x,y,rotation=0,z=0,options={})=>({instanceId:id,code,position:[x,y,z],rotation,options})
// Who comes together: a name, the clothes, where they walk (ahead, to the left) and
// how far along a bench they sit. `hand` is the one a child is held by.
const company={
 'people.accompanied_child':[['adult',{hand:'left'},0,-235,-302],['child',{look:'kid',hand:'right'},30,235,302]],
 'people.children':[['one',{look:'kid'},-70,-260,-302],['two',{look:'girl'},90,260,302]],
 'people.family3':[['adult',{look:'long',hand:'left'},0,-470,-605],['child',{look:'kid',hand:'both'},30,0,0],['other',{hand:'right'},0,470,605]],
 'people.family4':[['adult',{look:'long',hand:'left'},0,-705,-640],['child',{look:'kid',hand:'right'},30,-235,-190],
  ['second',{look:'girl',hand:'left'},30,235,190],['other',{hand:'right'},0,705,640]]
}
const pram='people.stroller',dogs='people.dog_walker'
const widths=[2400,3000,3600,4200]
// Compact junction approaches have less room than an open stretch of road.
const bandWidths=Array.from({length:17},(_,i)=>2400+i*600)
const widthsFor=code=>code===crossing||code==='crossing.zebra'?bandWidths:widths
function expand(root) {
  const parts=[],relations=[]
  function visit(obj){
    const {code,instanceId:id,position,rotation:r,options={}}=obj
    function add(sub,c,x,y,angle=0,z=0,opts={}){
      const xyz=rot([x,y,z],r).map((v,i)=>v+position[i])
      const inst=create(id+'/'+sub,c,xyz[0],xyz[1],(r+angle)%360,xyz[2],opts)
      visit(inst)
      return inst.instanceId
    }
    function link(type,a,b){relations.push({type,a,b,basis:'generated'})}
    const w=widthsFor(code).includes(options.widthMm)?options.widthMm:3000
    if(['road.intersection.three_way','road.intersection.irregular','road.intersection.roundabout'].includes(code)){
      const round=code.endsWith('roundabout'),offset=code.endsWith('irregular')
      const center=add('hub','road.straight',0,0,0,0,{unmarked:true})
      for(let i=0;i<(code.endsWith('three_way')?3:4);i++){
        const [x,y]=rot([7200,0],i*90)
        const shift=offset&&i%2?(i===1?2400:-2400):0
        const arm=add('arm'+i,'road.straight',x+shift,y,i*90)
        link('connected',center,arm)
        if(shift)add('apron'+i,'road.straight',shift,0,0,0,{unmarked:true})
        if(round){
          const [cx,cy]=rot([1350,-2200],i*90)
          add('direction'+i,'traffic_control.marking.arrow',cx,cy,i*90+180,0,{size:.52})
        }
      }
      if(round){
        const island=add('circle','road.island',0,0,0,0,{round:true})
        link('adjacent',island,center);link('attached',add('tree','landscape.tree',0,0,0,150),island)
      }
      return
    }
    if(code==='traffic_control.signal.assembly'){
      const pole=add('pole','traffic_control.signal.pole',0,0)
      for(const [part,x,y,z] of [['head',signalReach,0,2920],['button',0,146,970],['audible',0,218,1630],['countdown',signalReach,0,2490]]){
        const device=add(part,'traffic_control.signal.'+part,x,y,0,z)
        link('attached',device,pole)
      }
      return
    }
    if(code==='transit.bus_stop.assembly'){
      const platform=add('platform','transit.bus_stop.platform',0,0)
      const roof=add('roof','transit.bus_stop.shelter',-440,-240,0,150)
      const sign=add('sign','transit.bus_stop.sign',2390,640,0,150)
      const bit=add('display','transit.bus_stop.display',2160,-735,0,150)
      link('attached',roof,platform);link('attached',sign,platform);link('attached',bit,platform)
      return
    }
    if(code==='crossing.refuge'){
      const island=add('island','road.island',0,0)
      for(const side of [1,-1]){
        const stripe=add('tactile'+side,'sidewalk.tactile.dot',0,side*558,0,150)
        const ramp=add('ramp'+side,'curb.ramp',0,side*1650,side>0?0:180)
        link('guides-to',stripe,ramp);link('pedestrian-access',ramp,island)
      }
      return
    }
    // On a bench everyone looks away from its back. The pram stands past the end of
    // the bench, on the side its place is on, and a dog waits at the feet.
    const {mount}=options,seated=(sub,look,x,y)=>add(sub,'people.sitting',x,y,0,0,{...look&&{look},seat:'bench',mount})
    if(Object.hasOwn(company,code)){
      const all=company[code].map(([sub,looks,x,y,along])=>mount?seated(sub,looks.look||'pack',0,along):add(sub,'people.walking',x,y,0,0,looks))
      for(const other of all.slice(1))link('accompanies',all[0],other)
      return
    }
    if(mount&&code==='people.senior'){seated('one','senior',0,0);return}
    if(mount&&code===pram){
      const side=mount.seat<0?1:-1
      link('accompanies',seated('one','stroller',0,-side*302),add('pram','people.pram',100,side*330,0,0,{mount}))
      return
    }
    if(mount&&code===dogs){
      const dog=options.dog||'jindo'
      link('accompanies',seated('one',{jindo:'dog',small:'skirt',big:'pack'}[dog],0,0),add('dog',"people.dog",560,300,0,0,{...options.dog&&{dog},mount}))
      return
    }
    if(code===crossing){
      const bars=add('bars','crossing.zebra',0,0,0,0,{widthMm:w})
      for(const sign of [1,-1]){
        const name=sign===1?'B':'A',ang=sign===1?180:0
        function slot(sub,c,x,y,d=0,z=0,opt={}){
          return add(name+'-'+sub,c,-x*sign,y*sign,ang+d,z,opt)
        }
        slot('stop','traffic_control.marking.stop_line',w/2+595,1790,90)
        const left=slot('left','curb.transition.left',-w/2-600,3750)
        const low=slot('low','curb.straight.low',0,3750,0,0,{widthMm:w})
        const right=slot('right','curb.transition.right',w/2+600,3750)
        link('connected',left,low);link('connected',low,right)
        const ramp=slot('ramp','curb.ramp',0,4650,0,5,{widthMm:w})
        link('pedestrian-access',ramp,bars)
        const guide=slot('line','sidewalk.tactile.line',0,6400,0,150)
        for(let j=0;j<w/600;j++){
          const dot=slot('dot'+j,'sidewalk.tactile.dot',-w/2+300+600*j,5750,0,150)
          link('guides-to',dot,bars)
        }
        link('guides-to',guide,bars)
        const inlet=slot('inlet','drainage.inlet',-w/2-1320,3160)
        link('adjacent',inlet,left)
        if(options.signals!==false){
          const pole=slot('pole','traffic_control.signal.pole',-w/2-1360,4310,0,150)
          const head=slot('head','traffic_control.signal.head',-w/2-1360+signalReach,4310,0,3070)
          link('attached',head,pole)
        }
      }
      return
    }
    if(code===junction){
      add('center','road.straight',0,0,0,0,{unmarked:true})
      for(const [index,side] of ['E','S','W','N'].entries()){
        const turn=index*90
        function arm(sub,c,x,y,angle=0,z=0,o={}){
          const [a,b]=rot([x,y],turn)
          return add(side+'-'+sub,c,a,b,turn+angle,z,o)
        }
        for(let n=1;n<=2;n++)arm('road'+n,'road.straight',n===1?7200:14700,0,0,0,n===1?{}:{widthMm:7800})
        for(let i=0;i<5;i++)for(let j=0;j<5;j++)
          arm('tile'+i+j,'sidewalk.paving',5100+i*3000,5100+j*3000)
        for(const s of [-1,1]){
          const edge=s>0?'upper':'lower'
          arm(edge+'-start','curb.straight.high',5100-w/4,3750*s,0,0,{widthMm:3000-w/2})
          arm(edge+'-end','curb.straight.high',13800+w/4,3750*s,0,0,{widthMm:9600-w/2})
        }
        arm('walk',crossing,7800,0,0,0,{widthMm:w,signals:options.signals!==false})
      }
      return
    }
    // A mountain in pieces small enough to stand behind or in front of a house.
    if(options.hill&&code==='landscape.mountain'){
      options.hill.forEach(({at:[x,y],widthMm,depthMm,key},i)=>add('hill'+i,code,x,y,0,0,{widthMm,depthMm,wood:options.wood,joined:{sides:'hill',pattern:key}}))
      return
    }
    const repeats=Math.min(12,Math.max(1,Number(options.repeat)||1))
    if(repeats>1){
      const step={'road.straight':7200,'sidewalk.paving':3000,'curb.straight.high':1200,
        'curb.straight.low':1200,'drainage.trench':1800,'sidewalk.tactile.dot':600,
        'sidewalk.tactile.line':600,'street_furniture.construction_fence':2400,'street_furniture.fence':3600,
        'street_furniture.bike_rack':2430,'landscape.hedge':2200,'road.lane.bike':4800,'drainage.gutter':1500,'drainage.grate':900}[code]
      if(step){
        // What a piece shows depends on its neighbours, see AtlasModuleRow.
        const own=i=>({...options.joined?.[i]&&{joined:options.joined[i]},...options.bikeMark&&{bikeMark:options.bikeMark[i]}})
        for(let i=0;i<repeats;i++)add('repeat'+i,code,(i-(repeats-1)/2)*step,0,0,0,own(i))
        return
      }
    }
    parts.push({...obj,owner:root.instanceId})
  }
  visit(root)
  return {parts,relations}
}
function demo(){
  const objects=[create('i-1',junction,0,0,0,0,{widthMm:3000,signals:true})]
  function add(c,x,y,r=0,z=150){objects.push(create('i-'+(objects.length+1),c,x,y,r,z))}
  add('building.commercial',-11800,-12500)
  add('building.villa',11000,-13200)
  add('transit.bus_stop.shelter',-13900,5650,180)
  add('transit.bus_stop.sign',-10900,4770,180)
  add('vehicle.bus',-13500,1670,0,0)
  add('vehicle.taxi',12900,-1620,180,0)
  add('vehicle.car',1610,13080,270,0)
  add('vehicle.car',-1600,-13550,90,0)
  add('utility.pole',16950,-7350)
  add('drainage.manhole',2500,2020,0,0)
  add('drainage.trench',-13500,-3120,0,0)
  for(const [x,y] of [[-16400,-6400],[-6300,-14500],[5380,-16400],[15500,-10100],
    [-16900,11700],[-14500,14700],[-7300,14900],[12400,11900],[16300,9150],[7800,16300]])
    add('landscape.tree',x,y)
  for(const [x,y,r] of [[-16500,-4370,0],[15900,4760,180],[-4520,16100,90],[4590,-11400,270]])
    add('street_furniture.streetlight',x,y,r)
  for(const x of [10900,12200,13500,14800])add('street_furniture.bollard',x,4400)
  for(const [x,y,r] of [[-10700,5950,0],[-16200,4570,0],[-9480,-7330,90],
    [11100,-5100,180],[8300,7800,90],[-6400,10500,0],[13900,6800,0]])
    add('people.walking',x,y,r)
  for(const [x,y,rotation] of [[-9800,14200,180],[12500,8580,180]]){
    add('street_furniture.bench',x,y,rotation)
    add('street_furniture.planter',x+1940,y,rotation)
  }
  add('street_furniture.bike_rack',-12850,10000,0)
  add('vehicle.bicycle',-13540,10370,90)
  add('vehicle.bicycle',-12480,10370,90)
  add('street_furniture.bin',16700,5750,180)
  add('people.stroller',-9370,10100,180)
  add('people.standing',12000,6050,90)
  return objects
}
const api={company,expand,rot,create,demo,widths,widthsFor,crossing,junction,signalReach}
if(typeof module!=='undefined'&&module.exports) module.exports=api
else global.Recipes=api
})(globalThis)
