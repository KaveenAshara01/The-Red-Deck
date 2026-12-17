-- Media in this demo points only to files shipped with the application.
CREATE TABLE demo_menu_media (
 menu_item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
 path TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(menu_item_id,path)
);
CREATE TABLE events (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 starts_at INTEGER NOT NULL, ticket_capacity INTEGER NOT NULL CHECK(ticket_capacity BETWEEN 1 AND 10000),
 is_published INTEGER NOT NULL DEFAULT 1 CHECK(is_published IN(0,1)), created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE TABLE event_media (
 event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
 path TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(event_id,path)
);
CREATE TABLE event_ticket_reservations (
 id TEXT PRIMARY KEY, request_hash TEXT NOT NULL, event_id TEXT NOT NULL REFERENCES events(id),
 customer_name TEXT NOT NULL, phone TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 10),
 status TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK(status IN ('CONFIRMED','CANCELLED')),
 created_at INTEGER NOT NULL DEFAULT(unixepoch())
);
CREATE INDEX event_tickets_event ON event_ticket_reservations(event_id,status);
CREATE TRIGGER event_ticket_capacity BEFORE INSERT ON event_ticket_reservations WHEN NEW.status='CONFIRMED'
BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM events e WHERE e.id=NEW.event_id AND e.is_published=1 AND e.starts_at>unixepoch()
 AND NEW.quantity + COALESCE((SELECT SUM(quantity) FROM event_ticket_reservations t WHERE t.event_id=e.id AND t.status='CONFIRMED'),0) <= e.ticket_capacity)
 THEN RAISE(ABORT,'tickets_unavailable') END;
END;
