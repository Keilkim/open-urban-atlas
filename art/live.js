// Included verbatim in the editor by tools/build_mapmodels.js.
module.exports=function catalogue(pen,models){
  // Many placements share an angle. Bound the cache during drag and rotation.
  const cache=new Map()
  function draw(code,view,scaleX=1,options){
    if(typeof code!=='string'||!Object.hasOwn(models,code)||!Number.isFinite(view)||
       !Number.isFinite(scaleX)||scaleX<=0)return null
    view=(view%360+360)%360
    const rider=code==='vehicle.bicycle'&&options?.rider===true
    const camera=globalThis.AtlasBearing,sizes=globalThis.AtlasSizes
    const key=code+'@'+view+'/'+scaleX+'/'+(camera?.g??1)+'/'+(camera?.h??1)+(rider?'/rider':'')+'/'+(sizes?.key(code,options)??'')+(options?.joined?'/'+options.joined.sides+'.'+options.joined.pattern:'')
    let result=cache.get(key)
    if(result)cache.delete(key)
    else{
      const marks={},p=pen(view,marks,scaleX)
      if(rider)p.rider=true
      p.size=sizes?.of(code,options)
      p.joined=options?.joined
      models[code](p)
      const {body,bounds}=p.finish()
      const starts=Object.fromEntries(Object.entries(marks).map(([name,index])=>[index,name]))
      // A rider shares the bike's depth. Its sections only affect the paint.
      result={body,bounds,layers:!rider&&Object.keys(starts).length?{starts}:null}
      if(rider)result.rider=starts
      if(cache.size>=128)cache.delete(cache.keys().next().value)
    }
    cache.set(key,result)
    return result
  }
  return {draw}
}
