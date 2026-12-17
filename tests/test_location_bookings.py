import sqlite3
import unittest
from pathlib import Path

class LocationBookingTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        for name in ('0001_initial.sql', '0002_location_bookings.sql'):
            self.db.executescript(Path('migrations', name).read_text(encoding='utf-8-sig'))
        self.db.execute('UPDATE venue_capacity SET max_guests=10')
        self.db.execute('UPDATE location_capacities SET max_guests=6')
    def book(self, id, start, end, guests, location='deck'):
        self.db.execute('INSERT INTO location_reservations(id,customer_name,phone,party_size,location,start_at,end_at) VALUES (?,?,?,?,?,?,?)', (id,'Demo','123456789',guests,location,start,end))
    def test_location_and_venue_limits(self):
        self.book('a', 100, 200, 5)
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'capacity_exceeded'): self.book('b',150,250,2)
        self.book('c',150,250,5,'indoor')
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'capacity_exceeded'): self.book('d',150,250,1,'outdoor')
    def test_checks_occupancy_at_later_starts(self):
        self.book('a',200,300,4)
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'capacity_exceeded'): self.book('b',100,250,3)
    def test_does_not_sum_non_overlapping_bookings(self):
        self.book('a',100,150,3)
        self.book('b',150,200,3)
        self.book('c',100,200,3)
    def test_blocks_and_end_boundary(self):
        self.db.execute("INSERT INTO reservation_blocks(id,start_at,end_at) VALUES ('x',100,200)")
        with self.assertRaisesRegex(sqlite3.IntegrityError, 'reservation_blocked'): self.book('a',150,250,1)
        self.book('b',200,250,1)
    def test_cancelled_bookings_do_not_consume_capacity(self):
        self.book('a',100,200,6)
        self.db.execute("UPDATE location_reservations SET status='CANCELLED' WHERE id='a'")
        self.book('b',100,200,6)
if __name__ == '__main__': unittest.main()
