// Included verbatim in the editor by tools/build_mapmodels.js.
module.exports=function catalogue(pen,models){
  // Many placements share an angle. Bound the cache during drag and rotation.
  const cache=new Map()
  function draw(code,view,scaleX=1){
    if(typeof code!=='string'||!Object.hasOwn(models,code)||!Number.isFinite(view)||
       !Number.isFinite(scaleX)||scaleX<=0)return null
    view=(view%360+360)%360
    const key=code+'@'+view+'/'+scaleX
    let result=cache.get(key)
    if(result)cache.delete(key)
    else{
      const marks={},p=pen(view,marks,scaleX)
      models[code](p)
      const {body,bounds}=p.finish()
      const starts=Object.fromEntries(Object.entries(marks).map(([name,index])=>[index,name]))
      result={body,bounds,layers:Object.keys(starts).length?{starts}:null}
      if(cache.size>=128)cache.delete(cache.keys().next().value)
    }
    cache.set(key,result)
    return result
  }
  return {draw}
}
