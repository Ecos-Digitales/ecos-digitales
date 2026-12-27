import sqlite3
import unittest
from pathlib import Path

class ContentSchemaTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript(Path(__file__).with_name("content.sql").read_text())
        self.db.executescript("""
            INSERT INTO authors(id,name,slug) VALUES('a','Autora','autora');
            INSERT INTO categories(id,name,slug) VALUES('c','Categoría','categoria');
            INSERT INTO articles(id,slug,title,content,author_id,category_id,status)
                VALUES('x','uno','Uno','Contenido','a','c','published');
            INSERT INTO articles(id,slug,title,content) VALUES('y','dos','Dos','Contenido');
            INSERT INTO editions(id,slug,year,month,hero_description)
                VALUES('e','edicion',2026,12,'Edición');
            INSERT INTO edition_articles(id,edition_id,article_id,position)
                VALUES('ea','e','x',1);
            INSERT INTO related_articles(article_id,related_article_id) VALUES('x','y');
        """)

    def tearDown(self):
        self.db.close()

    def test_join_and_integrity(self):
        row = self.db.execute("SELECT a.title, c.name FROM articles a JOIN categories c ON c.id=a.category_id WHERE a.id='x'").fetchone()
        self.assertEqual(row, ("Uno", "Categoría"))
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO edition_articles(id,edition_id,article_id,position) VALUES('bad','e','missing',2)")

    def test_checks_and_uniqueness(self):
        for sql in (
            "UPDATE articles SET status='invalid' WHERE id='x'",
            "UPDATE articles SET is_pinned=2 WHERE id='x'",
            "INSERT INTO related_articles(article_id,related_article_id) VALUES('x','x')",
            "INSERT INTO edition_articles(id,edition_id,article_id,position) VALUES('dup','e','y',1)",
            "INSERT INTO editions(id,slug,year,month,hero_description) VALUES('bad','bad',2026,13,'X')",
        ):
            with self.subTest(sql=sql), self.assertRaises(sqlite3.IntegrityError):
                self.db.execute(sql)

    def test_delete_actions(self):
        self.db.execute("DELETE FROM authors WHERE id='a'")
        self.assertIsNone(self.db.execute("SELECT author_id FROM articles WHERE id='x'").fetchone()[0])
        self.db.execute("DELETE FROM articles WHERE id='x'")
        self.assertEqual(self.db.execute("SELECT count(*) FROM edition_articles").fetchone()[0], 0)
        self.assertEqual(self.db.execute("SELECT count(*) FROM related_articles").fetchone()[0], 0)

if __name__ == "__main__":
    unittest.main()
