-- 장면별 배치 수와 서로 다른 물체 쌍. 같은 두 물체의 여러 관계는 한 쌍이다.
SELECT s.scene_key, count(d.node_id) AS placements,
       coalesce(sum(d.degree), 0) / 2 AS linked_pairs,
       sum(CASE WHEN d.degree=0 THEN 1 ELSE 0 END) AS without_neighbours
FROM atlas_scenes s LEFT JOIN atlas_degree d ON d.scene_key=s.scene_key
GROUP BY s.scene_key ORDER BY s.scene_key;

-- 장면별 시설물 재고. 물체를 구성하는 부품은 집계에서 제외한다.
SELECT scene_key, code, name, count(*) AS placements
FROM atlas_objects
GROUP BY scene_key, code, name ORDER BY scene_key, count(*) DESC, code, name;

-- 역 앞 거리에서 횡단보도 조합과 연결된 외부 물체, 관계 종류, 상대 높이.
SELECT DISTINCT other.node_id, other.name, l.relation_type,
       other.z_mm - focal.z_mm AS delta_z_mm
FROM atlas_links l
JOIN atlas_objects focal ON focal.scene_key=l.scene_key AND focal.node_id IN (l.source_id,l.target_id)
JOIN atlas_objects other ON other.scene_key=l.scene_key AND other.node_id IN (l.source_id,l.target_id)
WHERE l.scene_key='station' AND focal.node_id='crossing' AND other.node_id<>focal.node_id
ORDER BY other.node_id,l.relation_type;

-- 부품 수준에서 생성된 보행 연결만 추린다.
SELECT e.scene_key, e.source_id, a.name AS source_name, e.target_id, b.name AS target_name
FROM atlas_edges e
JOIN atlas_nodes a ON (a.scene_key=e.scene_key AND a.node_id=e.source_id)
JOIN atlas_nodes b ON (b.scene_key=e.scene_key AND b.node_id=e.target_id)
WHERE e.relation_type='pedestrian-access' ORDER BY e.scene_key, e.source_id;

-- 역 앞 거리의 횡단보도부터 직접 또는 간접으로 이어지는 모든 물체.
-- 모든 관계를 양방향으로 따라가는 탐색이다. 보행 경로로 해석하지 않는다.
WITH RECURSIVE neighbours(a,b) AS (
  SELECT source_id,target_id FROM atlas_links WHERE scene_key='station'
  UNION
  SELECT target_id,source_id FROM atlas_links WHERE scene_key='station'
), reached(id) AS (
  SELECT node_id FROM atlas_objects WHERE scene_key='station' AND node_id='crossing'
  UNION
  SELECT n.b FROM reached r JOIN neighbours n ON n.a=r.id
)
SELECT o.node_id, o.name, o.code
FROM reached r JOIN atlas_objects o ON o.scene_key='station' AND o.node_id=r.id
ORDER BY o.node_id;
