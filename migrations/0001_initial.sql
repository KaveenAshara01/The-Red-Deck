-- All reservation timestamps are UTC epoch seconds. D1 batches supply atomic writes.
PRAGMA foreign_keys = ON;
CREATE TABLE restaurant_settings (
 id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL,
 timezone TEXT NOT NULL, currency TEXT NOT NULL CHECK (length(currency) = 3),
 duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
 slot_minutes INTEGER NOT NULL CHECK (slot_minutes > 0 AND duration_minutes % slot_minutes = 0),
 max_party_size INTEGER NOT NULL CHECK (max_party_size BETWEEN 1 AND 100), updated_at INTEGER NOT NULL
);
CREATE TABLE restaurant_tables (
 id TEXT PRIMARY KEY, table_number TEXT NOT NULL UNIQUE,
 capacity INTEGER NOT NULL CHECK (capacity > 0), is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);
CREATE TABLE menu_categories (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 0,
 is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);
CREATE TABLE menu_items (
 id TEXT PRIMARY KEY, category_id TEXT NOT NULL REFERENCES menu_categories(id), name TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '', price_minor_units INTEGER NOT NULL CHECK (price_minor_units >= 0),
 image_key TEXT, is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0,1)),
 display_order INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL
);
CREATE TABLE reservations (
 id TEXT PRIMARY KEY, booking_reference TEXT NOT NULL UNIQUE, idempotency_key TEXT NOT NULL UNIQUE,
 request_hash TEXT NOT NULL, customer_name TEXT NOT NULL, phone TEXT NOT NULL,
 party_size INTEGER NOT NULL CHECK (party_size > 0), table_id TEXT NOT NULL REFERENCES restaurant_tables(id),
 start_at INTEGER NOT NULL, end_at INTEGER NOT NULL CHECK (end_at > start_at),
 status TEXT NOT NULL CHECK (status IN ('CONFIRMED','CANCELLED')),
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE reservation_slots (
 reservation_id TEXT NOT NULL REFERENCES reservations(id), table_id TEXT NOT NULL REFERENCES restaurant_tables(id),
 slot_start INTEGER NOT NULL, PRIMARY KEY (table_id, slot_start), UNIQUE (reservation_id, slot_start)
);
CREATE TABLE blocked_slots (
 slot_start INTEGER PRIMARY KEY, reason TEXT, created_by TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE staff_permissions (
 identity TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('manager','staff')),
 is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);
CREATE TABLE audit_events (
 id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL,
 entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX reservations_start_status ON reservations(start_at,status);
CREATE INDEX reservation_slots_reservation ON reservation_slots(reservation_id);
CREATE INDEX menu_items_category_order ON menu_items(category_id,display_order);
-- Enforce assignment, table suitability and both sides of the block/booking race.
CREATE TRIGGER reservation_slot_validate BEFORE INSERT ON reservation_slots BEGIN
 SELECT CASE WHEN NOT EXISTS (
  SELECT 1 FROM reservations r JOIN restaurant_tables t ON t.id = r.table_id
  WHERE r.id = NEW.reservation_id AND r.table_id = NEW.table_id AND r.status = 'CONFIRMED'
    AND t.is_active = 1 AND t.capacity >= r.party_size
    AND NEW.slot_start >= r.start_at AND NEW.slot_start < r.end_at
 ) THEN RAISE(ABORT, 'invalid_reservation_slot') END;
 SELECT CASE WHEN EXISTS (SELECT 1 FROM blocked_slots WHERE slot_start = NEW.slot_start)
  THEN RAISE(ABORT, 'slot_blocked') END;
END;
CREATE TRIGGER blocked_slot_validate BEFORE INSERT ON blocked_slots BEGIN
 SELECT CASE WHEN EXISTS (SELECT 1 FROM reservation_slots WHERE slot_start = NEW.slot_start)
  THEN RAISE(ABORT, 'slot_occupied') END;
END;
CREATE TRIGGER prevent_table_delete BEFORE DELETE ON restaurant_tables
 WHEN EXISTS (SELECT 1 FROM reservations WHERE table_id = OLD.id)
 BEGIN SELECT RAISE(ABORT, 'table_has_reservations'); END;
INSERT INTO restaurant_settings VALUES (1,'The Red Deck','Asia/Colombo','LKR',90,30,8,unixepoch());
