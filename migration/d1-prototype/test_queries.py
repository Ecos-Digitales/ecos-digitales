import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).parent
class PublicQueriesTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript((ROOT / "content.sql").read_text())
        self.db.execute("INSERT INTO authors(id,name,slug,email,auth_uid) VALUES(?,?,?,?,?)", ("a","Autora","autora","private@example.test","private-id"))
        self.db.execute("INSERT INTO categories(id,name,slug) VALUES('c','Cultura','cultura')")
        rows = [
            ("n","null-pin","published","2026-01-01",None,None),
            ("p1","pin-1","published","2026-01-01",1,1),
            ("p2","pin-2","published","2026-01-02",1,2),
            ("pn","pin-null","published","2026-01-03",1,None),
            ("u","normal","published","2026-01-04",0,None),
            ("d","draft","draft","2026-01-05",1,0),
            ("s","scheduled","scheduled","2026-01-06",1,0),
            ("t","no-date","published",None,1,0),
        ]
        self.db.executemany("INSERT INTO articles(id,slug,title,content,author_id,category_id,status,published_at,is_pinned,pinned_order) VALUES(?,?,'Título','Cuerpo','a','c',?,?,?,?)", rows)

    def tearDown(self):
        self.db.close()

    def test_list_filters_orders_and_limits_fields(self):
        rows = self.db.execute((ROOT / "list-articles.sql").read_text()).fetchall()
        self.assertEqual([r["id"] for r in rows], ["n","p1","p2","pn","u"])
        self.assertEqual(rows[0]["author_name"], "Autora")
        self.assertEqual(rows[0]["category_name"], "Cultura")
        self.assertNotIn("email", rows[0].keys())
        self.assertNotIn("auth_uid", rows[0].keys())

    def test_slug_is_bound_and_drafts_are_excluded(self):
        sql = (ROOT / "article-by-slug.sql").read_text()
        row = self.db.execute(sql, ("normal",)).fetchone()
        self.assertEqual(row["title"], "Título")
        self.assertNotIn("email", row.keys())
        self.assertIsNone(self.db.execute(sql, ("draft",)).fetchone())
        self.assertIsNone(self.db.execute(sql, ("' OR 1=1 --",)).fetchone())
        self.assertIsNotNone(self.db.execute(sql, ("no-date",)).fetchone())

if __name__ == "__main__":
    unittest.main()
