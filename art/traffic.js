const amber='#ffbd33',black='#263b48', dark='#172533',ivory='#fff8dc'
function disk(p,x,y,z,r,c){
  p.poly(p.ring(x,z,0,r,18).map(([u,v])=>[u,y,v]),c,3)
}
function band(p,x,y,w,h,c='laneMarking'){
  p.box(x,y,5,w,h,0,c,7)
}
module.exports={
 'traffic_control.signal.countdown'(p){
   p.box(-217,-94,0,434,178,400,black,7)
   if(p.sy>0){
     p.poly([[-201,90,20],[201,90,20],[201,90,380],[-201,90,380]],dark,0)
     p.box(-217,88,381,434,68,19,'#455968',3)
     const ranges=[[[0,1],[1,1]],[[1,1],[1,.5]],[[1,.5],[1,0]],[[0,0],[1,0]],[[0,0],[0,.5]],[[0,.5],[0,1]],[[0,.5],[1,.5]]]
     for(const [x,segments] of [[-153,[1,2]], [46,[0,1,3,4,6]]])
       for(const i of segments)p.line(ranges[i].map(([a,b])=>[x+a*94,95,86+b*223]),'#36f3bd',25)
   }else p.box(-40,-117,53,80,25,294,'metalFill',3)
 },
 'traffic_control.signal.button'(p){
   p.box(-83,-45,0,166,90,247,amber,4)
   if(p.sy>0){
     disk(p,0,47,104,67,black);disk(p,0,49,104,51,'#ceded9');disk(p,0,53,104,41,'metalFill')
     p.text(0,49,207,'누름',27,black,'y')
   }else p.box(-48,-74,29,96,30,177,black,2)
 },
 'traffic_control.signal.audible'(p){
   p.box(-158,-119,0,316,238,302,'#e4e8df',6)
   if(p.sy>0){
     p.box(-139,119,18,278,4,262,black,4)
     for(let z=55;z<260;z+=32)p.line([[-109,126,z],[109,126,z]],'#839ba2',15)
   }
   p.box(-158,-119,302,316,238,20,amber,5)
 },
 'traffic_control.marking.center_line'(p){
   for(const y of [-140,35])band(p,-2100,y,4200,105,amber)
 },
 'traffic_control.marking.lane_line'(p){
   for(const x of [-2700,-600,1500])band(p,x,-67,1200,134)
 },
 'traffic_control.marking.safety_zone'(p){
   const a=[[-1900,0,5],[-950,-900,5],[950,-900,5],[1900,0,5],[950,900,5],[-950,900,5]]
   p.line([...a,a[0]],amber,87)
   for(let x=-900;x<=900;x+=450)p.line([[x,-870,5],[x+785,0,5],[x,870,5]],amber,84)
   p.line([[-1330,-490,5],[-895,0,5],[-1330,490,5]],amber,87)
   p.line([[-1650,-178,5],[-1480,0,5],[-1650,178,5]],amber,87)
 },
 'traffic_control.marking.arrow'(p){
   p.poly([[-1350,-175],[320,-175],[320,-650],[1350,0],[320,650],[320,175],[-1350,175]].map(([x,y])=>[x,y,5]),'laneMarking',13)
 },
 'traffic_control.sign'(p){
   p.cyl(0,0,0,130,105,'metalFill',10)
   p.cyl(0,0,105,46,2620,'metalFill',9)
   const plate=(m,y,c,l=10)=>p.poly([[-420*m,y,2700-238*m],[420*m,y,2700-238*m],[0,y,2700+492*m]],c,l)
   plate(1,46,p.sy>0?'#e55743':'#a4b9bc')
   if(p.sy>0){
      plate(.76,50,'#ffcb44',0)
      p.line([[0,55,2900],[0,55,2625]],black,60);p.line([[-151,55,2740],[151,55,2740]],black,60)
   }else p.box(-50,-47,2460,100,90,358,'metalFill',9)
 }
}
