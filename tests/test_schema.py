import sqlite3
import unittest
from pathlib import Path

SCHEMA = Path('migrations/0001_initial.sql').read_text(encoding='utf-8-sig')

class SchemaTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript(SCHEMA)
        self.db.execute("INSERT INTO restaurant_tables VALUES ('t1','1',4,1)")
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def booking(self, booking_id, slot=100):
        self.db.execute("INSERT INTO reservations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", (booking_id, 'ref-'+booking_id, 'key-'+booking_id, 'hash', 'Demo Guest', '000', 2, 't1', 100, 190, 'CONFIRMED', 1, 1))
        self.db.execute('INSERT INTO reservation_slots VALUES (?,?,?)', (booking_id, 't1', slot))

    def test_duplicate_table_slot_rejects_and_rolls_back_batch(self):
        with self.db:
            self.booking('a')
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.booking('b')
        self.assertEqual(self.db.execute("SELECT count(*) FROM reservations WHERE id='b'").fetchone()[0], 0)

    def test_block_and_booking_conflict_in_both_directions(self):
        with self.db:
            self.db.execute("INSERT INTO blocked_slots VALUES (100,NULL,'manager',1)")
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.booking('a')
        with self.db:
            self.db.execute('DELETE FROM blocked_slots')
            self.booking('a')
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute("INSERT INTO blocked_slots VALUES (100,NULL,'manager',1)")

    def test_inactive_or_undersized_table_rejected(self):
        for capacity, active in [(1,1),(4,0)]:
            with self.db:
                self.db.execute('UPDATE restaurant_tables SET capacity=?, is_active=?', (capacity,active))
            with self.assertRaises(sqlite3.IntegrityError):
                with self.db:
                    self.booking('a')

    def test_historical_table_cannot_be_deleted(self):
        with self.db:
            self.booking('a')
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute("DELETE FROM restaurant_tables WHERE id='t1'")

if __name__ == '__main__':
    unittest.main()
