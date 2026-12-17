import sqlite3
import unittest
from pathlib import Path
from time import time

class EventTicketTests(unittest.TestCase):
 def setUp(self):
  self.db=sqlite3.connect(':memory:')
  for p in sorted(Path('migrations').glob('*.sql')): self.db.executescript(p.read_text(encoding='utf-8-sig'))
  self.db.execute('INSERT INTO events(id,title,starts_at,ticket_capacity) VALUES(?,?,?,?)',('e','Night',int(time())+3600,3))
 def ticket(self,id,quantity,event='e'):
  self.db.execute('INSERT INTO event_ticket_reservations(id,request_hash,event_id,customer_name,phone,quantity) VALUES(?,?,?,?,?,?)',(id,'hash',event,'Guest','123456789',quantity))
 def test_capacity_and_cancel(self):
  self.ticket('a',2)
  with self.assertRaisesRegex(sqlite3.IntegrityError,'tickets_unavailable'): self.ticket('b',2)
  self.db.execute("UPDATE event_ticket_reservations SET status='CANCELLED' WHERE id='a'")
  self.ticket('b',2)
 def test_closed_and_past_events(self):
  self.db.execute("UPDATE events SET is_published=0 WHERE id='e'")
  with self.assertRaisesRegex(sqlite3.IntegrityError,'tickets_unavailable'): self.ticket('a',1)
  self.db.execute("UPDATE events SET is_published=1,starts_at=? WHERE id='e'",(int(time())-1,))
  with self.assertRaisesRegex(sqlite3.IntegrityError,'tickets_unavailable'): self.ticket('b',1)
 def test_media_can_be_shared_between_menu_items(self):
  self.db.execute("INSERT INTO menu_categories(id,name) VALUES('c','Food')")
  for i in ('a','b'):
   self.db.execute('INSERT INTO menu_items(id,category_id,name,price_minor_units,updated_at) VALUES(?,?,?,?,?)',(i,'c',i,100,0))
   self.db.execute('INSERT INTO demo_menu_media(menu_item_id,path) VALUES(?,?)',(i,'/assets/food/steak.webp'))
if __name__=='__main__':unittest.main()
