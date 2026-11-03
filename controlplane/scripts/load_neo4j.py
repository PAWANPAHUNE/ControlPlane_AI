"""
Populate Neo4j with the Responsibility knowledge graph (one-time, idempotent).

    python -m controlplane.scripts.load_neo4j

Reads `Responsiblity Agent/data/graph_triples.json` (3k+ triples extracted from
the EU AI Act / NIST / UN / UNESCO / DSA / EEOC / CoE corpus) and MERGEs them as
(:Entity)-[:RELATED_TO]->(:Entity) - the same schema the original Responsibility
Agent wrote. Re-running is safe (MERGE). Optional: without Neo4j the app uses the
same triples from the JSON file.
"""

from __future__ import annotations

import json
import time

from controlplane.config import settings
from controlplane.responsibility.neo4j_util import get_driver

_CYPHER = """
UNWIND $batch AS row
MERGE (s:Entity {name: row.source})
ON CREATE SET s.type = row.source_type, s.chunk_id = row.chunk_id, s.doc_title = row.doc_title,
              s.heading_path = row.heading_path, s.law_or_article = row.law_or_article
MERGE (t:Entity {name: row.target})
ON CREATE SET t.type = row.target_type, t.chunk_id = row.chunk_id, t.doc_title = row.doc_title,
              t.heading_path = row.heading_path, t.law_or_article = row.law_or_article
MERGE (s)-[r:RELATED_TO {type: row.relationship, chunk_id: row.chunk_id}]->(t)
"""


def main() -> None:
    drv = get_driver(verify=True)
    if drv is None:
        raise SystemExit("Neo4j not configured/reachable - set NEO4J_URI / NEO4J_USERNAME / NEO4J_PASSWORD.")
    with open(settings.paths["resp_triples"], "r", encoding="utf-8") as f:
        triples = json.load(f)
    rows = [{k: ("" if v is None else v) for k, v in t.items() if k != "pages"}
            for t in triples if t.get("source") and t.get("target")]
    t0 = time.time()
    with drv.session(database=settings.neo4j_database) as s:
        s.run("CREATE INDEX entity_name IF NOT EXISTS FOR (n:Entity) ON (n.name)")
        for i in range(0, len(rows), 500):
            s.run(_CYPHER, batch=rows[i:i + 500]).consume()
            print(f"  {min(i + 500, len(rows))}/{len(rows)} triples")
        n = s.run("MATCH (n:Entity) RETURN count(n) AS c").single()["c"]
        r = s.run("MATCH ()-[r:RELATED_TO]->() RETURN count(r) AS c").single()["c"]
    drv.close()
    print(f"Done in {time.time() - t0:.1f}s - {n} entities, {r} relationships.")


if __name__ == "__main__":
    main()
