'use strict';

// All coordinates are millimetres. In a wall's local frame u runs along
// the wall, z is height, and an offset projects out towards the street.
const ink = '#344854', cream = '#fff1cd', sill = '#f3ddb4';
const pine = '#146062', orange = '#ee7945';

function wall(p, axis, plane) {
  const front = axis === 'y';
  const sign = front ? p.sy : p.sx;
  const at = (u, z, off = 0) => front ? [u, plane + sign * off, z] : [plane + sign * off, u, z];
  const poly = (points, color, width = 0) => p.poly(points.map(v => at(...v)), color, width);
  const rect = (u, z, w, h, color, off = 0, stroke = 0) =>
    poly([[u,z,off],[u+w,z,off],[u+w,z+h,off],[u,z+h,off]], color, stroke);
  const block = (u, z, w, h, depth, color, off = 0, stroke = 20) => {
    const start = at(u, z, off + (sign < 0 ? depth : 0));
    p.box(...start, front ? w : depth, front ? depth : w, h, color, stroke);
  };
  const line = (points, color, width) => p.line(points.map(v => at(...v)), color, width);
  const text = (u,z,label,size,color,off) => p.text(...at(u,z,off), label, size, color, axis);
  return {poly, rect, block, line, text};
}

// Broken courses rather than a full brick grid keep the texture legible
// when a building is reduced to a small palette icon.
function masonry(f, x, z, w, h, side) {
  const shades = side ? ['#ad604a','#ba705a','#914c3b'] : ['#e8966c','#f0ad7b','#be6045'];
  f.rect(x,z,w,h,side ? '#a55643' : '#d57650');
  for (let j = 0; j < 4; j++) {
    const start = x+220+j*(w-1150)/4;
    const tone = side ? '#ce8c71' : '#fcb68b';
    f.line([[start,z+207],[start+640,z+207]],tone,26);
    f.line([[start+340,z+207],[start+340,z+78]],tone,26);
  }
  for (let i = 0; i < 10; i++) {
    const u = x + 100 + ((i * 947 + i * i * 53) % (w - 630));
    const v = z + 120 + ((i * 7) % Math.floor((h - 200)/165)) * 165;
    f.rect(u,v,385,119,shades[i%3]);
    if (i%3 === 0) f.line([[u-42,v-22],[u+455,v-22]],side ? '#dd9980' : '#ffcf9d',25);
  }
}

function glazing(f, x, z, w, h, panes, warm = false, off = 0) {
  f.rect(x,z,w,h,ink,off,24);
  f.rect(x+52,z+52,w-104,h-104,warm ? '#f4bb68' : 'windowFill',off);
  f.rect(x+52,z+h-208,w-104,156,warm ? '#c68052' : '#396872',off);
  const b = x+52, span = w-104, base = z+52, top = z+h-208;
  const c = warm ? '#ffe2a1' : '#93d7d6';
  f.poly([[b+.08*span,base,off],[b+.44*span,top,off],[b+.70*span,top,off],[b+.34*span,base,off]], c);
  f.poly([[b+.40*span,base,off],[b+.76*span,top,off],[b+.82*span,top,off],[b+.46*span,base,off]], c);
  f.rect(x+52,z+52,w-104,86,warm ? '#de995a' : '#4e8890',off);
  for (let i = 1; i < panes; i++) f.rect(x+w*i/panes-32,z+25,64,h-50,ink,off);
}

function windowBay(f, center, bottom, w, h, panes, warm = false, off = 0) {
  const x = center - w/2;
  f.rect(x-82,bottom-60,w+164,h+140,cream,off,19);
  glazing(f,x,bottom,w,h,panes,warm,off);
  f.block(x-118,bottom-120,w+236,94,110,sill,off,16);
}

function flowers(f, u, z, off) {
  for (let i=0; i<5; i++) {
    const x = u + (i-2)*145;
    const tilt = (i-2)*62;
    const y = z + 300 + (i%2)*95;
    f.poly([[x-85,z+70,off],[x-130+tilt,y-45,off],[x+tilt,y+38,off],
      [x+118+tilt,y-27,off],[x+72,z+70,off]],['#40866c','#73ac67','#94bd6e'][i%3],15);
    if (i%2) f.rect(x+tilt-47,y-8,94,96,'#ffd05c',off,13);
  }
  f.rect(u-410,z,820,160,'#b85d43',off,20);
  f.rect(u-445,z+130,890,74,'#ef9363',off,18);
}

function fan(f, u, z, off, radius) {
  const point = (i, r) => [u+Math.cos(i*Math.PI/8)*r, z+Math.sin(i*Math.PI/8)*r, off];
  f.poly(Array.from({length:16}, (_,i) => point(i,radius)), '#526c70',20);
  for (let i=0; i<8; i++) f.line([point(i,radius*.86),point(i+8,radius*.86)],'#afc3bc',21);
  f.rect(u-53,z-53,106,106,cream,off);
}

function condenser(f, x, z, depth = 360) {
  f.block(x,z,920,610,depth,'#f2eee0');
  fan(f,x+320,z+301,depth,230);
  for (let i=0;i<4;i++) f.rect(x+630,z+122+i*74,184,28,'#77969b',depth);
  f.rect(x+620,z+452,195,59,'#3ba99f',depth);
}

function awning(f, x, w, z, depth, color, count, off = 0) {
  const fall = depth*.57;
  for (let i=0; i<count; i++) {
    const a=x+i*w/count, b=x+(i+1)*w/count, c=i%2 ? cream : color;
    f.poly([[a,z,off],[b,z,off],[b,z-fall,off+depth],[a,z-fall,off+depth]],c,12);
    f.poly([[a,z-fall,off+depth],[b,z-fall,off+depth],
      [b,z-fall-146,off+depth],[(a+b)/2,z-fall-198,off+depth],
      [a,z-fall-146,off+depth]],c,16);
  }
}

function cafe(f) {
  f.rect(-3580,115,7160,2280,pine,0,30);
  glazing(f,-3480,355,3980,1830,3);
  glazing(f,630,115,1250,2075,1);
  glazing(f,2000,355,1470,1830,1);
  f.rect(1515,660,68,477,cream,0,18);
  f.rect(850,938,715,270,cream,0,17);
  f.text(1207,1073,'OPEN',192,pine,0);
  f.block(-3510,273,4070,106,123,sill);
  f.block(1970,273,1540,106,123,sill);
  for (const u of [-2870,-1520,-180]) {
    f.line([[u,2160],[u,1400]],ink,32);
    f.poly([[u-190,1230],[u-74,1400],[u+74,1400],[u+190,1230]],'#ffd376',23);
    f.rect(u-82,1170,164,67,cream,0,16);
  }
  f.block(485,0,1540,105,400,'#e4c5a1');
  flowers(f,-2610,58,180);
  flowers(f,2630,58,180);
  awning(f,-3620,7240,2480,657,orange,15);
  f.block(-3620,2500,7240,568,104,pine,0,26);
  f.rect(-3370,2570,6740,33,'#9bd7bd',104);
  f.text(0,2800,'동네 커피',420,cream,104);
  for (const u of [-2350,2350]) f.rect(u-462,2780,924,38,cream,104);
}

function serviceDoor(f, x, depth) {
  f.rect(x,128,1550,2080,ink,0,25);
  f.rect(x+70,161,1410,1970,'#6d998e');
  f.rect(x+179,1410,1194,567,'windowFill',0,25);
  f.rect(x+1220,901,73,290,cream);
  for(let i=0;i<4;i++) f.rect(x+188,352+95*i,450,41,pine);
  f.block(x-150,2220,1850,130,depth,cream);
}

function commercialWall(p, axis, plane) {
  const f = wall(p,axis,plane), end = axis==='x', shop = !end && p.sy===1;
  const x = end ? -2610 : -3890, width = end ? 4930 : 7780;
  f.rect(x,0,width,335,end ? '#9e9181' : '#c1b19a');
  if (shop) cafe(f);
  else if (end && p.sx===1) {
    glazing(f,-660,382,2590,1840,2);
    f.block(-745,260,2760,120,96,sill);
    f.block(-2370,525,1140,1680,84,pine);
    // Painted coffee cup on a square-ended enamel sign.
    f.line([[-1530,1480,84],[-1360,1480,84],[-1360,1280,84],[-1530,1220,84]],cream,70);
    f.poly([[-2150,1550,84],[-1500,1550,84],[-1570,1130,84],[-2080,1130,84]],cream);
    f.rect(-2190,1000,730,66,cream,84);
    for (const u of [-1920,-1740]) f.line([[u,1670,84],[u+54,1790,84],[u,1900,84]],cream,45);
    f.text(-1800,775,'카페',254,cream,84);
  } else {
    serviceDoor(f, x+445,end ? 96 : 312);
    windowBay(f,x+width-1480,1090,1680,1020,2);
    if(!end) condenser(f,-420,460);
  }
  for (let level=0; level<2; level++) {
    const z=3150+level*2420;
    f.block(x,z-100,width,100,68,cream);
    masonry(f,x,z,width,2320,end);
    const centers = end ? [-1430,948] : [-2530,0,2530];
    centers.forEach((u,i) => {
      const w = end ? 1680 : 2020;
      const raised = !shop && !end && i === 2;
      windowBay(f,u,z+(raised ? 845 : 495),w,raised ? 1055 : 1405,end ? 2 : 3, !shop && level===1 && i===1);
      if(shop && level===0) awning(f,u-w/2-94,w+188,z+2010,415,'#31a99c',7);
    });
    if (!shop && !end) condenser(f,1880,z+90);
    if (shop && level===1) flowers(f,0,z+477,120);
  }
  if (!shop) f.block(x+93,210,80,7520,60,'metalFill');
}

function villaWall(p, axis, plane) {
  const f=wall(p,axis,plane), side=axis==='x', front=!side && p.sy===1;
  const x=side ? -2610 : -3670, w=side ? 4860 : 7340;
  f.rect(x,0,w,492,side ? '#9d897d' : '#bfaa96');
  for (let level=0; level<4; level++) {
    const z=194+level*2520;
    f.block(x,z-100,w,100,58,sill);
    masonry(f,x,z,w,2420,side);
    if (side) {
      windowBay(f,-1490,z+756,1530,1180,2);
      windowBay(f,844,z+1066,1180,870,2,level===2);
      if (level===1 || level===3) condenser(f,320,z+291,125);
      if (!level) f.rect(-265,z+250,104,2030,'#f6e9cc');
    } else {
      for (const u of [-2250,2250]) {
        const warm=(u<0 && level===2) || (u>0 && level===0);
        const h=front ? 1570 : 1180, bottom=z+(front ? 415 : 810);
        windowBay(f,u,bottom,1940,h,3,warm);
        if (front) {
          // Small balcony, railing on the near edge and occasional planting.
          f.block(u-1140,z+244,2280,116,540,cream,0,23);
          for (let i=0;i<7;i++) {
            const a=u-1080+i*360;
            f.line([[a,z+360,506],[a,z+980,506]],ink,39);
          }
          f.line([[u-1080,z+980,506],[u+1080,z+980,506]],ink,68);
          if ((u<0)===(level%2===0)) flowers(f,u-160,z+717,540);
          if (level===3) awning(f,u-1040,2080,z+2040,400,'#54a8ca',7);
        } else if (u>0 && level%2===0) condenser(f,u-400,z+50);
      }
    }
  }
  if(side) {
    f.block(-2540,40,104,9980,68,'metalFill');
    f.block(1920,260,130,9880,79,sill);
    return;
  }
  const projection=front ? 222 : 195;
  f.block(-960,0,1920,10245,projection,'buildingFill',0,32);
  for (let i=front?1:0;i<4;i++) {
    const z=745+2520*i;
    windowBay(f,0,z,1040,1320,2,false,projection);
    f.rect(-520,z+392,1040,58,ink,projection);
  }
  if(front) {
    f.block(-895,0,1790,113,714,'#b7b3a9');
    f.block(-794,111,1588,113,485,sill);
    f.rect(-707,220,1414,1900,pine,222,35);
    glazing(f,-592,653,1184,1363,2,false,222);
    f.rect(65,860,52,400,'#ffdf83',222);
    f.block(-1030,2230,2060,150,604,pine,95,28);
    f.block(-360,2490,720,415,59,'#236d93',222,25);
    f.text(0,2700,'12',296,'#ffffff',281);
  }
}

// Roof equipment is drawn between the far and near parapets. Sort disjoint
// roof fixtures by their depth in the current view, not by the original plan.
function roof(p,w,back,front,z,top) {
  const depth=front-back;
  p.box(-w,back,z-108,2*w,depth,108,cream,32);
  p.box(-w+68,back+68,z,2*w-136,depth-136,24,'roofFill',18);
  const edge = (axis,sign) => {
    const alongX = axis==='y', x = alongX ? -w : sign*w-(sign>0?124:0);
    const y = alongX ? (sign>0 ? front-124 : back) : back+124;
    const a = alongX ? 2*w : 124, b = alongX ? 124 : depth-248;
    p.box(x,y,z,a,b,320,'#e0c098',18);
    p.box(x,y,z+320,a,b,66,cream,17);
  };
  edge('x',-p.sx); edge('y',-p.sy);
  const fixtures = [
    {x:-1990,y:-1240,draw() {
      const h=top-z-134;
      p.box(-3020,-2160,z+24,2060,1840,h,'buildingFill',32);
      const fy=wall(p,'y',p.sy>0?-320:-2160);
      if (p.sy>0) {
        fy.rect(-2250,z+26,847,h-90,pine,0,24);
        fy.rect(-2138,z+h*.47,94,83,cream);
      } else fy.rect(-2650,z+342,1320,340,'windowFill',0,22);
      const fx=wall(p,'x',p.sx>0?-960:-3020);
      for (let i=0;i<4;i++) fx.rect(-1640,z+315+i*104,778,46,'#65858a');
      p.box(-3120,-2260,top-110,2260,2040,110,'metalFill',28);
    }},
    {x:1820,y:454,draw() {
      p.box(1040,58,z+24,1570,804,110,'#878e82');
      p.box(1100,108,z+134,1450,704,740,'#f5ecd9',28);
      const f=wall(p,'y',p.sy>0?812:108);
      fan(f,1515,z+506,0,274);
      for (let i=0;i<6;i++) f.rect(1930,z+262+i*88,456,43,'#829698');
      const g=wall(p,'x',p.sx>0?2550:1100);
      for (let i=0;i<4;i++) g.rect(251,z+298+i*115,429,52,'#597880');
    }},
    {x:2240,y:-1610,draw() {
      for(const x of [2030,2440]) {
        p.cyl(x,-1610,z+24,124,520,'metalFill');
        p.cyl(x,-1610,z+544,168,103,cream);
      }
    }}
  ];
  fixtures.sort((a,b) => (a.x-b.x)*p.sx+(a.y-b.y)*p.sy).forEach(v=>v.draw());
  edge('x',p.sx); edge('y',p.sy);
}

module.exports = {
  'building.commercial': p => {
    p.box(-3890,-2610,0,7780,4930,7990,'buildingFill',43);
    commercialWall(p,'x',p.sx*3890);
    commercialWall(p,'y',p.sy>0?2320:-2610);
    roof(p,4000,-3000,2490,8098,9200);
  },
  'building.villa': p => {
    p.box(-3670,-2610,0,7340,4860,10245,'buildingFill',44);
    villaWall(p,'x',p.sx*3670);
    villaWall(p,'y',p.sy>0?2250:-2610);
    roof(p,3800,-3000,2420,10353,11600);
  }
};
