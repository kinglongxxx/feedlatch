"""Regression checks for the fixed, fictional input. Run with python3 -B test_ranks.py."""
import sqlite3
import unittest

from check import load


class ListExamples(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = load()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def rows(self, sql):
        return self.db.execute(sql).fetchall()

    def test_population(self):
        self.assertEqual(self.rows("""SELECT count(*), count(DISTINCT sku),
            sum(qty = 0), sum(qty IS NULL), sum(qty <> 0),
            sum(qty <> 0 AND cents IS NULL) FROM variance"""),
            [(9600, 4800, 7008, 96, 2496, 96)])
        self.assertEqual(self.rows("""SELECT count(*) FROM places JOIN variance
            USING(src) WHERE qty IS NULL OR qty = 0"""), [(0,)])

    def test_at_most_twenty_and_one_visit_per_place(self):
        self.assertEqual(self.rows("""SELECT bucket, count(*) FROM places
            WHERE place <= 20 GROUP BY location, bucket ORDER BY location, bucket"""),
            [(key, 20) for key in ("units_over", "units_short", "value_over", "value_short")] * 2)
        self.assertEqual(self.rows("""SELECT location, sum(slots), count(*),
            sum(slots=2) FROM jobs GROUP BY location ORDER BY location"""),
            [("Store", 80, 71, 9), ("Yard", 80, 71, 9)])
        self.assertEqual(self.rows("SELECT count(DISTINCT sku) FROM jobs"), [(71,)])
        self.assertEqual(self.rows("""SELECT src, sku, location, slots FROM jobs
            JOIN variance USING (location, sku) WHERE sku='0001689' ORDER BY src"""),
            [(691, "0001689", "Store", 2), (5491, "0001689", "Yard", 2)])

    def test_ties_change_capacity(self):
        self.assertEqual(self.rows("""SELECT location, sum(slots), count(*)
            FROM tied_jobs GROUP BY location ORDER BY location"""),
            [("Store", 90, 80), ("Yard", 90, 80)])
        self.assertEqual(self.rows("""SELECT count(*), min(place), max(place),
            min(with_ties), max(with_ties) FROM places WHERE location='Store'
            AND bucket='units_short' AND score=86"""), [(6, 19, 24, 19, 19)])

    def test_null_amount_keeps_units(self):
        self.assertEqual(self.rows("SELECT bucket, score, place FROM places WHERE src=200"),
                         [("units_over", 87, 13)])
        self.assertEqual(self.rows("SELECT count(*) FROM places WHERE src=101"), [(0,)])

    def test_key_constraint(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("""INSERT INTO variance
                SELECT 10001, sku, location, qty, cents FROM variance WHERE src=691""")


if __name__ == "__main__":
    unittest.main()
