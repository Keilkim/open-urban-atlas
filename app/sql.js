// A portable, transactional snapshot of the scene graph for SQLite and PostgreSQL.
globalThis.AtlasSQL=(()=>{
'use strict'
const schema=`-- Open Urban Atlas. Use a fresh database or schema.
-- Coordinates are local millimetres. They have no geographic reference system.
-- For SQLite, enable foreign_keys on the connection before importing.
BEGIN;
CREATE TABLE atlas_scenes (
  scene_key TEXT NOT NULL PRIMARY KEY,
  scene_id TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  renderer_version TEXT NOT NULL
);
CREATE TABLE atlas_nodes (
  scene_key TEXT NOT NULL REFERENCES atlas_scenes(scene_key),
  node_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('object','part','logical')),
  code TEXT,
  name TEXT,
  x_mm DOUBLE PRECISION,
  y_mm DOUBLE PRECISION,
  z_mm DOUBLE PRECISION,
  rotation_deg DOUBLE PRECISION,
  options_json TEXT,
  version TEXT,
  sha256 TEXT,
  PRIMARY KEY (scene_key,node_id),
  -- Matching both IDs to the owner requires a self-owned root in this scene.
  UNIQUE (scene_key,owner_id,node_id),
  FOREIGN KEY (scene_key,owner_id,owner_id) REFERENCES atlas_nodes(scene_key,owner_id,node_id),
  CHECK ((kind = 'object') = (node_id = owner_id))
);
CREATE TABLE atlas_edges (
  scene_key TEXT NOT NULL,
  source_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  basis TEXT NOT NULL,
  PRIMARY KEY (scene_key,source_id,target_id,relation_type,basis),
  FOREIGN KEY (scene_key,source_id) REFERENCES atlas_nodes(scene_key,node_id),
  FOREIGN KEY (scene_key,target_id) REFERENCES atlas_nodes(scene_key,node_id)
);`

const views=`CREATE INDEX atlas_edges_target ON atlas_edges(scene_key,target_id);
CREATE VIEW atlas_objects AS
  SELECT * FROM atlas_nodes WHERE kind = 'object';
CREATE VIEW atlas_links AS
  SELECT DISTINCT e.scene_key, a.owner_id AS source_id, b.owner_id AS target_id, e.relation_type
  FROM atlas_edges e
  JOIN atlas_nodes a ON a.scene_key=e.scene_key AND a.node_id=e.source_id
  JOIN atlas_nodes b ON b.scene_key=e.scene_key AND b.node_id=e.target_id
  WHERE a.owner_id<>b.owner_id;
CREATE VIEW atlas_degree AS
  WITH neighbours(scene_key,node_id,other_id) AS (
    SELECT scene_key,source_id,target_id FROM atlas_links
    UNION
    SELECT scene_key,target_id,source_id FROM atlas_links
  )
  SELECT o.scene_key, o.node_id, o.code, o.name, COUNT(n.other_id) AS degree
  FROM atlas_objects o
  LEFT JOIN neighbours n ON n.scene_key=o.scene_key AND n.node_id=o.node_id
  GROUP BY o.scene_key,o.node_id,o.code,o.name;
COMMIT;
`

function check(ok){
 if(!ok)throw Error('분석할 장면의 식별자, 소속, 연결 및 값을 확인하세요.')
}
function text(value){
 check(typeof value==='string'&&!/[\0\ud800-\udfff]/u.test(value))
 // Keep line breaks and backslashes out of user-supplied SQL literals, even
 // for command-line clients. The fixed slash pair works in either PostgreSQL
 // string mode. One replace per character also handles long runs of escapes.
 const substitutions=[]
 for(const [c,sql] of [['\\',"substr('\\\\',1,1)"],['\n',"'\n'"],['\r',"'\r'"]]){
  if(!value.includes(c))continue
  let i=0,token='{atlas0}'
  while(value.includes(token))token='{atlas'+(++i)+'}'
  value=value.replaceAll(c,token)
  substitutions.push([token,sql])
 }
 let result="'"+value.replaceAll("'","''")+"'"
 for(const [token,sql] of substitutions)result="replace("+result+",'"+token+"',"+sql+")"
 return result
}
const optional=value=>value==null?'NULL':text(value)
function number(value){
 if(value==null)return 'NULL'
 check(Number.isFinite(value))
 return String(value)
}

function snapshot(datasets){
 const output=[schema],keys=new Set()
 function insert(table,rows){
  for(let i=0;i<rows.length;i+=250)
   output.push('INSERT INTO '+table+' VALUES\n'+rows.slice(i,i+250).join(',\n')+';')
 }
 for(const {key,graph} of datasets){
  check(key&&!keys.has(key))
  keys.add(key)
  const scene=text(key)
  insert('atlas_scenes',['('+[scene,text(graph.sceneId),text(graph.schemaVersion),text(graph.rendererVersion)].join(',')+')'])
  const nodes=new Map(),roots=[],children=[]
  for(const node of graph.nodes){
   check(node.id&&!nodes.has(node.id))
   nodes.set(node.id,node)
   if(node.kind==='object')roots.push(node)
   else{
    check(node.kind==='part'||node.kind==='logical')
    children.push(node)
   }
  }
  // Insert roots first, so immediate foreign keys also work across batches.
  insert('atlas_nodes',roots.concat(children).map(n=>{
   check(nodes.get(n.ownerId)?.kind==='object'&&(n.kind!=='object'||n.id===n.ownerId))
   check(n.position==null||Array.isArray(n.position)&&n.position.length===3&&n.position.every(Number.isFinite))
   const [x,y,z]=n.position??[]
   return '('+[scene,text(n.id),text(n.ownerId),text(n.kind),optional(n.code),optional(n.name),
    number(x),number(y),number(z),number(n.rotation),optional(n.options==null?null:JSON.stringify(n.options)),
    optional(n.version),optional(n.sha256)].join(',')+')'
  }))
  const edges=new Set()
  for(const {a,b,type,basis} of graph.edges){
   check(nodes.has(a)&&nodes.has(b))
   edges.add('('+[scene,text(a),text(b),text(type),text(basis)].join(',')+')')
  }
  insert('atlas_edges',[...edges])
 }
 return output.concat(views).join('\n')
}
return {export:snapshot}
})()
