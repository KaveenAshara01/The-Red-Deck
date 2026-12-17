-- Location-based reservations. A zero capacity keeps bookings closed until set by the administrator.
CREATE TABLE location_capacities (
 location TEXT PRIMARY KEY CHECK (location IN ('indoor','outdoor','deck')),
 max_guests INTEGER NOT NULL DEFAULT 0 CHECK (max_guests BETWEEN 0 AND 10000)
);
INSERT INTO location_capacities(location) VALUES ('indoor'),('outdoor'),('deck');
CREATE TABLE venue_capacity (
 id INTEGER PRIMARY KEY CHECK (id=1), max_guests INTEGER NOT NULL DEFAULT 0 CHECK (max_guests BETWEEN 0 AND 10000)
);
INSERT INTO venue_capacity VALUES (1,0);
CREATE TABLE location_reservations (
 id TEXT PRIMARY KEY, customer_name TEXT NOT NULL, phone TEXT NOT NULL,
 party_size INTEGER NOT NULL CHECK (party_size BETWEEN 1 AND 100),
 location TEXT NOT NULL REFERENCES location_capacities(location),
 start_at INTEGER NOT NULL, end_at INTEGER NOT NULL CHECK (end_at > start_at),
 notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK(status IN ('CONFIRMED','CANCELLED')),
 created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX location_reservations_time ON location_reservations(start_at,end_at,status);
CREATE TABLE reservation_blocks (
 id TEXT PRIMARY KEY, start_at INTEGER NOT NULL, end_at INTEGER NOT NULL CHECK(end_at > start_at),
 reason TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX reservation_blocks_time ON reservation_blocks(start_at,end_at);
CREATE TABLE menu_item_images (
 id TEXT PRIMARY KEY, menu_item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
 object_key TEXT NOT NULL UNIQUE, display_order INTEGER NOT NULL DEFAULT 0
);
-- Evaluate every point where the occupancy can rise during the proposed interval.
-- SQLite/D1 serializes writers, so the check and insert occur as one database statement.
CREATE TRIGGER location_reservation_validate BEFORE INSERT ON location_reservations
WHEN NEW.status = 'CONFIRMED'
BEGIN
 SELECT CASE WHEN EXISTS (SELECT 1 FROM reservation_blocks WHERE start_at < NEW.end_at AND end_at > NEW.start_at)
  THEN RAISE(ABORT,'reservation_blocked') END;
 SELECT CASE WHEN EXISTS (
  SELECT 1 FROM (
   SELECT NEW.start_at AS t UNION SELECT start_at FROM location_reservations
   WHERE status='CONFIRMED' AND start_at > NEW.start_at AND start_at < NEW.end_at
  ) points WHERE
  NEW.party_size + COALESCE((SELECT SUM(party_size) FROM location_reservations r
   WHERE r.status='CONFIRMED' AND r.start_at <= points.t AND r.end_at > points.t),0)
   > (SELECT max_guests FROM venue_capacity WHERE id=1)
  OR NEW.party_size + COALESCE((SELECT SUM(party_size) FROM location_reservations r
   WHERE r.status='CONFIRMED' AND r.location=NEW.location AND r.start_at <= points.t AND r.end_at > points.t),0)
   > (SELECT max_guests FROM location_capacities WHERE location=NEW.location)
 ) THEN RAISE(ABORT,'capacity_exceeded') END;
END;
-- Staff access is no longer part of the requested application model.
DROP TABLE staff_permissions;
