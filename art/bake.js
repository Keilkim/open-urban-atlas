'use strict'
const {pen,colors} = require('./pen')
const draw = {...require('./street'),...require('./city'),...require('./mobility'),...require('./traffic'),...require('./more-city'),...require('./more-ground'),...require('./more-mobility'),
  ...require('./avenue'),...require('./metro'),...require('./sidewalk'),...require('./construction')}
const artwork={}
for(const [code,generate] of Object.entries(draw)){
  artwork[code]={}
  for(const view of [45,135,225,315]){
    const p=pen(view)
    generate(p)
    const {bounds,svg}=p.finish()
    if (!bounds.every(Number.isFinite) || svg.includes('NaN')) throw Error(code+' '+view)
    artwork[code][view]={bounds,svg}
  }
}
const recipes=require('../app/recipes')
const defs=[recipes.crossing,recipes.junction,'road.intersection.three_way','road.intersection.roundabout','road.intersection.irregular',
  'crossing.refuge','traffic_control.signal.assembly','transit.bus_stop.assembly','people.accompanied_child'].map((code,i)=>{
  const root=recipes.create('recipe'+i,code,0,0,0,0,{widthMm:3000,signals:true})
  return {code,widthChoicesMm:recipes.widthsFor(code),...recipes.expand(root)}
})
process.stdout.write(JSON.stringify({colors,artwork,defs,signalReach:recipes.signalReach,scene:recipes.demo()}))
